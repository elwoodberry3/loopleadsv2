import type { ReportKind } from "@/contracts/events";

/** One row of app.event_measures: counts for an event (and report kind) in a window. */
export type MeasureRow = {
  name: string;
  kind: ReportKind | null;
  events: number;
  reports: number;
  organizations: number;
};

/**
 * One row of app.funnel_measures: of the subjects (organizations or reports) that started a
 * step in the window, how many reached the next step at or after the start.
 */
export type FunnelRow = {
  measure: string;
  numerator: number;
  denominator: number;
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

/** The change request's leadership measures (§17.2), keyed as app.funnel_measures names them. */
export const FUNNEL_MEASURES = {
  accountCreation: "account_creation",
  freeCompletion: "free_completion",
  freeToPaid: "free_to_paid",
  paymentSuccess: "payment_success",
  paidFulfilment: "paid_fulfilment",
  notificationSuccess: "notification_success",
  retrieval: "retrieval",
  pdfDownload: "pdf_download",
} as const;

type MeasureKey = keyof typeof FUNNEL_MEASURES;

/**
 * Leadership rates from cohort rows. The numerator is always part of the denominator, so a
 * rate stays within 0–100%; a measure with no cohort is null ("not enough data"), never 0.
 */
export function leadershipMeasures(rows: readonly FunnelRow[]) {
  const out = {} as Record<MeasureKey, Rate>;
  for (const [key, name] of Object.entries(FUNNEL_MEASURES) as [
    MeasureKey,
    string,
  ][]) {
    const row = rows.find((r) => r.measure === name);
    const denominator = row?.denominator ?? 0;
    out[key] = rate(Math.min(row?.numerator ?? 0, denominator), denominator);
  }
  return out;
}
export type LeadershipMeasures = ReturnType<typeof leadershipMeasures>;
