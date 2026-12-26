import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { saveListingsAction } from "@/app/actions/account";
import { startCheckoutAction } from "@/app/actions/checkout";
import { AccountNav } from "@/components/account/account-nav";
import { ListingsCard } from "@/components/account/listings-card";
import { StatusBadge } from "@/components/account/status-badge";
import { DeepReportBody, DeepStatus } from "@/components/report/deep";
import { PdfDownload } from "@/components/report/pdf-download";
import { ReportBody } from "@/components/report/report-body";
import { SiteHeader } from "@/components/ui/site-header";
import { reportPath } from "@/contracts/auth";
import { LISTING_SITES } from "@/contracts/deep-report";
import type { Locale } from "@/contracts/locale";
import { SUPPORT_EMAIL } from "@/contracts/support";
import { Link } from "@/i18n/navigation";
import { getLibraryItem, getListings } from "@/use-cases/accounts/library";
import { noteReportViewed } from "@/use-cases/reports/view";
import { requireAccount } from "@/use-cases/accounts/require-account";
import { getPurchaseState } from "@/use-cases/checkout/checkout";
import { parseCheckoutReturn } from "@/use-cases/checkout/urls";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { categoryName } from "@/use-cases/categories";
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
  const account = await requireAccount(locale, path);
  const view = await getAccountReport(account, reportId);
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
  const [purchase, item, listings, format, tPage] = await Promise.all([
    getPurchaseState(account, reportId),
    getLibraryItem(account, reportId),
    getListings(account, reportId),
    getFormatter({ locale }),
    getTranslations({ locale, namespace: "reportPage" }),
  ]);
  const query = await searchParams;
  if (deep.state === "ready") await noteReportViewed(account, reportId, "full");
  else if (view.report.state === "ready")
    await noteReportViewed(account, reportId, "free");
  const returned = parseCheckoutReturn(query.checkout);
  // Stop reloading after a couple of minutes: Stripe's confirmation can lag (S6).
  const slow =
    returned === "success" &&
    purchase.purchase === "pending" &&
    item?.confirmingTooLong === true;
  const listingsNotice =
    query.listings === "saved" ||
    query.listings === "invalid" ||
    query.listings === "error"
      ? query.listings
      : null;
  const invalidSites =
    typeof query.sites === "string"
      ? LISTING_SITES.filter((s) =>
          query.sites!.toString().split(",").includes(s),
        )
      : [];
  const support = (key: "supportFailed" | "supportRefunded") =>
    tPage.rich(key, {
      email: SUPPORT_EMAIL,
      link: (chunks) => (
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="font-semibold text-navy-900 underline underline-offset-4"
        >
          {chunks}
        </a>
      ),
    });
  return (
    <>
      <SiteHeader path={path} locales={availableLocales()} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 sm:px-6">
        <AccountNav locale={locale} current={null} />
        {item ? (
          <section
            aria-label={tPage("summaryLabel")}
            className="mb-6 rounded-2xl border border-neutral-200 bg-neutral-0 p-5"
          >
            <p className="font-semibold text-navy-900">{item.businessName}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-500">
                {tPage("freeLabel")}
              </span>
              <StatusBadge locale={locale} status={item.free} />
              {item.full ? (
                <>
                  <span className="ml-2 text-sm text-slate-500">
                    {tPage("fullLabel")}
                  </span>
                  <StatusBadge locale={locale} status={item.full} />
                </>
              ) : null}
            </div>
            {item.payment?.paidAt ? (
              <p className="mt-2 text-sm text-slate-500">
                {tPage("paidLine", {
                  date: format.dateTime(item.payment.paidAt, {
                    dateStyle: "medium",
                  }),
                  amount:
                    item.payment.amountCents !== null && item.payment.currency
                      ? format.number(item.payment.amountCents / 100, {
                          style: "currency",
                          currency: item.payment.currency.toUpperCase(),
                        })
                      : "",
                })}
              </p>
            ) : null}
            {item.full === "failed" ? (
              <p className="mt-2 text-sm text-slate-500">
                {support("supportFailed")}
              </p>
            ) : item.full === "refunded" ? (
              <p className="mt-2 text-sm text-slate-500">
                {support("supportRefunded")}
              </p>
            ) : null}
            <Link
              href="/account/reports"
              className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-navy-900 underline underline-offset-4"
            >
              {tPage("back")}
            </Link>
          </section>
        ) : null}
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
                  : (categoryName(deep.report.business.categorySlug) ??
                    deep.report.business.categorySlug)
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
            returned: slow ? "slow" : returned,
            action: startCheckoutAction,
            reportRequestId: reportId,
          }}
        />
        {listings && item ? (
          <ListingsCard
            locale={locale}
            reportRequestId={reportId}
            businessName={item.businessName}
            entries={listings}
            action={saveListingsAction}
            notice={listingsNotice}
            invalid={invalidSites}
          />
        ) : null}
      </main>
    </>
  );
}
