import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { formatRatio } from "./format";
import { MetricValue } from "./metric-value";
import { Section } from "./section";

export function AiVisibility({ report }: { report: FreeReportProjection }) {
  const { visibility, engineBreakdown } = report;
  return (
    <Section id="ai-visibility" title="AI assistant answers">
      <dl className="grid gap-3 sm:grid-cols-3">
        <div>
          <dt className="text-sm text-slate-500">Answers that named you</dt>
          <dd>
            <MetricValue
              metric={visibility.mentionFrequency}
              format={formatRatio}
            />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-slate-500">
            Answers where you were the first choice
          </dt>
          <dd>
            <MetricValue
              metric={visibility.firstChoiceFrequency}
              format={formatRatio}
            />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-slate-500">Assistants that named you</dt>
          <dd>
            <MetricValue
              metric={visibility.engineCoverage}
              format={formatRatio}
            />
          </dd>
        </div>
      </dl>
      <h3 className="mt-6 text-base font-semibold">By assistant</h3>
      <ul className="mt-2 grid gap-2">
        {engineBreakdown.map((engine) => (
          <li
            key={engine.engineId}
            className="flex flex-wrap items-baseline justify-between gap-2 border-b border-neutral-200 pb-2"
          >
            <span>{engine.label}</span>
            <MetricValue
              metric={engine.mentions}
              format={(r) => `named in ${formatRatio(r)} answers`}
            />
          </li>
        ))}
      </ul>
    </Section>
  );
}
