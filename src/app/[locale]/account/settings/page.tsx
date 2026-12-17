import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { chooseLanguageAction } from "@/app/actions/account";
import { signOutAction } from "@/app/actions/auth";
import { AccountNav } from "@/components/account/account-nav";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import { LOCALE_NAMES } from "@/content/locales";
import { LOCALE_FIELD, LOCALES, type Locale } from "@/contracts/locale";
import { SUPPORT_EMAIL } from "@/contracts/support";
import { requireAccount } from "@/use-cases/accounts/require-account";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account.settings");
  return { title: t("metaTitle"), robots: { index: false } };
}

/**
 * Settings (S6): the sign-in email (shown, changed through support), the email language,
 * signing out here or on every device, and how to close the account. Real deletion waits for
 * the retention policy (S8).
 */
export default async function SettingsPage({
  params,
  searchParams,
}: PageProps<"/[locale]/account/settings">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const account = await requireAccount(locale, "/account/settings");
  const t = await getTranslations({ locale, namespace: "account.settings" });
  const saved = (await searchParams).saved;
  const h2 = "font-display text-xl font-extrabold text-navy-900";

  return (
    <>
      <SiteHeader path="/account/settings" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 sm:px-6">
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy-900">
          {t("title")}
        </h1>
        <AccountNav locale={locale} current="settings" />

        <Card className="p-6">
          <h2 className={h2}>{t("emailLabel")}</h2>
          <p className="mt-2 font-semibold break-all text-navy-900">
            {account.email}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            {t("emailHint", { email: SUPPORT_EMAIL })}
          </p>
        </Card>

        <Card className="mt-6 p-6">
          <form action={chooseLanguageAction}>
            <input type="hidden" name={LOCALE_FIELD} value={locale} />
            <fieldset>
              <legend className={h2}>{t("languageLabel")}</legend>
              <p className="mt-1 text-slate-500">{t("languageHint")}</p>
              {saved === "1" || saved === "0" ? (
                <p
                  role={saved === "1" ? "status" : "alert"}
                  className={`mt-3 rounded-xl p-3 text-sm ${
                    saved === "1"
                      ? "bg-good/10 text-good-700"
                      : "bg-bad/10 text-bad-700"
                  }`}
                >
                  {saved === "1" ? t("saved") : t("notSaved")}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                {LOCALES.map((l) => (
                  <label
                    key={l}
                    className="inline-flex min-h-11 items-center gap-2 text-navy-900"
                  >
                    <input
                      type="radio"
                      name="emailLocale"
                      value={l}
                      defaultChecked={account.locale === l}
                      className="size-5 accent-navy-900"
                    />
                    <span lang={l}>{LOCALE_NAMES[l]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" variant="secondary" className="mt-4">
              {t("save")}
            </Button>
          </form>
        </Card>

        <Card className="mt-6 p-6">
          <h2 className={h2}>{t("signOutTitle")}</h2>
          <div className="mt-4 flex flex-wrap gap-3">
            <form action={signOutAction}>
              <input type="hidden" name={LOCALE_FIELD} value={locale} />
              <Button type="submit" variant="secondary">
                {t("signOutHere")}
              </Button>
            </form>
            <form action={signOutAction}>
              <input type="hidden" name={LOCALE_FIELD} value={locale} />
              <input type="hidden" name="scope" value="global" />
              <Button
                type="submit"
                variant="secondary"
                aria-describedby="sign-out-all-hint"
              >
                {t("signOutAll")}
              </Button>
            </form>
          </div>
          <p id="sign-out-all-hint" className="mt-2 text-sm text-slate-500">
            {t("signOutAllHint")}
          </p>
        </Card>

        <Card className="mt-6 p-6">
          <h2 className={h2}>{t("closeTitle")}</h2>
          <p className="mt-1 text-slate-500">
            {t.rich("closeBody", {
              email: SUPPORT_EMAIL,
              link: (chunks) => (
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-semibold text-navy-900 underline underline-offset-4"
                >
                  {chunks}
                </a>
              ),
            })}
          </p>
        </Card>
      </main>
    </>
  );
}
