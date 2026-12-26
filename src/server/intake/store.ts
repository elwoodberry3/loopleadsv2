import "server-only";
import type { AttributionTouch } from "@/contracts/attribution";
import { eq } from "drizzle-orm";
import type { Locale } from "@/contracts/locale";
import { tables, withOrg } from "@/server/db";
import { recordEvent } from "@/server/events/store";

export type LeadSubmission = {
  organizationId: string;
  leadId: string;
  leadCreated: boolean;
  submissionId: string;
  /** Catalogue id (Google category id, or an interim slug), already resolved. */
  categorySlug: string | undefined;
  marketingConsent: boolean;
  consentTextVersion: string;
  locale: Locale;
  firstTouch: AttributionTouch | null;
  lastTouch: AttributionTouch | null;
  sessionTokenHash: string;
  sessionExpiresAt: Date;
  now: Date;
  /** The landing page or the website's register page (S7). */
  channel: "campaign_landing" | "website";
};

function attributionRow(
  s: LeadSubmission,
  touch: AttributionTouch,
  kind: "first" | "last",
): typeof tables.attribution.$inferInsert {
  const p = touch.params;
  return {
    organizationId: s.organizationId,
    leadId: s.leadId,
    touch: kind,
    utmSource: p.utm_source ?? null,
    utmMedium: p.utm_medium ?? null,
    utmCampaign: p.utm_campaign ?? null,
    utmTerm: p.utm_term ?? null,
    utmContent: p.utm_content ?? null,
    gclid: p.gclid ?? null,
    gbraid: p.gbraid ?? null,
    wbraid: p.wbraid ?? null,
    fbclid: p.fbclid ?? null,
    landingPath: touch.landingPath,
    referrerHost: touch.referrerHost,
    capturedAt: new Date(touch.capturedAt),
  };
}

/**
 * Records one landing-form submission in a single scoped transaction: attribution touches,
 * consent (append-only), the HubSpot outbox event and a new intake session.
 * Returns the outbox event id so the caller can try delivery right after the response.
 */
export async function recordLeadSubmission(
  s: LeadSubmission,
): Promise<{ outboxEventId: string }> {
  return withOrg(s.organizationId, async (tx) => {
    // The latest language wins: later email follows what the person last used.
    await tx
      .update(tables.lead)
      .set({ locale: s.locale })
      .where(eq(tables.lead.id, s.leadId));

    const touches: (typeof tables.attribution.$inferInsert)[] = [];
    // First touch only for a brand-new lead; last touch on every submit with campaign data.
    if (s.leadCreated && s.firstTouch)
      touches.push(attributionRow(s, s.firstTouch, "first"));
    if (s.lastTouch) touches.push(attributionRow(s, s.lastTouch, "last"));
    if (touches.length) await tx.insert(tables.attribution).values(touches);

    await tx.insert(tables.consent).values([
      {
        organizationId: s.organizationId,
        leadId: s.leadId,
        purpose: "transactional_report",
        granted: true,
        textVersion: s.consentTextVersion,
        source: s.channel === "website" ? "website_register" : "landing_form",
        capturedAt: s.now,
      },
      {
        organizationId: s.organizationId,
        leadId: s.leadId,
        purpose: "marketing_email",
        granted: s.marketingConsent,
        textVersion: s.consentTextVersion,
        source: s.channel === "website" ? "website_register" : "landing_form",
        capturedAt: s.now,
      },
    ]);

    // First-touch properties only for a new lead, so a later visit never overwrites them.
    const first = s.leadCreated ? (s.firstTouch?.params ?? null) : null;
    const [event] = await tx
      .insert(tables.integrationEvent)
      .values({
        organizationId: s.organizationId,
        provider: "hubspot",
        kind: "hubspot.contact.upsert",
        dedupeKey: `hubspot.contact.upsert:${s.submissionId}`,
        // Ids and non-personal fields only; the email is read at send time.
        payload: {
          leadId: s.leadId,
          categorySlug: s.categorySlug ?? null,
          locale: s.locale,
          marketingConsent: s.marketingConsent,
          consentAt: s.now.toISOString(),
          firstTouch: first && {
            utmSource: first.utm_source ?? null,
            utmMedium: first.utm_medium ?? null,
            utmCampaign: first.utm_campaign ?? null,
            gclidPresent: Boolean(first.gclid),
          },
        },
      })
      .returning({ id: tables.integrationEvent.id });

    await tx.insert(tables.intakeSession).values({
      organizationId: s.organizationId,
      leadId: s.leadId,
      tokenHash: s.sessionTokenHash,
      expiresAt: s.sessionExpiresAt,
      data: { categorySlug: s.categorySlug ?? null },
      channel: s.channel,
    });
    // Website sign-up starts here (S7 /register); the funnel's starts at its code step.
    if (s.channel === "website")
      await recordEvent(tx, s.organizationId, "account.registration.started", {
        data: { channel: "website" },
      });

    return { outboxEventId: event!.id };
  });
}

export {
  findIntakeSession,
  upsertLead,
  type IntakeSessionRef,
} from "@/server/db";

/**
 * Opens a new calculator session for a signed-in account (S6 "Start a new report"): the
 * account's own lead, no landing form. Null when the organization has no lead (an account
 * that signed up without one).
 */
export async function openAccountIntake(s: {
  organizationId: string;
  sessionTokenHash: string;
  sessionExpiresAt: Date;
}): Promise<boolean> {
  return withOrg(s.organizationId, async (tx) => {
    const [lead] = await tx
      .select({ id: tables.lead.id })
      .from(tables.lead)
      .limit(1);
    if (!lead) return false;
    await tx.insert(tables.intakeSession).values({
      organizationId: s.organizationId,
      leadId: lead.id,
      tokenHash: s.sessionTokenHash,
      expiresAt: s.sessionExpiresAt,
      data: { categorySlug: null },
      channel: "account",
    });
    return true;
  });
}
