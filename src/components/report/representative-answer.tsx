import type { FreeReportProjection } from "@/contracts/report-snapshot";
import { Section } from "./section";

export function RepresentativeAnswer({
  report,
}: {
  report: FreeReportProjection;
}) {
  const answer = report.representativeAnswer;
  const engine =
    report.engineBreakdown.find((e) => e.engineId === answer.engineId)?.label ??
    answer.engineId;
  return (
    <Section id="answer" title="One answer we checked">
      <p className="text-sm text-slate-500">Question asked to {engine}</p>
      <p className="mt-1 font-semibold">{answer.question}</p>
      <blockquote className="mt-3 border-l-4 border-ivory-500 pl-3 text-slate-500">
        {answer.answerExcerpt}
      </blockquote>
      <p className="mt-3 text-sm">
        {answer.subjectMentioned
          ? "Your business was named in this answer."
          : "Your business was not named in this answer."}
      </p>
    </Section>
  );
}
