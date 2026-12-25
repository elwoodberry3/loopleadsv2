import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requestCodeAction } from "@/app/actions/auth";
import { AuthCard, FormNotice } from "@/components/auth/auth-card";
import { buttonClass } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { PublicShell } from "@/components/site/site-page";
import {
  parseReturnPath,
  parseSignInError,
  SIGN_IN_FIELDS,
} from "@/contracts/auth";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { isSignInAvailable } from "@/use-cases/accounts/auth";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Sign in or create an account with a one-time email code (ADR-0010). Works without JS. */
export default async function SignInPage({
  params,
  searchParams,
}: PageProps<"/[locale]/sign-in">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const sp = await searchParams;
  const next = parseReturnPath(sp.next);
  const error = parseSignInError(sp.error);
  const t = await getTranslations("auth");
  const available = isSignInAvailable();
  return (
    <PublicShell locale={locale} path="/sign-in" locales={availableLocales()}>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
        <AuthCard eyebrow={t("eyebrow")} title={t("title")} intro={t("intro")}>
          {sp.signedOut === "1" ? (
            <FormNotice tone="info">{t("signedOut")}</FormNotice>
          ) : null}
          {error ? (
            <FormNotice tone="error">{t(`errors.${error}`)}</FormNotice>
          ) : null}
          {available ? (
            <form
              action={requestCodeAction}
              className="flex flex-col gap-5"
              noValidate
            >
              <input type="hidden" name={LOCALE_FIELD} value={locale} />
              <input type="hidden" name={SIGN_IN_FIELDS.next} value={next} />
              <Field
                id="signin-email"
                label={t("emailLabel")}
                hint={t("emailHint")}
              >
                {({ describedBy, invalid }) => (
                  <input
                    id="signin-email"
                    name={SIGN_IN_FIELDS.email}
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    aria-describedby={describedBy}
                    aria-invalid={
                      invalid || error === "email_invalid" || undefined
                    }
                    className={inputClass}
                  />
                )}
              </Field>
              <div className="absolute -left-[9999px]" aria-hidden="true">
                <label htmlFor="signin-hp">{t("honeypotLabel")}</label>
                <input
                  id="signin-hp"
                  name={SIGN_IN_FIELDS.honeypot}
                  tabIndex={-1}
                  autoComplete="off"
                />
              </div>
              <button
                type="submit"
                className={`${buttonClass("primary")} w-full`}
              >
                {t("sendCode")}
              </button>
              <p className="text-sm text-slate-500">{t("noPassword")}</p>
            </form>
          ) : (
            <FormNotice tone="info">{t("errors.unavailable")}</FormNotice>
          )}
        </AuthCard>
      </main>
    </PublicShell>
  );
}
