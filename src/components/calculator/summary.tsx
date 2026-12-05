import type { CalculatorStep } from "@/contracts/calculator";
import { Link } from "@/i18n/navigation";

export type SummaryRow = { label: string; value: string | null };
export type SummarySection = {
  step: Exclude<CalculatorStep, "review">;
  title: string;
  rows: SummaryRow[];
};

/** Review list of everything entered, with an edit link per step (plain links, no JS). */
export function ReviewSummary({
  sections,
  copy,
}: {
  sections: readonly SummarySection[];
  copy: { edit: string; notGiven: string };
}) {
  return (
    <div className="flex flex-col gap-4">
      {sections.map((section) => (
        <section
          key={section.step}
          aria-labelledby={`review-${section.step}`}
          className="rounded-2xl border border-neutral-200 p-4 sm:p-5"
        >
          <div className="flex items-center justify-between gap-4">
            <h2
              id={`review-${section.step}`}
              className="font-display text-lg font-bold text-navy-900"
            >
              {section.title}
            </h2>
            <Link
              href={{ pathname: "/check", query: { step: section.step } }}
              className="text-sm font-semibold text-navy-900 underline underline-offset-2"
            >
              {copy.edit}
              <span className="sr-only">: {section.title}</span>
            </Link>
          </div>
          <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,12rem)_1fr]">
            {section.rows.map((row) => (
              <div key={row.label} className="contents">
                <dt className="text-sm text-slate-500">{row.label}</dt>
                <dd className="break-words text-navy-900">
                  {row.value ?? (
                    <span className="text-slate-500">{copy.notGiven}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}

/** "Here's what we have so far" card beside the form. */
export function KnownCard({
  title,
  rows,
}: {
  title: string;
  rows: readonly SummaryRow[];
}) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-neutral-100 p-4">
      <h2 className="text-sm font-semibold text-navy-900">{title}</h2>
      <dl className="mt-2 flex flex-col gap-2 text-sm">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-slate-500">{row.label}</dt>
            <dd className="break-words font-medium text-navy-900">
              {row.value ?? "—"}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
