import { z } from "zod";
import { decideRetry } from "@/domain/outbox/retry-policy";
import { reportReadyEmail, welcomeEmail } from "@/use-cases/accounts/emails";
import {
  loadOwnerForEmail,
  loadReportBusinessName,
} from "@/server/reports/notify-store";
import {
  createHubSpotClient,
  type HubSpotClient,
} from "@/integrations/hubspot/client";
import {
  contactBusinessPayloadSchema,
  contactUpsertPayloadSchema,
  toBusinessProperties,
  toContactProperties,
} from "@/integrations/hubspot/contact-properties";
import {
  createResendClient,
  type ResendClient,
} from "@/integrations/resend/client";
import { hubspotAccessToken, resendConfig } from "@/server/config";
import { log } from "@/server/log";
import {
  claimIntegrationEvents,
  loadBusinessForContact,
  type ClaimedEvent,
  loadLeadEmail,
  loadUserForEmail,
  markEventDone,
  markEventFailed,
} from "@/server/outbox/store";

const LEASE_SECONDS = 120;

export type DrainSummary = {
  claimed: number;
  done: number;
  retried: number;
  dead: number;
  skipped?: "hubspot_not_configured";
};

function defaultResend(): { client: ResendClient; from: string } | null {
  const cfg = resendConfig();
  return cfg
    ? { client: createResendClient({ apiKey: cfg.apiKey }), from: cfg.from }
    : null;
}

function defaultHubSpot(): HubSpotClient | null {
  const token = hubspotAccessToken();
  return token ? createHubSpotClient({ accessToken: token }) : null;
}

type ContactUpdate = { leadId: string; properties: Record<string, string> };

/** HubSpot properties for one outbox event, or a non-retryable failure code. */
async function contactUpdateFor(
  event: ClaimedEvent,
): Promise<ContactUpdate | string> {
  if (event.kind === "hubspot.contact.upsert") {
    const payload = contactUpsertPayloadSchema.safeParse(event.payload);
    if (!payload.success) return "invalid_payload";
    return {
      leadId: payload.data.leadId,
      properties: toContactProperties(payload.data),
    };
  }
  if (event.kind === "hubspot.contact.business") {
    const payload = contactBusinessPayloadSchema.safeParse(event.payload);
    if (!payload.success) return "invalid_payload";
    const business = await loadBusinessForContact(
      event.organizationId,
      payload.data.businessId,
      payload.data.locationId,
    );
    if (!business) return "business_missing";
    return {
      leadId: payload.data.leadId,
      properties: toBusinessProperties(payload.data.leadId, business),
    };
  }
  return "unknown_kind";
}

/**
 * Delivers due outbox events. Never throws: failures are recorded on the event and
 * retried with a bound (see domain/outbox/retry-policy). Without a HubSpot key, events
 * stay pending until one is configured.
 */
export async function drainOutbox(
  options: {
    hubspot?: HubSpotClient | null;
    resend?: { client: ResendClient; from: string } | null;
    limit?: number;
    ids?: string[];
    now?: () => Date;
  } = {},
): Promise<DrainSummary> {
  const summary: DrainSummary = { claimed: 0, done: 0, retried: 0, dead: 0 };
  const now = options.now ?? (() => new Date());
  try {
    const hubspot =
      options.hubspot === undefined ? defaultHubSpot() : options.hubspot;
    const resend =
      options.resend === undefined ? defaultResend() : options.resend;
    if (!hubspot && !resend) {
      log.warn("outbox.skipped", { reason: "hubspot_not_configured" });
      return { ...summary, skipped: "hubspot_not_configured" };
    }
    const events = await claimIntegrationEvents(
      options.limit ?? 50,
      LEASE_SECONDS,
      options.ids,
    );
    summary.claimed = events.length;

    for (const event of events) {
      const fail = async (failure: {
        retryable: boolean;
        code: string;
        detail?: string;
      }) => {
        const decision = decideRetry(event.attempts, failure, now());
        await markEventFailed(
          event.organizationId,
          event.id,
          decision,
          failure.code,
        );
        if (decision.status === "dead") summary.dead += 1;
        else summary.retried += 1;
        log.warn("outbox.delivery_failed", {
          eventId: event.id,
          attempts: event.attempts,
          code: failure.code,
          // Provider message, redacted by the logger (it can echo property values).
          ...(failure.detail ? { detail: failure.detail } : {}),
          next: decision.status,
        });
      };

      if (event.provider === "resend") {
        if (!resend) {
          await fail({ retryable: true, code: "resend_not_configured" });
          continue;
        }
        const result = await deliverEmail(event, resend);
        if (result.ok) {
          await markEventDone(event.organizationId, event.id, now());
          summary.done += 1;
        } else await fail(result);
        continue;
      }
      if (!hubspot) {
        await fail({ retryable: true, code: "hubspot_not_configured" });
        continue;
      }
      const update = await contactUpdateFor(event);
      if (typeof update === "string") {
        await fail({ retryable: false, code: update });
        continue;
      }
      const email = await loadLeadEmail(event.organizationId, update.leadId);
      if (!email) {
        await fail({ retryable: false, code: "lead_missing" });
        continue;
      }
      const result = await hubspot.upsertContactByEmail(
        email,
        update.properties,
      );
      if (result.ok) {
        await markEventDone(event.organizationId, event.id, now());
        summary.done += 1;
      } else {
        await fail(result);
      }
    }
  } catch (error) {
    log.error("outbox.drain_failed", { error });
  }
  log.info("outbox.drained", summary);
  return summary;
}

const welcomePayloadSchema = z.object({ userId: z.uuid(), origin: z.url() });
const reportReadyPayloadSchema = z.object({
  reportRequestId: z.uuid(),
  origin: z.url(),
});

/** Account emails through Resend. The address is read at send time, never stored here. */
async function deliverEmail(
  event: ClaimedEvent,
  resend: { client: ResendClient; from: string },
): Promise<
  | { ok: true }
  | { ok: false; retryable: boolean; code: string; detail?: string }
> {
  if (event.kind === "resend.email.report_ready") {
    const p = reportReadyPayloadSchema.safeParse(event.payload);
    if (!p.success)
      return { ok: false, retryable: false, code: "invalid_payload" };
    const owner = await loadOwnerForEmail(event.organizationId);
    if (!owner) return { ok: false, retryable: true, code: "no_account_yet" };
    const business = await loadReportBusinessName(
      event.organizationId,
      p.data.reportRequestId,
    );
    if (!business)
      return { ok: false, retryable: false, code: "report_missing" };
    const mail = reportReadyEmail(
      owner.locale,
      p.data.origin,
      p.data.reportRequestId,
      business,
    );
    const r = await resend.client.send({
      from: resend.from,
      to: owner.email,
      ...mail,
      idempotencyKey: `report-ready-${p.data.reportRequestId}`,
    });
    return r.ok ? { ok: true } : r;
  }
  if (event.kind !== "resend.email.welcome")
    return { ok: false, retryable: false, code: "unknown_kind" };
  const payload = welcomePayloadSchema.safeParse(event.payload);
  if (!payload.success)
    return { ok: false, retryable: false, code: "invalid_payload" };
  const user = await loadUserForEmail(
    event.organizationId,
    payload.data.userId,
  );
  if (!user) return { ok: false, retryable: false, code: "user_missing" };
  const { subject, html, text } = welcomeEmail(
    user.locale,
    payload.data.origin,
  );
  const result = await resend.client.send({
    from: resend.from,
    to: user.email,
    subject,
    html,
    text,
    idempotencyKey: `welcome-${payload.data.userId}`,
  });
  return result.ok ? { ok: true } : result;
}
