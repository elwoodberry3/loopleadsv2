import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { signOutAction } from "@/app/actions/auth";
import { AuthCard } from "@/components/auth/auth-card";
import { buttonClass } from "@/components/ui/button";
import { SiteHeader } from "@/components/ui/site-header";
import { COOKIES } from "@/contracts/cookies";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { getPathname, Link } from "@/i18n/navigation";
import { reportPath } from "@/contracts/auth";
import { listAccountReports } from "@/use-cases/reports/view";
import { currentAccount } from "@/use-cases/accounts/auth";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Signed-in home: who is signed in, their free reports, sign out. The library is S6. */
export default async function AccountPage({
  params,
}: PageProps<"/[locale]/account">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const jar = await cookies();
  const state = await currentAccount({
    access: jar.get(COOKIES.authAccess)?.value,
    refresh: jar.get(COOKIES.authRefresh)?.value,
  });
  if (state.state !== "signed_in")
    redirect(
      state.state === "refresh"
        ? `/api/auth/refresh?next=/account&locale=${locale}`
        : `${getPathname({ href: "/sign-in", locale })}?next=/account`,
    );
  const [t, format, reports] = await Promise.all([
    getTranslations("account"),
    getFormatter(),
    listAccountReports(state.account.organizationId),
  ]);
  return (
    <>
      <SiteHeader path="/account" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
        <AuthCard eyebrow={t("eyebrow")} title={t("title")}>
          <dl className="rounded-xl bg-neutral-100 p-4">
            <dt className="text-sm text-slate-500">{t("signedInAs")}</dt>
            <dd className="mt-1 font-semibold break-all text-navy-900">
              {state.account.email}
            </dd>
          </dl>
          <h2 className="mt-6 font-display text-lg font-bold text-navy-900">
            {t("reportsTitle")}
          </h2>
          {reports.length ? (
            <ul className="mt-3 flex flex-col gap-3">
              {reports.map((r) => {
                const status =
                  r.status === "ready" && !r.pdfStored ? "preparing" : r.status;
                return (
                  <li
                    key={r.id}
                    className="rounded-xl border border-neutral-200 p-4 hover:border-slate-500"
                  >
                    <Link href={reportPath(r.id)} className="block rounded-md">
                      <span className="block font-semibold text-navy-900">
                        {r.businessName}
                      </span>
                      <span className="mt-1 block text-sm text-slate-500">
                        {t("reportMeta", {
                          city: r.city,
                          region: r.region,
                          date: format.dateTime(r.createdAt, {
                            dateStyle: "medium",
                          }),
                          status: t(`reportStatus.${status}`),
                        })}
                      </span>
                    </Link>
                    {r.status === "ready" && r.pdfStored ? (
                      <a
                        href={`/api/reports/${r.id}/pdf?locale=${locale}`}
                        className="mt-2 inline-block text-sm font-semibold text-navy-900 underline underline-offset-4"
                        aria-label={`${t("download")}: ${r.businessName}`}
                      >
                        {t("download")}
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2 text-slate-500">{t("noReports")}</p>
          )}
          <form action={signOutAction} className="mt-6">
            <input type="hidden" name={LOCALE_FIELD} value={locale} />
            <button type="submit" className={buttonClass("secondary")}>
              {t("signOut")}
            </button>
          </form>
        </AuthCard>
      </main>
    </>
  );
}
