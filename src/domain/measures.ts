import type { AppEvent, ReportKind } from "@/contracts/events";

/** One row of app.event_measures: counts for an event (and report kind) in a window. */
export type MeasureRow = {
  name: string;
  kind: ReportKind | null;
  events: number;
  reports: number;
  organizations: number;
};

/** A ratio with what it was made from; null when nothing was there to divide by. */
export type Rate = {
  value: number | null;
  numerator: number;
  denominator: number;
};

const rate = (numerator: number, denominator: number): Rate => ({
  value: denominator > 0 ? numerator / denominator : null,
  numerator,
  denominator,
});

/**
 * The change request's leadership measures (§17.2) from event counts. Rates use distinct
 * organizations for account steps and distinct reports for report steps; a rate with no
 * denominator is null ("not enough data"), never 0.
 */
export function leadershipMeasures(rows: readonly MeasureRow[]) {
  const pick = (
    name: AppEvent,
    field: "events" | "reports" | "organizations",
    kind?: ReportKind,
  ) =>
    rows
      .filter((r) => r.name === name && (kind === undefined || r.kind === kind))
      .reduce((n, r) => n + r[field], 0);
  return {
    accountCreation: rate(
      pick("account.registration.completed", "organizations"),
      pick("account.registration.started", "organizations"),
    ),
    freeCompletion: rate(
      pick("report.generation.completed", "reports", "free"),
      pick("report.free.requested", "reports"),
    ),
    freeToPaid: rate(
      pick("payment.succeeded", "reports"),
      pick("report.generation.completed", "reports", "free"),
    ),
    paymentSuccess: rate(
      pick("payment.succeeded", "events"),
      pick("payment.checkout.started", "events"),
    ),
    paidFulfilment: rate(
      pick("report.generation.completed", "reports", "full"),
      pick("payment.succeeded", "reports"),
    ),
    notificationSuccess: rate(
      pick("report.notification.sent", "events"),
      pick("report.notification.sent", "events") +
        pick("report.notification.failed", "events"),
    ),
    retrieval: rate(
      pick("report.viewed", "reports"),
      pick("report.generation.completed", "reports"),
    ),
    pdfDownload: rate(
      pick("report.downloaded", "reports"),
      pick("report.generation.completed", "reports"),
    ),
  };
}
export type LeadershipMeasures = ReturnType<typeof leadershipMeasures>;
