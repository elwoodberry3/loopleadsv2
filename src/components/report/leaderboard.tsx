import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { metricText } from "./format";
import { Section } from "./section";

export function Leaderboard({ report }: { report: FreeReportProjection }) {
  const total = report.score.benchmark.rankedCount;
  return (
    <Section id="leaderboard" title="Local leaderboard">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="mb-2 text-left text-sm text-slate-500">
          Businesses are anonymized. Showing ranks down to yours
          {total.value === null ? "." : ` out of ${total.value} checked.`}
        </caption>
        <thead>
          <tr className="border-b border-neutral-200 text-sm text-slate-500">
            <th scope="col" className="w-14 py-2">
              Rank
            </th>
            <th scope="col" className="py-2">
              Business
            </th>
            <th scope="col" className="w-24 py-2 text-right">
              Score
            </th>
          </tr>
        </thead>
        <tbody>
          {report.leaderboard.map((entry) => (
            <tr
              key={entry.rank}
              className={
                entry.isSubject
                  ? "border-b border-neutral-200 bg-ivory-500 font-semibold"
                  : "border-b border-neutral-200"
              }
            >
              <td className="py-2 pl-1">#{entry.rank}</td>
              <td className="py-2">
                <span className="block">{entry.label}</span>
                <span
                  aria-hidden="true"
                  className="mt-1 block h-1.5 rounded-full bg-navy-700"
                  style={{ width: `${entry.score.value ?? 0}%` }}
                />
              </td>
              <td className="py-2 pr-1 text-right">
                {metricText(entry.score, (v) => String(v))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}
