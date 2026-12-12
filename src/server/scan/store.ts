import "server-only";
import { and, desc, eq, type SQL } from "drizzle-orm";
import {
  BASELINE_SCHEMA_VERSION,
  baselineReportSchema,
  stepStateSchema,
  type BaselineReport,
  type StepState,
} from "@/contracts/baseline-report";
import { tables, withOrg } from "@/server/db";
import { queueReportPdf } from "@/server/reports/file-store";
import { z } from "zod";

export { claimScanRuns, type ClaimedScan } from "@/server/db";

export type ScanTarget = {
  businessName: string;
  website: string | null;
  city: string;
  region: string;
  postalCode: string | null;
  categorySlug: string;
  dataMode: "fixture" | "live";
  /** Cities (and ZIPs) the business serves, from the calculator; up to 5. */
  serviceArea: string[];
};

/** What a baseline scan needs about the business, read inside its organization. */
export async function loadScanTarget(
  organizationId: string,
  scanRunId: string,
): Promise<ScanTarget | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        businessName: tables.business.name,
        website: tables.business.website,
        city: tables.location.city,
        region: tables.location.region,
        postalCode: tables.location.postalCode,
        categorySlug: tables.category.slug,
        dataMode: tables.scanRun.dataMode,
        serviceArea: tables.location.serviceArea,
      })
      .from(tables.scanRun)
      .innerJoin(
        tables.reportRequest,
        eq(tables.reportRequest.id, tables.scanRun.reportRequestId),
      )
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
      .innerJoin(
        tables.category,
        eq(tables.category.id, tables.reportTarget.categoryId),
      )
      .where(eq(tables.scanRun.id, scanRunId)),
  );
  const row = rows[0];
  if (!row) return null;
  const area = Array.isArray(row.serviceArea)
    ? row.serviceArea
        .filter((v): v is string => typeof v === "string")
        .slice(0, 5)
    : [];
  return { ...row, serviceArea: area };
}

/** Records progress for the status screen and extends the lease while work continues. */
export async function recordScanSteps(
  organizationId: string,
  scanRunId: string,
  steps: StepState[],
  leaseSeconds: number,
): Promise<void> {
  const current = steps.at(-1)?.step ?? null;
  await withOrg(organizationId, (tx) =>
    tx
      .update(tables.scanRun)
      .set({
        steps,
        currentStep: current,
        lockedUntil: new Date(Date.now() + leaseSeconds * 1000),
        updatedAt: new Date(),
      })
      .where(eq(tables.scanRun.id, scanRunId)),
  );
}

/**
 * Stores the immutable snapshot, marks the run and the request finished and queues the
 * report PDF, atomically.
 */
export async function completeScan(args: {
  organizationId: string;
  scanRunId: string;
  reportRequestId: string;
  report: BaselineReport;
  partial: boolean;
  steps: StepState[];
}): Promise<{ reportFileId: string | null }> {
  const report = baselineReportSchema.parse(args.report);
  const now = new Date();
  return withOrg(args.organizationId, async (tx) => {
    const [snapshot] = await tx
      .insert(tables.reportSnapshot)
      .values({
        organizationId: args.organizationId,
        reportRequestId: args.reportRequestId,
        scanRunId: args.scanRunId,
        schemaVersion: BASELINE_SCHEMA_VERSION,
        dataMode: report.dataMode,
        payload: report,
      })
      .returning({ id: tables.reportSnapshot.id });
    await tx
      .update(tables.scanRun)
      .set({
        status: args.partial ? "partial" : "complete",
        steps: args.steps,
        currentStep: null,
        lockedUntil: null,
        finishedAt: now,
        updatedAt: now,
      })
      .where(eq(tables.scanRun.id, args.scanRunId));
    await tx
      .update(tables.reportRequest)
      .set({ status: "ready", updatedAt: now })
      .where(eq(tables.reportRequest.id, args.reportRequestId));
    // The PDF is made in the same unit of work (ADR-0010: ready once the PDF is stored).
    const reportFileId = await queueReportPdf(tx, {
      organizationId: args.organizationId,
      reportRequestId: args.reportRequestId,
      reportSnapshotId: snapshot!.id,
    });
    return { reportFileId };
  });
}

/** Gives a failed attempt back to the queue, or fails it for good on the last attempt. */
export async function endFailedAttempt(args: {
  organizationId: string;
  scanRunId: string;
  reportRequestId: string;
  errorCode: string;
  final: boolean;
}): Promise<void> {
  const now = new Date();
  await withOrg(args.organizationId, async (tx) => {
    await tx
      .update(tables.scanRun)
      .set({
        status: args.final ? "failed" : "queued",
        errorCode: args.errorCode.slice(0, 80),
        lockedUntil: null,
        finishedAt: args.final ? now : null,
        updatedAt: now,
      })
      .where(eq(tables.scanRun.id, args.scanRunId));
    if (args.final)
      await tx
        .update(tables.reportRequest)
        .set({ status: "failed", updatedAt: now })
        .where(eq(tables.reportRequest.id, args.reportRequestId));
  });
}

export type SessionReport =
  | { state: "none" }
  | {
      state: "queued" | "running" | "failed";
      reportRequestId: string;
      scanRunId: string;
      steps: StepState[];
      attempts: number;
      lockedUntil: Date | null;
    }
  | { state: "ready"; reportRequestId: string; report: BaselineReport };

const stepsSchema = z.array(stepStateSchema);

/** The baseline report (or its progress) for the request an intake session created. */
export function loadSessionReport(
  organizationId: string,
  sessionId: string,
): Promise<SessionReport> {
  return loadBaselineReport(
    organizationId,
    eq(tables.reportRequest.idempotencyKey, `intake:${sessionId}`),
  );
}

/**
 * One report request's baseline report, read inside the organization: a request that
 * belongs to another organization is invisible here (row-level security) and reads "none".
 */
export function loadReportById(
  organizationId: string,
  reportRequestId: string,
): Promise<SessionReport> {
  return loadBaselineReport(
    organizationId,
    eq(tables.reportRequest.id, reportRequestId),
  );
}

async function loadBaselineReport(
  organizationId: string,
  which: SQL,
): Promise<SessionReport> {
  return withOrg(organizationId, async (tx) => {
    const [run] = await tx
      .select({
        id: tables.scanRun.id,
        reportRequestId: tables.reportRequest.id,
        status: tables.scanRun.status,
        steps: tables.scanRun.steps,
        attempts: tables.scanRun.attempts,
        lockedUntil: tables.scanRun.lockedUntil,
      })
      .from(tables.scanRun)
      .innerJoin(
        tables.reportRequest,
        eq(tables.reportRequest.id, tables.scanRun.reportRequestId),
      )
      .where(and(which, eq(tables.scanRun.kind, "baseline")))
      .orderBy(desc(tables.scanRun.createdAt))
      .limit(1);
    if (!run) return { state: "none" };
    if (run.status === "complete" || run.status === "partial") {
      const [snap] = await tx
        .select({ payload: tables.reportSnapshot.payload })
        .from(tables.reportSnapshot)
        .where(eq(tables.reportSnapshot.scanRunId, run.id));
      const report = baselineReportSchema.safeParse(snap?.payload);
      if (report.success)
        return {
          state: "ready",
          reportRequestId: run.reportRequestId,
          report: report.data,
        };
    }
    const steps = stepsSchema.safeParse(run.steps);
    return {
      state:
        run.status === "failed"
          ? "failed"
          : run.status === "queued"
            ? "queued"
            : "running",
      reportRequestId: run.reportRequestId,
      scanRunId: run.id,
      steps: steps.success ? steps.data : [],
      attempts: run.attempts,
      lockedUntil: run.lockedUntil,
    };
  });
}
