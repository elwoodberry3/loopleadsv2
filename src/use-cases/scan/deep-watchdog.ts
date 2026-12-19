import "server-only";
import { queueAlert } from "@/server/alerts/store";
import { requestDeliveryRefund } from "@/server/checkout/store";
import { lateReports } from "@/server/events/store";
import {
  startDeepScanRun,
  undeliveredPaidReports,
  type UndeliveredPaidReport,
} from "@/server/delivery/store";
import { log } from "@/server/log";
import { siteOriginFromEnv } from "@/use-cases/checkout/urls";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { requestPdfJobs } from "@/use-cases/reports/pdf-request";
import { requestDeepJobs } from "./deep-request";

/** Owner policy (2026-12-10): a paid report not delivered within 24 hours is refunded. */
export const DELIVERY_PROMISE_MS = 24 * 60 * 60 * 1000;

/** Delivery targets that raise an alert (DEC-011, owner 2026-12-19). */
export const LATE_FREE_MINUTES = 5;
export const LATE_FULL_MINUTES = 45;

export type WatchdogAction = "refund" | "restart" | "wait" | "pdf";

/**
 * What to do with one undelivered paid report. Pure: "refund" past 24 hours; "pdf" when
 * the report exists but its PDF is not stored yet; "restart" when nothing holds the run;
 * otherwise "wait" (a worker holds it right now).
 */
export function watchdogAction(
  r: UndeliveredPaidReport,
  now: Date,
): WatchdogAction {
  if (now.getTime() - r.paidAt.getTime() >= DELIVERY_PROMISE_MS)
    return "refund";
  if (r.hasSnapshot) return "pdf";
  const held =
    r.runStatus === "running" && r.lockedUntil !== null && r.lockedUntil > now;
  return held ? "wait" : "restart";
}

/**
 * The hourly paid-delivery check (S5): restarts paid deep scans that stalled or failed
 * (answers already collected are kept, the $15 ceiling covers all tries), nudges missing
 * PDFs, and refunds reports not delivered within 24 hours of payment.
 */
export async function runDeepWatchdog(now = new Date()) {
  const counts = {
    checked: 0,
    refunded: 0,
    restarted: 0,
    waiting: 0,
    pdf: 0,
    errors: 0,
    late: 0,
  };
  const outbox: string[] = [];
  const restart: string[] = [];
  let pdfSweep = false;
  for (const r of await undeliveredPaidReports(100)) {
    counts.checked += 1;
    try {
      const action = watchdogAction(r, now);
      if (action === "refund") {
        const ids = await requestDeliveryRefund({
          organizationId: r.organizationId,
          purchaseId: r.purchaseId,
          reportRequestId: r.reportRequestId,
          origin: siteOriginFromEnv(),
        });
        outbox.push(...ids);
        if (ids.length) {
          counts.refunded += 1;
          log.warn("delivery.refund_requested", { purchaseId: r.purchaseId });
          const alert = await queueAlert(
            r.organizationId,
            "refund_issued",
            r.purchaseId,
            { reportRequestId: r.reportRequestId, detail: "full" },
          );
          if (alert) outbox.push(alert);
        }
      } else if (action === "restart") {
        restart.push(await startDeepScanRun(r.reportRequestId));
        counts.restarted += 1;
      } else if (action === "pdf") {
        pdfSweep = true;
        counts.pdf += 1;
      } else counts.waiting += 1;
    } catch (error) {
      counts.errors += 1;
      log.error("delivery.check_failed", { purchaseId: r.purchaseId, error });
    }
  }
  // Reports past the delivery targets (DEC-011): one alert per report.
  for (const late of await lateReports(LATE_FREE_MINUTES, LATE_FULL_MINUTES)) {
    const alert = await queueAlert(
      late.organizationId,
      "report_late",
      `${late.kind}:${late.reportRequestId}`,
      { reportRequestId: late.reportRequestId, detail: late.kind },
    );
    if (alert) {
      outbox.push(alert);
      counts.late += 1;
    }
  }
  if (outbox.length) await drainOutbox({ ids: outbox });
  for (const id of restart) await requestDeepJobs([id]);
  if (pdfSweep) await requestPdfJobs();
  log.info("delivery.checked", counts);
  return counts;
}
