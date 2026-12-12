import "server-only";
import { z } from "zod";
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
): Promise<ReportView | null> {
  if (!z.uuid().safeParse(reportRequestId).success) return null;
  const report = await loadReportById(account.organizationId, reportRequestId);
  return report.state === "none" ? null : reportViewFor(report, now);
}

export { listAccountReports } from "@/server/reports/notify-store";
