import "server-only";
import { and, desc, eq } from "drizzle-orm";
import {
  baselineReportSchema,
  type BaselineReport,
} from "@/contracts/baseline-report";
import { deepReportSchema, type DeepReport } from "@/contracts/deep-report";
import type { Locale } from "@/contracts/locale";
import { PDF_TEMPLATE_VERSION } from "@/domain/report/pdf";
import { tables, withOrg, type ScopedTx } from "@/server/db";

export { claimReportFiles, type ClaimedReportFile } from "@/server/db";

/**
 * Queues the PDF for a new snapshot, inside the transaction that stores the snapshot. The
 * PDF is in the language of the lead's latest form post.
 */
export async function queueReportPdf(
  tx: ScopedTx,
  args: {
    organizationId: string;
    reportRequestId: string;
    reportSnapshotId: string;
  },
): Promise<string | null> {
  const [lead] = await tx
    .select({ locale: tables.lead.locale })
    .from(tables.lead)
    .limit(1);
  const [row] = await tx
    .insert(tables.reportFile)
    .values({
      organizationId: args.organizationId,
      reportRequestId: args.reportRequestId,
      reportSnapshotId: args.reportSnapshotId,
      locale: lead?.locale ?? "en",
      templateVersion: PDF_TEMPLATE_VERSION,
    })
    .onConflictDoNothing()
    .returning({ id: tables.reportFile.id });
  return row?.id ?? null;
}

export type ReportFileRow = {
  id: string;
  status: "queued" | "rendering" | "stored" | "failed";
  attempts: number;
  lockedUntil: Date | null;
  storagePath: string | null;
  locale: Locale;
};

/** The PDF row (newest) of the free or the deep report, read inside the organization. */
export async function loadReportPdf(
  organizationId: string,
  reportRequestId: string,
  kind: "baseline" | "deep" = "baseline",
): Promise<ReportFileRow | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        id: tables.reportFile.id,
        status: tables.reportFile.status,
        attempts: tables.reportFile.attempts,
        lockedUntil: tables.reportFile.lockedUntil,
        storagePath: tables.reportFile.storagePath,
        locale: tables.reportFile.locale,
      })
      .from(tables.reportFile)
      .innerJoin(
        tables.reportSnapshot,
        eq(tables.reportSnapshot.id, tables.reportFile.reportSnapshotId),
      )
      .innerJoin(
        tables.scanRun,
        eq(tables.scanRun.id, tables.reportSnapshot.scanRunId),
      )
      .where(
        and(
          eq(tables.reportFile.reportRequestId, reportRequestId),
          eq(tables.reportFile.kind, "pdf"),
          eq(tables.scanRun.kind, kind),
        ),
      )
      .orderBy(desc(tables.reportFile.createdAt))
      .limit(1),
  );
  return rows[0] ?? null;
}

/**
 * The snapshot a file is printed from. Only a file that a worker holds right now (status
 * "rendering") can be printed, so a print link stops working once the job ends.
 */
export async function loadPrintReport(
  organizationId: string,
  reportFileId: string,
): Promise<{ report: BaselineReport | DeepReport; locale: Locale } | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        payload: tables.reportSnapshot.payload,
        locale: tables.reportFile.locale,
      })
      .from(tables.reportFile)
      .innerJoin(
        tables.reportSnapshot,
        eq(tables.reportSnapshot.id, tables.reportFile.reportSnapshotId),
      )
      .where(
        and(
          eq(tables.reportFile.id, reportFileId),
          eq(tables.reportFile.status, "rendering"),
        ),
      ),
  );
  const row = rows[0];
  if (!row) return null;
  const deep = deepReportSchema.safeParse(row.payload);
  if (deep.success) return { report: deep.data, locale: row.locale };
  const report = baselineReportSchema.safeParse(row.payload);
  return report.success ? { report: report.data, locale: row.locale } : null;
}

/** Records the stored file. Only the worker holding the lease may do this. */
export async function markReportFileStored(
  organizationId: string,
  reportFileId: string,
  file: { storagePath: string; byteSize: number; sha256: string },
): Promise<boolean> {
  const now = new Date();
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .update(tables.reportFile)
      .set({
        status: "stored",
        storagePath: file.storagePath,
        byteSize: file.byteSize,
        sha256: file.sha256,
        storedAt: now,
        lockedUntil: null,
        errorCode: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(tables.reportFile.id, reportFileId),
          eq(tables.reportFile.status, "rendering"),
        ),
      )
      .returning({ id: tables.reportFile.id }),
  );
  return rows.length === 1;
}

/** Gives a failed attempt back to the queue, or fails the file for good. */
export async function endFailedFileAttempt(args: {
  organizationId: string;
  reportFileId: string;
  errorCode: string;
  final: boolean;
}): Promise<void> {
  await withOrg(args.organizationId, (tx) =>
    tx
      .update(tables.reportFile)
      .set({
        status: args.final ? "failed" : "queued",
        errorCode: args.errorCode.slice(0, 80),
        lockedUntil: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(tables.reportFile.id, args.reportFileId),
          eq(tables.reportFile.status, "rendering"),
        ),
      ),
  );
}
