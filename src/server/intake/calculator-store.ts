import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import type { ReportAcquisition } from "@/contracts/acquisition";
import {
  calculatorDraftSchema,
  isCalculatorStep,
  type CalculatorDraft,
  type CalculatorStep,
  type CalculatorSubmission,
} from "@/contracts/calculator";
import { tables, withOrg, type ScopedTx } from "@/server/db";
import { recordEvent } from "@/server/events/store";

export type CalculatorSession = {
  sessionId: string;
  organizationId: string;
  leadId: string;
  status: "active" | "submitted" | "expired";
  step: CalculatorStep;
  draft: CalculatorDraft;
  /** Where the report goes. Shown back to the person on their own session only. */
  email: string | null;
};

const idempotencyKey = (sessionId: string) => `intake:${sessionId}`;

/** Loads the calculator state for one intake session, inside its organization scope. */
export async function loadCalculatorSession(ref: {
  sessionId: string;
  organizationId: string;
}): Promise<CalculatorSession | null> {
  return withOrg(ref.organizationId, async (tx) => {
    const [row] = await tx
      .select({
        leadId: tables.intakeSession.leadId,
        status: tables.intakeSession.status,
        step: tables.intakeSession.step,
        data: tables.intakeSession.data,
        email: tables.lead.email,
      })
      .from(tables.intakeSession)
      .leftJoin(
        tables.lead,
        and(
          eq(tables.lead.id, tables.intakeSession.leadId),
          eq(tables.lead.organizationId, tables.intakeSession.organizationId),
        ),
      )
      .where(eq(tables.intakeSession.id, ref.sessionId));
    if (!row) return null;
    const draft = calculatorDraftSchema.safeParse(row.data);
    return {
      sessionId: ref.sessionId,
      organizationId: ref.organizationId,
      leadId: row.leadId,
      status: row.status,
      // Sessions created by the landing form start at "business".
      step: isCalculatorStep(row.step) ? row.step : "business",
      draft: draft.success ? draft.data : {},
      email: row.email,
    };
  });
}

/** Saves progress (Next, Back or Save). Only an active session can change. */
export async function saveCalculatorDraft(
  ref: { sessionId: string; organizationId: string },
  draft: CalculatorDraft,
  step: CalculatorStep,
  now: Date,
): Promise<boolean> {
  const rows = await withOrg(ref.organizationId, (tx) =>
    tx
      .update(tables.intakeSession)
      .set({ data: draft, step, updatedAt: now })
      .where(
        and(
          eq(tables.intakeSession.id, ref.sessionId),
          eq(tables.intakeSession.status, "active"),
        ),
      )
      .returning({ id: tables.intakeSession.id }),
  );
  return rows.length === 1;
}

export type SubmitCalculatorResult =
  | {
      kind: "created" | "existing";
      reportRequestId: string;
      outboxEventId: string | null;
      scanRunId: string | null;
    }
  /** This organization already had a free report for this business in the window. */
  | { kind: "duplicate"; reportRequestId: string }
  /** Another organization did (DEC-008); nothing about it is returned. */
  | { kind: "limit_reached" }
  | { kind: "not_active" };

/**
 * Turns a valid calculator submission into business, location, report target, one
 * report request and its queued baseline scan, in one transaction. The session row is locked first, so a double
 * click or a second tab waits and then sees "submitted": one request per session.
 */
export async function submitCalculatorSession(
  ref: { sessionId: string; organizationId: string; leadId: string },
  submission: CalculatorSubmission,
  draft: CalculatorDraft,
  now: Date,
  scanDataMode: "fixture" | "live" = "live",
  limit?: { businessKey: string; windowDays: number },
): Promise<SubmitCalculatorResult> {
  return withOrg(ref.organizationId, async (tx) => {
    const [session] = await tx
      .select({
        status: tables.intakeSession.status,
        channel: tables.intakeSession.channel,
      })
      .from(tables.intakeSession)
      .where(eq(tables.intakeSession.id, ref.sessionId))
      .for("update");
    if (!session) return { kind: "not_active" };

    if (session.status === "submitted") {
      const [existing] = await tx
        .select({ id: tables.reportRequest.id })
        .from(tables.reportRequest)
        .where(
          eq(
            tables.reportRequest.idempotencyKey,
            idempotencyKey(ref.sessionId),
          ),
        );
      return existing
        ? {
            kind: "existing",
            reportRequestId: existing.id,
            outboxEventId: null,
            scanRunId: null,
          }
        : { kind: "not_active" };
    }
    if (session.status !== "active") return { kind: "not_active" };

    if (limit) {
      const rows = await tx.execute(
        sql`select organization_id, report_request_id from app.recent_free_report(${limit.businessKey}, ${limit.windowDays})`,
      );
      const recent = rows[0] as
        { organization_id: string; report_request_id: string } | undefined;
      if (recent)
        return recent.organization_id === ref.organizationId
          ? { kind: "duplicate", reportRequestId: recent.report_request_id }
          : { kind: "limit_reached" };
    }

    const [category] = await tx
      .select({ id: tables.category.id })
      .from(tables.category)
      .where(eq(tables.category.slug, submission.category));
    if (!category)
      throw new Error(`category not seeded: ${submission.category}`);

    const [business] = await tx
      .insert(tables.business)
      .values({
        organizationId: ref.organizationId,
        name: submission.businessName,
        website: submission.website ?? null,
        categoryId: category.id,
      })
      .returning({ id: tables.business.id });

    const [location] = await tx
      .insert(tables.location)
      .values({
        organizationId: ref.organizationId,
        businessId: business!.id,
        streetAddress: submission.streetAddress ?? null,
        city: submission.city,
        region: submission.region,
        postalCode: submission.postalCode,
        country: "US",
        serviceArea: submission.serviceArea,
      })
      .returning({ id: tables.location.id });

    const [target] = await tx
      .insert(tables.reportTarget)
      .values({
        organizationId: ref.organizationId,
        businessId: business!.id,
        locationId: location!.id,
        categoryId: category.id,
      })
      .returning({ id: tables.reportTarget.id });

    const [request] = await tx
      .insert(tables.reportRequest)
      .values({
        organizationId: ref.organizationId,
        reportTargetId: target!.id,
        idempotencyKey: idempotencyKey(ref.sessionId),
        businessKey: limit?.businessKey ?? null,
        // Where it started and the lead's campaign touches at this moment (S7, FR-ACQ-003).
        acquisitionChannel: session.channel,
        acquisition: await latestTouches(tx, ref.leadId),
      })
      .returning({ id: tables.reportRequest.id });

    // The free baseline scan is queued with the request (ADR-0009); a worker claims it.
    const [scan] = await tx
      .insert(tables.scanRun)
      .values({
        organizationId: ref.organizationId,
        reportRequestId: request!.id,
        provider: "baseline",
        dataMode: scanDataMode,
        kind: "baseline",
      })
      .returning({ id: tables.scanRun.id });

    // §17 events, committed with the request they describe.
    const tracked = { reportRequestId: request!.id, kind: "free" as const };
    await recordEvent(tx, ref.organizationId, "report.free.requested", {
      ...tracked,
      data: { channel: session.channel },
    });
    await recordEvent(
      tx,
      ref.organizationId,
      "report.generation.queued",
      tracked,
    );

    await tx
      .update(tables.intakeSession)
      .set({ status: "submitted", step: "review", data: draft, updatedAt: now })
      .where(eq(tables.intakeSession.id, ref.sessionId));

    // Ids only: the business name and city are read from the database at send time.
    const [event] = await tx
      .insert(tables.integrationEvent)
      .values({
        organizationId: ref.organizationId,
        provider: "hubspot",
        kind: "hubspot.contact.business",
        dedupeKey: `hubspot.contact.business:${ref.sessionId}`,
        payload: {
          leadId: ref.leadId,
          businessId: business!.id,
          locationId: location!.id,
        },
      })
      .returning({ id: tables.integrationEvent.id });

    return {
      kind: "created",
      reportRequestId: request!.id,
      outboxEventId: event!.id,
      scanRunId: scan!.id,
    };
  });
}

/** The lead's latest first and last campaign touch, as stored at landing or register time. */
async function latestTouches(
  tx: ScopedTx,
  leadId: string,
): Promise<ReportAcquisition> {
  const rows = await tx
    .select()
    .from(tables.attribution)
    .where(eq(tables.attribution.leadId, leadId))
    .orderBy(desc(tables.attribution.capturedAt));
  const pick = (kind: "first" | "last") => {
    const r = rows.find((x) => x.touch === kind);
    return r
      ? {
          utmSource: r.utmSource,
          utmMedium: r.utmMedium,
          utmCampaign: r.utmCampaign,
          utmTerm: r.utmTerm,
          utmContent: r.utmContent,
          gclid: r.gclid,
          gbraid: r.gbraid,
          wbraid: r.wbraid,
          fbclid: r.fbclid,
          landingPath: r.landingPath,
          referrerHost: r.referrerHost,
          capturedAt: r.capturedAt.toISOString(),
        }
      : null;
  };
  return { first: pick("first"), last: pick("last") };
}
