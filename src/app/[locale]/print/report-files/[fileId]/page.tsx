import { categoryName } from "@/use-cases/categories";
import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { DeepReportBody } from "@/components/report/deep";
import { ReportBody } from "@/components/report/report-body";
import type { Locale } from "@/contracts/locale";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { PRINT_TOKEN_HEADER, printableReport } from "@/use-cases/reports/print";

export const instant = false;

/**
 * The report as printed into its PDF (S3). Only the PDF worker can open it: it needs a
 * two-minute token, sent in a header (never in the URL), for this one file while the
 * worker holds it. Anyone else gets "not found". Rendered from the same immutable
 * snapshot as the report page.
 */
async function printable(
  params: PageProps<"/[locale]/print/report-files/[fileId]">["params"],
) {
  const { locale, fileId } = await params;
  if (!isFunnelEnabled()) return null;
  await connection();
  return printableReport(
    (await headers()).get(PRINT_TOKEN_HEADER),
    fileId,
    locale,
  );
}

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/print/report-files/[fileId]">): Promise<Metadata> {
  const print = await printable(params);
  if (!print) return { robots: { index: false } };
  const t = await getTranslations({ locale: print.locale, namespace: "pdf" });
  return {
    title: t(print.report.kind === "deep" ? "metaTitleDeep" : "metaTitle", {
      business: print.report.business.name,
    }),
    robots: { index: false },
  };
}

export default async function PrintReportPage({
  params,
}: PageProps<"/[locale]/print/report-files/[fileId]">) {
  const print = await printable(params);
  if (!print) notFound();
  const locale: Locale = print.locale;
  const [t, tCategory] = await Promise.all([
    getTranslations({ locale, namespace: "pdf" }),
    getTranslations({ locale, namespace: "categories" }),
  ]);
  return (
    <main
      data-print-ready
      className="mx-auto w-full max-w-3xl flex-1 px-2 [&_.shadow-card]:shadow-none [&_li]:break-inside-avoid [&_h1]:tracking-normal [&_h2]:tracking-normal"
    >
      {/* Brand asset: referenced as-is, never recolored. */}
      <Image
        src="/loopleads_brand.svg"
        alt="LoopLeads"
        width={140}
        height={35}
        unoptimized
        priority
        className="mt-2 h-8"
        style={{ width: "auto" }}
      />
      {print.report.kind === "deep" ? (
        <DeepReportBody
          locale={locale}
          report={print.report}
          categoryLabel={
            tCategory.has(print.report.business.categorySlug)
              ? tCategory(print.report.business.categorySlug)
              : (categoryName(print.report.business.categorySlug) ??
                print.report.business.categorySlug)
          }
          printed
        />
      ) : (
        <ReportBody
          locale={locale}
          report={{ state: "ready", report: print.report }}
          checkout={null}
        />
      )}
      <p className="mt-4 text-sm text-slate-500">{t("note")}</p>
    </main>
  );
}
