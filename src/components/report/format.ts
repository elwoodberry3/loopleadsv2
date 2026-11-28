import type {
  Evidence,
  Metric,
  Ratio,
  SignalUnit,
} from "@/contracts/report-snapshot";

export const evidenceLabel: Record<Evidence, string> = {
  OBSERVED: "Observed",
  ESTIMATED: "Estimated",
  UNAVAILABLE: "Not measured",
};

export function formatRatio(r: Ratio): string {
  return `${r.count} of ${r.total}`;
}

export function formatNumber(value: number, unit: SignalUnit): string {
  switch (unit) {
    case "percent":
      return `${value}%`;
    case "perMonth":
      return `${value} / month`;
    case "rating":
      return `${value.toFixed(1)} stars`;
    case "count":
      return value.toLocaleString("en-US");
  }
}

/** Text for a metric value. A null value is never shown as 0. */
export function metricText<T>(
  m: Metric<T>,
  format: (value: T) => string,
): string {
  return m.value === null ? "Not measured" : format(m.value);
}
