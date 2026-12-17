import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AccountNav } from "@/components/account/account-nav";
import { StatusBadge } from "@/components/account/status-badge";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import { reportPath } from "@/contracts/auth";
import type { LibraryStatus } from "@/contracts/library";
import type { Locale } from "@/contracts/locale";
import { Link } from "@/i18n/navigation";
import { getLibrary, type LibraryItem } from "@/use-cases/accounts/library";
import { requireAccount } from "@/use-cases/accounts/require-account";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account.library");
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * My Reports (S6, CR §9): every report of the account, free and full as separate rows, with
 * its status in words, View and PDF. While something is being built the page reloads itself
 * (a meta refresh, so it works without JavaScript).
 */
export default async function LibraryPage({
  params,
}: PageProps<"/[locale]/account/reports">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const account = await requireAccount(locale, "/account/reports");
  const [t, format, { items, moving }] = await Promise.all([
    getTranslations({ locale, namespace: "account" }),
    getFormatter({ locale }),
    getLibrary(account),
  ]);

  const rows = items.flatMap((i) => [
    { item: i, kind: "free" as const, status: i.free },
    ...(i.full ? [{ item: i, kind: "full" as const, status: i.full }] : []),
  ]);

  return (
    <>
      <SiteHeader path="/account/reports" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 sm:px-6">
        {moving ? <meta httpEquiv="refresh" content="10" /> : null}
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy-900">
          {t("library.title")}
        </h1>
        <p className="mt-1 text-slate-500">{t("library.intro")}</p>
        <AccountNav locale={locale} current="reports" />
        {moving ? (
          <p className="mb-4 text-sm text-slate-500" role="status">
            {t("library.updating")}{" "}
            <Link
              href="/account/reports"
              className="font-semibold text-navy-900 underline underline-offset-4"
            >
              {t("library.refresh")}
            </Link>
          </p>
        ) : null}
        {rows.length ? (
          <ul className="flex flex-col gap-3">
            {rows.map(({ item, kind, status }) => (
              <li key={`${item.id}-${kind}`}>
                <Card className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-orange-700">
                        {t(`library.${kind}`)}
                      </p>
                      <p className="font-semibold text-navy-900">
                        {item.businessName}
                      </p>
                      <p className="text-sm text-slate-500">
                        {t("library.meta", {
                          city: item.city,
                          region: item.region,
                          date: format.dateTime(item.createdAt, {
                            dateStyle: "medium",
                          }),
                        })}
                      </p>
                    </div>
                    <StatusBadge locale={locale} status={status} />
                  </div>
                  <RowActions
                    locale={locale}
                    item={item}
                    kind={kind}
                    status={status}
                    labels={{
                      view: t("library.view"),
                      pdf: t("library.pdf"),
                      pay: t("library.pay"),
                    }}
                  />
                </Card>
              </li>
            ))}
          </ul>
        ) : (
          <Card className="p-6">
            <p className="text-slate-500">{t("library.empty")}</p>
            <Link
              href="/account"
              className="mt-3 inline-block font-semibold text-navy-900 underline underline-offset-4"
            >
              {t("overview.newReport")}
            </Link>
          </Card>
        )}
      </main>
    </>
  );
}

function RowActions({
  locale,
  item,
  kind,
  status,
  labels,
}: {
  locale: Locale;
  item: LibraryItem;
  kind: "free" | "full";
  status: LibraryStatus;
  labels: { view: string; pdf: string; pay: string };
}) {
  const link =
    "inline-flex min-h-11 items-center font-semibold text-navy-900 underline underline-offset-4";
  return (
    <div className="mt-3 flex flex-wrap gap-x-5">
      <Link
        href={
          status === "awaiting_payment"
            ? `${reportPath(item.id)}#full-report`
            : reportPath(item.id)
        }
        className={link}
        aria-label={`${status === "awaiting_payment" ? labels.pay : labels.view}: ${item.businessName}`}
      >
        {status === "awaiting_payment" ? labels.pay : labels.view}
      </Link>
      {status === "ready" ? (
        <a
          href={`/api/reports/${item.id}/pdf?locale=${locale}${kind === "full" ? "&kind=deep" : ""}`}
          className={link}
          aria-label={`${labels.pdf}: ${item.businessName}`}
        >
          {labels.pdf}
        </a>
      ) : null}
    </div>
  );
}
