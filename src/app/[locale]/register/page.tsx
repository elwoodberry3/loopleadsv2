import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { startReportAction } from "@/app/actions/account";
import { registerAction } from "@/app/actions/submit-lead";
import { LeadForm } from "@/components/landing/lead-form";
import {
  Bullets,
  listItems,
  PageIntro,
  SitePage,
} from "@/components/site/site-page";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import { COOKIES } from "@/contracts/cookies";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { getPathname } from "@/i18n/navigation";
import { currentAccount } from "@/use-cases/accounts/auth";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/register">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.register");
  return {
    title: t("metaTitle"),
    description: t("intro"),
    robots: { index: false },
    alternates: localeAlternates("/register", locale, availableLocales()),
  };
}

/**
 * Website sign-up (S7, DEC-003: account before report). Email and consent, then the
 * 6-digit code, then the calculator. Someone already signed in goes straight to a new report.
 */
export default async function RegisterPage({
  params,
  searchParams,
}: PageProps<"/[locale]/register">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const jar = await cookies();
  const state = await currentAccount({
    access: jar.get(COOKIES.authAccess)?.value,
    refresh: jar.get(COOKIES.authRefresh)?.value,
  });
  const [t, tForm, tConsent, tCategory, tProduct] = await Promise.all([
    getTranslations({ locale, namespace: "site.register" }),
    getTranslations({ locale, namespace: "leadForm" }),
    getTranslations({ locale, namespace: "consent" }),
    getTranslations({ locale, namespace: "categories" }),
    getTranslations({ locale, namespace: "product" }),
  ]);
  const product = tProduct("freeName");
  // ?form=1: a signed-in account without a lead record needs the form once (S7).
  const showForm =
    state.state !== "signed_in" || (await searchParams).form === "1";
  return (
    <SitePage locale={locale} path="/register" locales={availableLocales()}>
      <div className="grid items-start gap-10 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <PageIntro
            plain
            eyebrow={product}
            title={t("title")}
            intro={t("intro")}
          />
          <Bullets items={listItems(t.raw("steps"))} />
        </div>
        <Card className="p-5 sm:p-7 lg:col-span-6">
          {!showForm ? (
            <div>
              <h2 className="font-display text-xl font-extrabold text-navy-900">
                {t("signedInTitle")}
              </h2>
              <p className="mt-1 text-slate-500">{t("signedInBody")}</p>
              <form action={startReportAction} className="mt-4">
                <input type="hidden" name={LOCALE_FIELD} value={locale} />
                <Button type="submit">{t("signedInCta")}</Button>
              </form>
            </div>
          ) : (
            <LeadForm
              action={registerAction}
              categories={INTERIM_CATEGORIES.map((c) => ({
                slug: c.slug,
                label: tCategory(c.slug),
              }))}
              locale={locale}
              privacyHref={getPathname({ href: "/privacy", locale })}
              copy={{
                title: t("formTitle"),
                submitLabel: t("submitLabel"),
                sending: tForm("sending"),
                transactional: tConsent("transactional"),
                marketing: tConsent("marketing"),
                emailLabel: tForm("emailLabel"),
                emailPlaceholder: tForm("emailPlaceholder"),
                categoryLabel: tForm("categoryLabel"),
                categoryHint: tForm("categoryHint"),
                optional: tForm("optional"),
                honeypotLabel: tForm("honeypotLabel"),
                privacyLink: tForm("privacyLink"),
                picker: {
                  choose: tForm("categoryChoose"),
                  searchPlaceholder: tForm("categorySearchPlaceholder"),
                  listLabel: tForm("categoryListLabel"),
                  noMatch: tForm("categoryNoMatch"),
                },
              }}
            />
          )}
          <p className="mt-4 text-sm text-slate-500">
            {t("haveAccount")}{" "}
            <a
              href={`${getPathname({ href: "/sign-in", locale })}?next=%2Faccount`}
              className="font-semibold text-navy-900 underline underline-offset-4"
            >
              {t("signIn")}
            </a>
          </p>
        </Card>
      </div>
    </SitePage>
  );
}
