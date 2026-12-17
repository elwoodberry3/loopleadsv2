import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { startReportAction } from "@/app/actions/account";
import { AccountNav } from "@/components/account/account-nav";
import { StatusBadge } from "@/components/account/status-badge";
import { DEEP_REPORT_PRICE_CENTS } from "@/components/report/report-body";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import { reportPath } from "@/contracts/auth";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { Link } from "@/i18n/navigation";
import { getLibrary } from "@/use-cases/accounts/library";
import { requireAccount } from "@/use-cases/accounts/require-account";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account");
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * Signed-in home (S6): what's ready, what's being built, the latest report, a way to start
 * another, and the full-report offer on the newest free report that doesn't have one.
 */
export default async function AccountPage({
  params,
}: PageProps<"/[locale]/account">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const account = await requireAccount(locale, "/account");
  const [t, format, library] = await Promise.all([
    getTranslations({ locale, namespace: "account" }),
    getFormatter({ locale }),
    getLibrary(account),
  ]);
  const { items } = library;
  const ready = items.reduce(
    (n, i) => n + (i.free === "ready" ? 1 : 0) + (i.full === "ready" ? 1 : 0),
    0,
  );
  const moving = items.reduce(
    (n, i) =>
      n +
      [i.free, i.full].filter(
        (s) => s === "queued" || s === "generating" || s === "preparing",
      ).length,
    0,
  );
  const latest = items[0];
  const offer = items.find((i) => i.free === "ready" && i.full === null);
  const price = format.number(DEEP_REPORT_PRICE_CENTS / 100, {
    style: "currency",
    currency: "USD",
  });

  return (
    <>
      <SiteHeader path="/account" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 sm:px-6">
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy-900">
          {t("overview.title")}
        </h1>
        <p className="mt-1 break-all text-slate-500">
          {t("overview.signedInAs", { email: account.email })}
        </p>
        <AccountNav locale={locale} current="overview" />

        <dl className="grid grid-cols-2 gap-4">
          <Card className="p-5">
            <dt className="text-sm text-slate-500">
              {t("overview.readyLabel")}
            </dt>
            <dd className="mt-1 font-display text-3xl font-extrabold text-navy-900">
              {format.number(ready)}
            </dd>
          </Card>
          <Card className="p-5">
            <dt className="text-sm text-slate-500">
              {t("overview.movingLabel")}
            </dt>
            <dd className="mt-1 font-display text-3xl font-extrabold text-navy-900">
              {format.number(moving)}
            </dd>
          </Card>
        </dl>

        <Card className="mt-6 p-6">
          <h2 className="font-display text-xl font-extrabold text-navy-900">
            {t("overview.latest")}
          </h2>
          {latest ? (
            <div className="mt-3">
              <p className="font-semibold text-navy-900">
                {latest.businessName}
              </p>
              <p className="text-sm text-slate-500">
                {t("library.meta", {
                  city: latest.city,
                  region: latest.region,
                  date: format.dateTime(latest.createdAt, {
                    dateStyle: "medium",
                  }),
                })}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-sm text-slate-500">
                  {t("library.free")}
                </span>
                <StatusBadge locale={locale} status={latest.free} />
                {latest.full ? (
                  <>
                    <span className="ml-2 text-sm text-slate-500">
                      {t("library.full")}
                    </span>
                    <StatusBadge locale={locale} status={latest.full} />
                  </>
                ) : null}
              </div>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href={reportPath(latest.id)}
                  className={buttonClass("secondary")}
                >
                  {t("library.view")}
                </Link>
                <Link
                  href="/account/reports"
                  className="inline-flex min-h-12 items-center font-semibold text-navy-900 underline underline-offset-4"
                >
                  {t("overview.allReports")}
                </Link>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-slate-500">{t("overview.none")}</p>
          )}
        </Card>

        <Card className="mt-6 p-6">
          <h2 className="font-display text-xl font-extrabold text-navy-900">
            {t("overview.newReport")}
          </h2>
          <p className="mt-1 text-slate-500">{t("overview.newReportHint")}</p>
          <form action={startReportAction} className="mt-4">
            <input type="hidden" name={LOCALE_FIELD} value={locale} />
            <Button type="submit">{t("overview.newReport")}</Button>
          </form>
        </Card>

        {offer ? (
          <Card className="mt-6 border-orange-500 p-6">
            <h2 className="font-display text-xl font-extrabold text-navy-900">
              {t("overview.upgradeTitle", { business: offer.businessName })}
            </h2>
            <p className="mt-1 text-slate-500">
              {t("overview.upgradeBody", { price })}
            </p>
            <Link
              href={`${reportPath(offer.id)}#full-report`}
              className={`${buttonClass("primary")} mt-4`}
            >
              {t("overview.upgradeCta")}
            </Link>
          </Card>
        ) : null}
      </main>
    </>
  );
}
