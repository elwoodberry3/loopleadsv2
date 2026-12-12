import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after, connection } from "next/server";
import { startCheckoutAction } from "@/app/actions/checkout";
import { DeepReportBody, DeepStatus } from "@/components/report/deep";
import { PdfDownload } from "@/components/report/pdf-download";
import { ReportBody } from "@/components/report/report-body";
import { SiteHeader } from "@/components/ui/site-header";
import { reportPath } from "@/contracts/auth";
import { COOKIES } from "@/contracts/cookies";
import type { Locale } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import { currentAccount } from "@/use-cases/accounts/auth";
import { getPurchaseState } from "@/use-cases/checkout/checkout";
import { parseCheckoutReturn } from "@/use-cases/checkout/urls";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";
import { requestPdfJobs } from "@/use-cases/reports/pdf-request";
import { getAccountReport } from "@/use-cases/reports/view";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { requestDeepJobs } from "@/use-cases/scan/deep-request";
import { providersFor } from "@/use-cases/scan/providers";

export const instant = false;

// A stalled free scan restarts inside after() on this route (a stalled PDF only sends a
// short request to the PDF job route).
export const maxDuration = 120;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reportPage");
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * One report in the signed-in account (ADR-0010): the free report, and the paid deep report
 * once its snapshot exists (S4). Ownership is checked on the server:
 * another account's report, or an unknown id, is "not found".
 */
export default async function ReportPage({
  params,
  searchParams,
}: PageProps<"/[locale]/account/reports/[reportId]">) {
  const { locale: rawLocale, reportId } = await params;
  const locale = rawLocale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const path = reportPath(reportId);
  const jar = await cookies();
  const state = await currentAccount({
    access: jar.get(COOKIES.authAccess)?.value,
    refresh: jar.get(COOKIES.authRefresh)?.value,
  });
  if (state.state !== "signed_in")
    redirect(
      state.state === "refresh"
        ? `/api/auth/refresh?next=${encodeURIComponent(path)}&locale=${locale}`
        : `${getPathname({ href: "/sign-in", locale })}?next=${encodeURIComponent(path)}`,
    );
  const view = await getAccountReport(state.account, reportId);
  if (!view || view.report.state === "none") notFound();
  const kick = view.kickScanRunId;
  if (kick)
    after(() =>
      processScanRuns(providersFor, { ids: [kick] }).then(() => undefined),
    );
  const kickPdf = view.pdf.kickFileId;
  if (kickPdf) after(() => requestPdfJobs([kickPdf]));
  const kickDeep = view.deep.kickScanRunId;
  if (kickDeep) after(() => requestDeepJobs([kickDeep]));
  const kickDeepPdf = view.deep.pdf.kickFileId;
  if (kickDeepPdf) after(() => requestPdfJobs([kickDeepPdf]));
  const deep = view.deep.state;
  const tCategory = await getTranslations({ locale, namespace: "categories" });
  const tDeep = await getTranslations({ locale, namespace: "deep" });
  const purchase = await getPurchaseState(state.account, reportId);
  return (
    <>
      <SiteHeader path={path} locales={availableLocales()} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 sm:px-6">
        {deep.state === "ready" ? (
          <>
            <PdfDownload
              locale={locale}
              reportRequestId={reportId}
              state={view.deep.pdf.state}
              kind="deep"
            />
            <DeepReportBody
              locale={locale}
              report={deep.report}
              categoryLabel={
                tCategory.has(deep.report.business.categorySlug)
                  ? tCategory(deep.report.business.categorySlug)
                  : deep.report.business.categorySlug
              }
            />
            <h2 className="mt-12 font-display text-xl font-extrabold text-navy-900">
              {tDeep("freeBelow")}
            </h2>
          </>
        ) : deep.state !== "none" ? (
          <DeepStatus locale={locale} state={deep} />
        ) : null}
        <PdfDownload
          locale={locale}
          reportRequestId={reportId}
          state={view.pdf.state}
        />
        <ReportBody
          locale={locale}
          report={view.report}
          checkout={{
            ...purchase,
            returned: parseCheckoutReturn((await searchParams).checkout),
            action: startCheckoutAction,
            reportRequestId: reportId,
          }}
        />
      </main>
    </>
  );
}
