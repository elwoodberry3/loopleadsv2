import { decideRetry } from "@/domain/outbox/retry-policy";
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
import { hubspotAccessToken } from "@/server/config";
import { log } from "@/server/log";
import {
  claimIntegrationEvents,
  loadBusinessForContact,
  type ClaimedEvent,
  loadLeadEmail,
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
    if (!hubspot) {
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
