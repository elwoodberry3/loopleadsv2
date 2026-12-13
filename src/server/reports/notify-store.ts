import "server-only";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { tables, withOrg } from "@/server/db";

/**
 * True when the request's free (baseline) report has its PDF stored: the report counts as
 * ready only then (ADR-0010).
 */
const baselinePdfStored = sql<boolean>`exists (
  select 1 from app.report_file f
  join app.report_snapshot s on s.id = f.report_snapshot_id
  join app.scan_run r on r.id = s.scan_run_id
  where f.report_request_id = ${tables.reportRequest.id}
    and f.status = 'stored' and r.kind = 'baseline')`;

/**
 * Queues one "report ready" email per ready report in this organization, once an account
 * exists there (dedupe key per report). A report is ready once its PDF is stored.
 * Returns the new event ids to deliver now.
 */
export async function queueReportReadyEmails(
  organizationId: string,
  origin: string,
): Promise<string[]> {
  return withOrg(organizationId, async (tx) => {
    const [member] = await tx
      .select({ id: tables.membership.id })
      .from(tables.membership)
      .limit(1);
    if (!member) return [];
    const ready = await tx
      .select({ id: tables.reportRequest.id })
      .from(tables.reportRequest)
      .where(and(eq(tables.reportRequest.status, "ready"), baselinePdfStored));
    if (!ready.length) return [];
    const inserted = await tx
      .insert(tables.integrationEvent)
      .values(
        ready.map((r) => ({
          organizationId,
          provider: "resend",
          kind: "resend.email.report_ready",
          dedupeKey: `resend.report_ready:${r.id}`,
          payload: { reportRequestId: r.id, origin },
        })),
      )
      .onConflictDoNothing({ target: tables.integrationEvent.dedupeKey })
      .returning({ id: tables.integrationEvent.id });
    return inserted.map((e) => e.id);
  });
}

/** Who gets account emails for an organization: its first owner. Read at send time. */
export async function loadOwnerForEmail(
  organizationId: string,
): Promise<{ userId: string; email: string; locale: "en" | "es" } | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        userId: tables.appUser.id,
        email: tables.appUser.email,
        locale: tables.appUser.locale,
      })
      .from(tables.membership)
      .innerJoin(
        tables.appUser,
        eq(tables.appUser.id, tables.membership.userId),
      )
      .where(eq(tables.membership.role, "owner"))
      .orderBy(asc(tables.membership.createdAt))
      .limit(1),
  );
  return rows[0] ?? null;
}

/** The business name for a report, for the email subject. */
export async function loadReportBusinessName(
  organizationId: string,
  reportRequestId: string,
): Promise<string | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({ name: tables.business.name })
      .from(tables.reportRequest)
      .innerJoin(
        tables.reportTarget,
        eq(tables.reportTarget.id, tables.reportRequest.reportTargetId),
      )
      .innerJoin(
        tables.business,
        eq(tables.business.id, tables.reportTarget.businessId),
      )
      .where(eq(tables.reportRequest.id, reportRequestId)),
  );
  return rows[0]?.name ?? null;
}

/** The organization's free reports, newest first, for the account page. */
export async function listAccountReports(organizationId: string) {
  return withOrg(organizationId, (tx) =>
    tx
      .select({
        id: tables.reportRequest.id,
        status: tables.reportRequest.status,
        createdAt: tables.reportRequest.createdAt,
        businessName: tables.business.name,
        city: tables.location.city,
        region: tables.location.region,
        pdfStored: baselinePdfStored,
      })
      .from(tables.reportRequest)
      .innerJoin(
        tables.reportTarget,
        eq(tables.reportTarget.id, tables.reportRequest.reportTargetId),
      )
      .innerJoin(
        tables.business,
        eq(tables.business.id, tables.reportTarget.businessId),
      )
      .innerJoin(
        tables.location,
        eq(tables.location.id, tables.reportTarget.locationId),
      )
      .orderBy(desc(tables.reportRequest.createdAt))
      .limit(50),
  );
}

/**
 * Queues the paid "full report is ready" email once the deep report's PDF is stored
 * (delivered, S5), one per report. Returns the new event ids to deliver now.
 */
export async function queueDeepReadyEmails(
  organizationId: string,
  origin: string,
): Promise<string[]> {
  return withOrg(organizationId, async (tx) => {
    const ready = await tx
      .select({ id: tables.reportRequest.id })
      .from(tables.reportRequest)
      .where(
        sql`exists (
          select 1 from app.report_file f
          join app.report_snapshot s on s.id = f.report_snapshot_id
          join app.scan_run r on r.id = s.scan_run_id
          where f.report_request_id = ${tables.reportRequest.id}
            and f.status = 'stored' and r.kind = 'deep')`,
      );
    if (!ready.length) return [];
    const inserted = await tx
      .insert(tables.integrationEvent)
      .values(
        ready.map((r) => ({
          organizationId,
          provider: "resend",
          kind: "resend.email.deep_ready",
          dedupeKey: `resend.deep_ready:${r.id}`,
          payload: { reportRequestId: r.id, origin },
        })),
      )
      .onConflictDoNothing({ target: tables.integrationEvent.dedupeKey })
      .returning({ id: tables.integrationEvent.id });
    return inserted.map((e) => e.id);
  });
}
