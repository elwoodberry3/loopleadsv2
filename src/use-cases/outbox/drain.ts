import { z } from "zod";
import { decideRetry } from "@/domain/outbox/retry-policy";
import { alertPayloadSchema } from "@/contracts/alerts";
import { queueAlert } from "@/server/alerts/store";
import { trackEvent } from "@/server/events/store";
import {
  alertEmail,
  reportEmail,
  welcomeEmail,
} from "@/use-cases/accounts/emails";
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
import {
  createStripeClient,
  type StripeCheckoutClient,
} from "@/integrations/stripe/client";
import {
  loadPurchaseForRefund,
  saveStripeRefundId,
} from "@/server/checkout/store";
import {
  alertEmailAddress,
  hubspotAccessToken,
  resendConfig,
  stripeConfig,
} from "@/server/config";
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

type Refunds = Pick<StripeCheckoutClient, "refundPayment">;

function defaultStripe(): Refunds | null {
  const cfg = stripeConfig();
  return cfg
    ? createStripeClient({
        secretKey: cfg.secretKey,
        webhookSecret: cfg.webhookSecret,
      })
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
    stripe?: Refunds | null;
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
    const stripe =
      options.stripe === undefined ? defaultStripe() : options.stripe;
    // Unchanged from S1: with neither HubSpot nor Resend set up (local and test runs),
    // events wait untouched instead of using up their retries.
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
        if (decision.status === "dead") {
          summary.dead += 1;
          await onDead(event, failure.code);
        } else summary.retried += 1;
        log.warn("outbox.delivery_failed", {
          eventId: event.id,
          attempts: event.attempts,
          code: failure.code,
          // Provider message, redacted by the logger (it can echo property values).
          ...(failure.detail ? { detail: failure.detail } : {}),
          next: decision.status,
        });
      };

      if (event.provider === "stripe") {
        if (!stripe) {
          await fail({ retryable: true, code: "stripe_not_configured" });
          continue;
        }
        const result = await deliverRefund(event, stripe);
        if (result.ok) {
          await markEventDone(event.organizationId, event.id, now());
          summary.done += 1;
        } else await fail(result);
        continue;
      }
      if (event.provider === "resend") {
        if (!resend) {
          await fail({ retryable: true, code: "resend_not_configured" });
          continue;
        }
        const result = await deliverEmail(event, resend);
        if (result.ok) {
          await markEventDone(event.organizationId, event.id, now());
          summary.done += 1;
          const reportId = notifiedReport(event);
          if (reportId)
            await trackEvent(event.organizationId, "report.notification.sent", {
              reportRequestId: reportId,
              kind: event.kind === "resend.email.deep_ready" ? "full" : "free",
            });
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

/** Report-ready emails are the §17 "report notification" events. */
const NOTIFICATION_KINDS = new Set([
  "resend.email.report_ready",
  "resend.email.deep_ready",
]);

function notifiedReport(event: ClaimedEvent): string | null {
  if (!NOTIFICATION_KINDS.has(event.kind)) return null;
  const p = z.object({ reportRequestId: z.uuid() }).safeParse(event.payload);
  return p.success ? p.data.reportRequestId : null;
}

/** An event that used up its retries: record a failed notification, and alert the team. */
async function onDead(event: ClaimedEvent, code: string) {
  const reportId = notifiedReport(event);
  if (reportId)
    await trackEvent(event.organizationId, "report.notification.failed", {
      reportRequestId: reportId,
      kind: event.kind === "resend.email.deep_ready" ? "full" : "free",
      data: { code },
    });
  // An alert that dies doesn't raise another alert.
  if (event.kind !== "resend.email.alert")
    await queueAlert(event.organizationId, "outbox_dead", event.id, {
      reportRequestId: reportId,
      detail: `${event.kind}:${code}`,
    });
}

const welcomePayloadSchema = z.object({ userId: z.uuid(), origin: z.url() });
const refundPayloadSchema = z.object({ purchaseId: z.uuid() });

/** The 24-hour refund (S5). Stripe's idempotency key makes a retry safe. */
async function deliverRefund(
  event: ClaimedEvent,
  stripe: Refunds,
): Promise<{ ok: true } | { ok: false; retryable: boolean; code: string }> {
  if (event.kind !== "stripe.refund.create")
    return { ok: false, retryable: false, code: "unknown_kind" };
  const p = refundPayloadSchema.safeParse(event.payload);
  if (!p.success)
    return { ok: false, retryable: false, code: "invalid_payload" };
  const purchase = await loadPurchaseForRefund(
    event.organizationId,
    p.data.purchaseId,
  );
  if (!purchase?.refundRequestedAt)
    return { ok: false, retryable: false, code: "refund_not_requested" };
  if (purchase.status === "refunded" || purchase.stripeRefundId)
    return { ok: true };
  if (!purchase.paymentIntentId)
    return { ok: false, retryable: false, code: "no_payment_intent" };
  const r = await stripe.refundPayment({
    paymentIntentId: purchase.paymentIntentId,
    purchaseId: purchase.id,
    organizationId: event.organizationId,
    reportRequestId: purchase.reportRequestId,
  });
  if (!r.ok) return r;
  await saveStripeRefundId(event.organizationId, purchase.id, r.refundId);
  log.info("refund.requested", { purchaseId: purchase.id });
  return { ok: true };
}

const REPORT_EMAILS = {
  "resend.email.report_ready": "reportReady",
  "resend.email.deep_started": "deepStarted",
  "resend.email.deep_ready": "deepReady",
  "resend.email.deep_refunded": "deepRefunded",
} as const;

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
  const reportKind =
    REPORT_EMAILS[event.kind as keyof typeof REPORT_EMAILS] ?? null;
  if (reportKind) {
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
    const mail = reportEmail(
      reportKind,
      owner.locale,
      p.data.origin,
      p.data.reportRequestId,
      business,
    );
    const r = await resend.client.send({
      from: resend.from,
      to: owner.email,
      ...mail,
      // The free email keeps its S2 key; each paid email has its own.
      idempotencyKey:
        reportKind === "reportReady"
          ? `report-ready-${p.data.reportRequestId}`
          : `${reportKind}-${event.id}`,
    });
    return r.ok ? { ok: true } : r;
  }
  if (event.kind === "resend.email.alert") {
    const to = alertEmailAddress();
    const p = alertPayloadSchema.safeParse(event.payload);
    if (!p.success)
      return { ok: false, retryable: false, code: "invalid_payload" };
    if (!to) {
      log.warn("alert.not_configured", { alert: p.data.alert });
      return { ok: true };
    }
    const mail = alertEmail({
      ...p.data,
      organizationId: event.organizationId,
    });
    const r = await resend.client.send({
      from: resend.from,
      to,
      ...mail,
      idempotencyKey: `alert-${event.id}`,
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
