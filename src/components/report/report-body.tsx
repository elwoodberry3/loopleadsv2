import { categoryName } from "@/contracts/category-catalog";
import { getFormatter, getTranslations } from "next-intl/server";
import type { BaselineReport, StepState } from "@/contracts/baseline-report";
import type { Locale } from "@/contracts/locale";
import {
  BaselineFailed,
  BaselineProgress,
  BaselineResults,
  type CheckoutView,
} from "@/components/report/baseline";

/** Paid deep report price (ADR-0009). Display only; Stripe holds the charged price. */
export const DEEP_REPORT_PRICE_CENTS = 7999;

export type ReportBodyState =
  | { state: "queued" | "running"; steps: StepState[] }
  | { state: "failed" }
  | { state: "ready"; report: BaselineReport };

/** Progress, results or failure for one free report. Server-rendered, works without JS. */
export async function ReportBody({
  locale,
  report,
  checkout,
}: {
  locale: Locale;
  report: ReportBodyState;
  /** Null when printing the PDF. */
  checkout: CheckoutView | null;
}) {
  if (report.state === "failed") return <BaselineFailed locale={locale} />;
  if (report.state !== "ready")
    return <BaselineProgress locale={locale} steps={report.steps} />;
  const [tCategory, format] = await Promise.all([
    getTranslations({ locale, namespace: "categories" }),
    getFormatter({ locale }),
  ]);
  const slug = report.report.business.categorySlug;
  return (
    <BaselineResults
      locale={locale}
      report={report.report}
      categoryLabel={
        tCategory.has(slug) ? tCategory(slug) : (categoryName(slug) ?? slug)
      }
      price={format.number(DEEP_REPORT_PRICE_CENTS / 100, {
        style: "currency",
        currency: "USD",
      })}
      checkout={checkout}
    />
  );
}
