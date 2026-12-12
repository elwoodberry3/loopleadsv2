import "server-only";
import { z } from "zod";
import { PDF_QUEUE, pdfStateFor, type PdfState } from "@/domain/report/pdf";
import { loadReportPdf } from "@/server/reports/file-store";
import { loadReportById, type SessionReport } from "@/server/scan/store";
import { SCAN_QUEUE } from "@/use-cases/scan/baseline";

export type ReportView = {
  report: SessionReport;
  /** Set when the scan waits with no live worker: the page starts one. */
  kickScanRunId: string | null;
};

/** Progress as the page should show it, and whether a stalled scan needs a worker. */
export function reportViewFor(
  report: SessionReport,
  now = new Date(),
): ReportView {
  if (report.state !== "queued" && report.state !== "running")
    return { report, kickScanRunId: null };
  const idle = !report.lockedUntil || report.lockedUntil <= now;
  if (!idle) return { report, kickScanRunId: null };
  // No worker holds it: retry if attempts remain, otherwise it has failed for good.
  return report.attempts < SCAN_QUEUE.maxAttempts
    ? { report, kickScanRunId: report.scanRunId }
    : { report: { ...report, state: "failed" }, kickScanRunId: null };
}

/**
 * A report for the signed-in account. Another organization's report, a malformed id or
 * an unknown id all come back null, so the page answers "not found" the same way.
 */
export async function getAccountReport(
  account: { organizationId: string },
  reportRequestId: string,
  now = new Date(),
): Promise<(ReportView & { pdf: PdfView }) | null> {
  if (!z.uuid().safeParse(reportRequestId).success) return null;
  const report = await loadReportById(account.organizationId, reportRequestId);
  if (report.state === "none") return null;
  const view = reportViewFor(report, now);
  if (view.report.state !== "ready")
    return { ...view, pdf: { state: "none", kickFileId: null } };
  const file = await loadReportPdf(account.organizationId, reportRequestId);
  const pdf = pdfStateFor(file, PDF_QUEUE.maxAttempts, now);
  return {
    ...view,
    pdf: {
      state: pdf.state,
      kickFileId: pdf.needsWorker && file ? file.id : null,
    },
  };
}

/** The report's PDF as the page shows it, and whether a stalled PDF job needs a worker. */
export type PdfView = { state: PdfState; kickFileId: string | null };

export { listAccountReports } from "@/server/reports/notify-store";
