import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { MetricValue } from "./metric-value";
import { Section } from "./section";

const asScore = (v: number) => `${v} / 100`;
const asRank = (v: number) => `#${v}`;
const asInt = (v: number) => String(v);

/** Static gauge: the number is in the text; the ring is decoration only. */
function Gauge({ value }: { value: number | null }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const filled = value === null ? 0 : (value / 100) * circumference;
  return (
    <svg
      viewBox="0 0 100 100"
      className="h-28 w-28 shrink-0"
      aria-hidden="true"
    >
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        strokeWidth="10"
        className="stroke-neutral-200"
      />
      <circle
        cx="50"
        cy="50"
        r={radius}
        fill="none"
        strokeWidth="10"
        strokeDasharray={`${filled} ${circumference}`}
        transform="rotate(-90 50 50)"
        className="stroke-orange-500"
      />
    </svg>
  );
}

export function ScoreSummary({ report }: { report: FreeReportProjection }) {
  const { score } = report;
  return (
    <Section id="score" title="Visibility score">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Gauge value={score.value.value} />
        <dl className="grid gap-2 text-base">
          <div>
            <dt className="text-sm text-slate-500">Your score</dt>
            <dd>
              <MetricValue
                metric={score.value}
                format={asScore}
                className="text-2xl"
              />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Leading business</dt>
            <dd>
              <MetricValue
                metric={score.benchmark.leaderScore}
                format={asScore}
              />
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-500">Your rank</dt>
            <dd>
              <MetricValue metric={score.benchmark.rank} format={asRank} /> of{" "}
              <MetricValue
                metric={score.benchmark.rankedCount}
                format={asInt}
              />{" "}
              businesses checked
            </dd>
          </div>
        </dl>
      </div>
      <p className="mt-4 text-sm text-slate-500">
        Methodology version {report.methodology.version}.
      </p>
    </Section>
  );
}
