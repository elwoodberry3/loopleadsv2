import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { formatNumber } from "./format";
import { MetricValue } from "./metric-value";
import { Section } from "./section";

export function Reviews({ report }: { report: FreeReportProjection }) {
  const { reviews, comparativeSignals, reviewAnalysis } = report;
  return (
    <Section id="reviews" title="Google reviews">
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-slate-500">Rating</dt>
          <dd>
            <MetricValue
              metric={reviews.rating}
              format={(v) => formatNumber(v, "rating")}
            />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-slate-500">Reviews</dt>
          <dd>
            <MetricValue
              metric={reviews.count}
              format={(v) => formatNumber(v, "count")}
            />
          </dd>
        </div>
      </dl>
      <h3 className="mt-6 text-base font-semibold">
        You compared with the leading business
      </h3>
      <ul className="mt-2 grid gap-3">
        {comparativeSignals.map((signal) => (
          <li key={signal.id} className="border-b border-neutral-200 pb-3">
            <p className="text-sm text-slate-500">{signal.label}</p>
            <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              <span>
                You:{" "}
                <MetricValue
                  metric={signal.subject}
                  format={(v) => formatNumber(v, signal.unit)}
                />
              </span>
              <span>
                Leader:{" "}
                <MetricValue
                  metric={signal.leader}
                  format={(v) => formatNumber(v, signal.unit)}
                />
              </span>
            </p>
          </li>
        ))}
      </ul>
      <h3 className="mt-6 text-base font-semibold">What reviewers say</h3>
      <div className="mt-2">
        {reviewAnalysis.value === null ? (
          <MetricValue metric={reviewAnalysis} format={() => ""} />
        ) : (
          <p>{reviewAnalysis.value.summary}</p>
        )}
      </div>
    </Section>
  );
}
