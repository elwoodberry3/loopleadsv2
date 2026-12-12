import "server-only";
import { and, eq } from "drizzle-orm";
import { tables, withOrg } from "@/server/db";

export { claimIntegrationEvents, type ClaimedEvent } from "@/server/db";

/** The contact email for a lead, read at send time (never stored in the outbox). */
export async function loadLeadEmail(
  organizationId: string,
  leadId: string,
): Promise<string | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({ email: tables.lead.email })
      .from(tables.lead)
      .where(
        and(
          eq(tables.lead.id, leadId),
          eq(tables.lead.organizationId, organizationId),
        ),
      ),
  );
  return rows[0]?.email ?? null;
}

/** A member's email and language for an account email, read at send time. */
export async function loadUserForEmail(
  organizationId: string,
  userId: string,
): Promise<{ email: string; locale: "en" | "es" } | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({ email: tables.appUser.email, locale: tables.appUser.locale })
      .from(tables.appUser)
      .where(eq(tables.appUser.id, userId)),
  );
  return rows[0] ?? null;
}

/** Business name and city/state for the HubSpot contact, read at send time. */
export async function loadBusinessForContact(
  organizationId: string,
  businessId: string,
  locationId: string,
): Promise<{ name: string; city: string; region: string } | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        name: tables.business.name,
        city: tables.location.city,
        region: tables.location.region,
      })
      .from(tables.business)
      .innerJoin(
        tables.location,
        and(
          eq(tables.location.businessId, tables.business.id),
          eq(tables.location.organizationId, tables.business.organizationId),
        ),
      )
      .where(
        and(
          eq(tables.business.id, businessId),
          eq(tables.location.id, locationId),
        ),
      ),
  );
  return rows[0] ?? null;
}

export async function markEventDone(
  organizationId: string,
  eventId: string,
  now: Date,
) {
  await withOrg(organizationId, (tx) =>
    tx
      .update(tables.integrationEvent)
      .set({
        status: "done",
        processedAt: now,
        lockedUntil: null,
        lastErrorCode: null,
      })
      .where(eq(tables.integrationEvent.id, eventId)),
  );
}

export async function markEventFailed(
  organizationId: string,
  eventId: string,
  decision: { status: "pending"; nextAttemptAt: Date } | { status: "dead" },
  errorCode: string,
) {
  await withOrg(organizationId, (tx) =>
    tx
      .update(tables.integrationEvent)
      .set(
        decision.status === "pending"
          ? {
              status: "pending",
              nextAttemptAt: decision.nextAttemptAt,
              lockedUntil: null,
              lastErrorCode: errorCode,
            }
          : { status: "dead", lockedUntil: null, lastErrorCode: errorCode },
      )
      .where(eq(tables.integrationEvent.id, eventId)),
  );
}
