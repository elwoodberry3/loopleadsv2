import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { LOCALES, type Locale } from "@/contracts/locale";
import { getDb } from "./client";

/**
 * Named, audited entry points that run before an organization is known. Each wraps one
 * SECURITY DEFINER function with a narrow contract. Nothing else may bypass withOrg().
 */

const upsertLeadResult = z.object({
  lead_id: z.uuid(),
  organization_id: z.uuid(),
  created: z.boolean(),
});

export type UpsertLeadResult = {
  leadId: string;
  organizationId: string;
  created: boolean;
};

/** Finds or creates the lead (and its prospect organization) for an email. */
export async function upsertLead(
  email: string,
  emailNormalized: string,
): Promise<UpsertLeadResult> {
  const rows = await getDb().execute(
    sql`select lead_id, organization_id, created from app.upsert_lead(${email}, ${emailNormalized})`,
  );
  const row = upsertLeadResult.parse(rows[0]);
  return {
    leadId: row.lead_id,
    organizationId: row.organization_id,
    created: row.created,
  };
}

/** Counts one hit against a fixed window. Returns true while within the limit. */
export async function hitRateLimit(
  keyHash: string,
  windowSeconds: number,
  max: number,
): Promise<boolean> {
  const rows = await getDb().execute(
    sql`select app.hit_rate_limit(${keyHash}, ${windowSeconds}, ${max}) as allowed`,
  );
  return z.object({ allowed: z.boolean() }).parse(rows[0]).allowed;
}

const intakeSessionRow = z.object({
  session_id: z.uuid(),
  organization_id: z.uuid(),
  lead_id: z.uuid(),
  status: z.enum(["active", "submitted", "expired"]),
  step: z.string(),
  expires_at: z.union([z.date(), z.string()]).transform((v) => new Date(v)),
});

export type IntakeSessionRef = {
  sessionId: string;
  organizationId: string;
  leadId: string;
  status: "active" | "submitted" | "expired";
  step: string;
  expiresAt: Date;
};

/** Resolves a session from the SHA-256 hex of its cookie token. */
export async function findIntakeSession(
  tokenHash: string,
): Promise<IntakeSessionRef | null> {
  const rows = await getDb().execute(
    sql`select * from app.find_intake_session(${tokenHash})`,
  );
  if (!rows[0]) return null;
  const r = intakeSessionRow.parse(rows[0]);
  return {
    sessionId: r.session_id,
    organizationId: r.organization_id,
    leadId: r.lead_id,
    status: r.status,
    step: r.step,
    expiresAt: r.expires_at,
  };
}

const claimedEventRow = z.object({
  id: z.uuid(),
  organization_id: z.uuid(),
  provider: z.string(),
  kind: z.string(),
  payload: z.unknown(),
  attempts: z.number().int(),
});

export type ClaimedEvent = {
  id: string;
  organizationId: string;
  provider: string;
  kind: string;
  payload: unknown;
  attempts: number;
};

/** Leases due outbox events across organizations (SKIP LOCKED). */
export async function claimIntegrationEvents(
  limit: number,
  leaseSeconds: number,
  ids?: string[],
): Promise<ClaimedEvent[]> {
  const idList =
    ids && ids.length
      ? sql`${`{${ids.map((i) => z.uuid().parse(i)).join(",")}}`}::uuid[]`
      : sql`null`;
  const rows = await getDb().execute(
    sql`select * from app.claim_integration_events(${limit}, ${leaseSeconds}, ${idList})`,
  );
  return rows.map((row) => {
    const r = claimedEventRow.parse(row);
    return {
      id: r.id,
      organizationId: r.organization_id,
      provider: r.provider,
      kind: r.kind,
      payload: r.payload,
      attempts: r.attempts,
    };
  });
}

const claimedScanRow = z.object({
  id: z.uuid(),
  organization_id: z.uuid(),
  report_request_id: z.uuid(),
  kind: z.enum(["baseline", "deep"]),
  attempts: z.number().int(),
});

export type ClaimedScan = {
  id: string;
  organizationId: string;
  reportRequestId: string;
  kind: "baseline" | "deep";
  attempts: number;
};

/** Leases runnable scans across organizations (SKIP LOCKED), see app.claim_scan_runs. */
export async function claimScanRuns(
  limit: number,
  leaseSeconds: number,
  maxAttempts: number,
  ids?: string[],
  kind: "baseline" | "deep" = "baseline",
): Promise<ClaimedScan[]> {
  const idList =
    ids && ids.length
      ? sql`${`{${ids.map((i) => z.uuid().parse(i)).join(",")}}`}::uuid[]`
      : sql`null`;
  const rows = await getDb().execute(
    sql`select * from app.claim_scan_runs(${limit}, ${leaseSeconds}, ${maxAttempts}, ${idList}, ${kind}::app.scan_kind)`,
  );
  return rows.map((row) => {
    const r = claimedScanRow.parse(row);
    return {
      id: r.id,
      organizationId: r.organization_id,
      reportRequestId: r.report_request_id,
      kind: r.kind,
      attempts: r.attempts,
    };
  });
}

/** Records a Stripe event id outside any organization; false for a redelivery. */
export async function recordStripeEvent(
  eventId: string,
  type: string,
): Promise<boolean> {
  const rows = await getDb().execute(
    sql`select app.record_stripe_event(${eventId}, ${type}) as fresh`,
  );
  return z.object({ fresh: z.boolean() }).parse(rows[0]).fresh;
}

const accountRow = z.object({
  user_id: z.uuid(),
  organization_id: z.uuid(),
  created: z.boolean(),
  welcome_event_id: z.uuid().nullable(),
});

/**
 * Links a Supabase-verified identity to its app_user and organization (app.ensure_account).
 * Call only with a subject and email returned by the auth provider after verification.
 */
export async function ensureAccount(args: {
  subject: string;
  email: string;
  locale: "en" | "es";
  welcome: Record<string, string>;
}) {
  const rows = await getDb().execute(
    sql`select * from app.ensure_account(${args.subject}, ${args.email}, ${args.locale}::app.locale, ${JSON.stringify(args.welcome)}::jsonb)`,
  );
  const r = accountRow.parse(rows[0]);
  return {
    userId: r.user_id,
    organizationId: r.organization_id,
    created: r.created,
    welcomeEventId: r.welcome_event_id,
  };
}

const resolvedRow = z.object({
  user_id: z.uuid(),
  organization_id: z.uuid(),
  email: z.string(),
  locale: z.enum(["en", "es"]),
});

/** The account for a verified auth subject, or null when none is linked yet. */
export async function resolveAccount(subject: string) {
  const rows = await getDb().execute(
    sql`select * from app.resolve_account(${subject})`,
  );
  if (!rows[0]) return null;
  const r = resolvedRow.parse(rows[0]);
  return {
    userId: r.user_id,
    organizationId: r.organization_id,
    email: r.email,
    locale: r.locale,
  };
}

const claimedFileRow = z.object({
  id: z.uuid(),
  organization_id: z.uuid(),
  report_request_id: z.uuid(),
  report_snapshot_id: z.uuid(),
  locale: z.enum(LOCALES),
  template_version: z.number().int(),
  attempts: z.number().int(),
});

export type ClaimedReportFile = {
  id: string;
  organizationId: string;
  reportRequestId: string;
  reportSnapshotId: string;
  locale: Locale;
  templateVersion: number;
  attempts: number;
};

/** Leases report files to render across organizations (SKIP LOCKED), see app.claim_report_files. */
export async function claimReportFiles(
  limit: number,
  leaseSeconds: number,
  maxAttempts: number,
  ids?: string[],
): Promise<ClaimedReportFile[]> {
  const idList =
    ids && ids.length
      ? sql`${`{${ids.map((i) => z.uuid().parse(i)).join(",")}}`}::uuid[]`
      : sql`null`;
  const rows = await getDb().execute(
    sql`select * from app.claim_report_files(${limit}, ${leaseSeconds}, ${maxAttempts}, ${idList})`,
  );
  return rows.map((row) => {
    const r = claimedFileRow.parse(row);
    return {
      id: r.id,
      organizationId: r.organization_id,
      reportRequestId: r.report_request_id,
      reportSnapshotId: r.report_snapshot_id,
      locale: r.locale,
      templateVersion: r.template_version,
      attempts: r.attempts,
    };
  });
}

const undeliveredRow = z.object({
  purchase_id: z.uuid(),
  organization_id: z.uuid(),
  report_request_id: z.uuid(),
  paid_at: z.coerce.date(),
  scan_run_id: z.uuid().nullable(),
  run_status: z
    .enum(["queued", "running", "partial", "complete", "failed"])
    .nullable(),
  locked_until: z.coerce.date().nullable(),
  has_snapshot: z.boolean(),
});

export type UndeliveredPaidReport = {
  purchaseId: string;
  organizationId: string;
  reportRequestId: string;
  paidAt: Date;
  scanRunId: string | null;
  runStatus: "queued" | "running" | "partial" | "complete" | "failed" | null;
  lockedUntil: Date | null;
  hasSnapshot: boolean;
};

/** Paid deep reports not delivered yet, across organizations (S5 hourly check). */
export async function undeliveredPaidReports(
  limit = 100,
): Promise<UndeliveredPaidReport[]> {
  const rows = await getDb().execute(
    sql`select * from app.undelivered_paid_reports(${limit})`,
  );
  return rows.map((row) => {
    const r = undeliveredRow.parse(row);
    return {
      purchaseId: r.purchase_id,
      organizationId: r.organization_id,
      reportRequestId: r.report_request_id,
      paidAt: r.paid_at,
      scanRunId: r.scan_run_id,
      runStatus: r.run_status,
      lockedUntil: r.locked_until,
      hasSnapshot: r.has_snapshot,
    };
  });
}

/** (Re)starts the deep scan of a paid report (app.start_deep_scan refuses unpaid ones). */
export async function startDeepScanRun(
  reportRequestId: string,
  budgetUsd = 15,
): Promise<string> {
  const rows = await getDb().execute(
    sql`select app.start_deep_scan(${z.uuid().parse(reportRequestId)}::uuid, ${budgetUsd}) as id`,
  );
  return z.object({ id: z.uuid() }).parse(rows[0]).id;
}

/** Saves the email language chosen in Settings (S6) for a user resolved from a verified sign-in. */
export async function setAccountLocale(userId: string, locale: "en" | "es") {
  await getDb().execute(
    sql`select app.set_account_locale(${userId}::uuid, ${locale}::app.locale)`,
  );
}

const measureRow = z.object({
  name: z.string(),
  kind: z.enum(["free", "full"]).nullable(),
  events: z.coerce.number(),
  reports: z.coerce.number(),
  organizations: z.coerce.number(),
});

/** Counts per event in a window, for the owner's Measures page (app.event_measures). */
export async function eventMeasures(from: Date, to: Date) {
  const rows = await getDb().execute(
    sql`select * from app.event_measures(${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`,
  );
  return z.array(measureRow).parse([...rows]);
}

const funnelRow = z.object({
  measure: z.string(),
  numerator: z.coerce.number(),
  denominator: z.coerce.number(),
});

/** Cohort rates for the leadership measures (app.funnel_measures, migration 0014). */
export async function funnelMeasures(from: Date, to: Date) {
  const rows = await getDb().execute(
    sql`select * from app.funnel_measures(${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`,
  );
  return z.array(funnelRow).parse([...rows]);
}

const latencyRow = z.object({
  kind: z.enum(["free", "full"]),
  reports: z.coerce.number(),
  p50_seconds: z.coerce.number().nullable(),
  p90_seconds: z.coerce.number().nullable(),
});

/** Queued-to-completed time per report kind (app.generation_latency). */
export async function generationLatency(from: Date, to: Date) {
  const rows = await getDb().execute(
    sql`select * from app.generation_latency(${from.toISOString()}::timestamptz, ${to.toISOString()}::timestamptz)`,
  );
  return z
    .array(latencyRow)
    .parse([...rows])
    .map((r) => ({
      kind: r.kind,
      reports: r.reports,
      p50Seconds: r.p50_seconds,
      p90Seconds: r.p90_seconds,
    }));
}

const lateRow = z.object({
  report_request_id: z.uuid(),
  organization_id: z.uuid(),
  kind: z.enum(["free", "full"]),
});

/** Reports past the delivery targets (DEC-011), see app.late_reports. */
export async function lateReports(freeMinutes: number, fullMinutes: number) {
  const rows = await getDb().execute(
    sql`select * from app.late_reports(${freeMinutes}::int, ${fullMinutes}::int)`,
  );
  return z
    .array(lateRow)
    .parse([...rows])
    .map((r) => ({
      reportRequestId: r.report_request_id,
      organizationId: r.organization_id,
      kind: r.kind,
    }));
}

const sweepRow = z.object({ item: z.string(), rows: z.coerce.number() });

/** Retention (DEC-009): counts, and deletes only when `apply` (app.retention_sweep). */
export async function retentionSweep(apply: boolean) {
  const rows = await getDb().execute(
    sql`select * from app.retention_sweep(${apply})`,
  );
  return z.array(sweepRow).parse([...rows]);
}
