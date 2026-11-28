import type { Metric } from "@/contracts/report-snapshot";
import { evidenceLabel, metricText } from "./format";

type Props<T> = {
  metric: Metric<T>;
  format: (value: T) => string;
  className?: string;
};

/** A value with its evidence label. Unavailable values show the reason, never 0. */
export function MetricValue<T>({ metric, format, className }: Props<T>) {
  return (
    <span className={className}>
      <span className="font-semibold">{metricText(metric, format)}</span>{" "}
      <EvidenceTag metric={metric} />
    </span>
  );
}

export function EvidenceTag<T>({ metric }: { metric: Metric<T> }) {
  return (
    <span className="inline-block rounded-sm border border-slate-500 px-1.5 py-0.5 text-xs font-medium text-slate-500">
      {evidenceLabel[metric.evidence]}
      {metric.value === null && metric.unavailableReason
        ? `: ${metric.unavailableReason}`
        : null}
    </span>
  );
}
