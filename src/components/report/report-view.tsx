import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { AiVisibility } from "./ai-visibility";
import { Gaps, Limitations, PremiumPreviews } from "./gaps";
import { Leaderboard } from "./leaderboard";
import { RepresentativeAnswer } from "./representative-answer";
import { Reviews } from "./reviews";
import { ScoreSummary } from "./score-summary";

/** Free report. Server component only: final numbers are in the HTML, no client JS. */
export function FreeReportView({ report }: { report: FreeReportProjection }) {
  const { subject, scope, metadata } = report;
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      {report.dataMode === "fixture" ? (
        <p className="mb-4 inline-block rounded-sm bg-ivory-500 px-3 py-1 text-sm font-semibold text-navy-900">
          Example data
        </p>
      ) : null}
      <h1 className="font-display text-3xl font-semibold tracking-tight">
        Local visibility report
      </h1>
      <p className="mt-2 text-lg">
        {subject.businessName} · {subject.category} · {scope.city},{" "}
        {scope.region} {scope.postalCode}
      </p>
      <p className="text-sm text-slate-500">
        Checked on{" "}
        <time dateTime={metadata.scanDate}>
          {formatDate(metadata.scanDate)}
        </time>
      </p>
      <div className="mt-6 grid gap-4">
        <ScoreSummary report={report} />
        <Gaps report={report} />
        <AiVisibility report={report} />
        <RepresentativeAnswer report={report} />
        <Leaderboard report={report} />
        <Reviews report={report} />
        <PremiumPreviews report={report} />
        <Limitations report={report} />
      </div>
    </main>
  );
}

function formatDate(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
