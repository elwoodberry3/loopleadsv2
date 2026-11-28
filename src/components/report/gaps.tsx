import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { Section } from "./section";

const severityClass = {
  High: "bg-orange-500 text-navy-900",
  Medium: "bg-ivory-500 text-navy-900",
  Low: "bg-neutral-200 text-navy-900",
} as const;

export function Gaps({ report }: { report: FreeReportProjection }) {
  return (
    <Section id="gaps" title="Top gaps">
      <ol className="grid gap-4">
        {report.gaps.map((gap) => (
          <li key={gap.id}>
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{gap.title}</span>
              <span
                className={`rounded-sm px-2 py-0.5 text-xs font-semibold ${severityClass[gap.severity]}`}
              >
                {gap.severity} priority
              </span>
            </p>
            <p className="mt-1 text-slate-500">{gap.detail}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

export function PremiumPreviews({ report }: { report: FreeReportProjection }) {
  return (
    <Section id="premium-previews" title="In the full analysis">
      <ul className="grid gap-3">
        {report.premiumPreviews.map((preview) => (
          <li key={preview.id}>
            <p className="font-semibold">{preview.title}</p>
            <p className="text-slate-500">{preview.description}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function Limitations({ report }: { report: FreeReportProjection }) {
  return (
    <Section id="limitations" title="Limitations">
      <ul className="grid list-disc gap-2 pl-5 text-slate-500">
        {report.limitations.map((limitation) => (
          <li key={limitation}>{limitation}</li>
        ))}
      </ul>
    </Section>
  );
}
