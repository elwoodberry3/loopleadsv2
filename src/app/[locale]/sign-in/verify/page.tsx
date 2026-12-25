import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { requestCodeAction, verifyCodeAction } from "@/app/actions/auth";
import { AuthCard, FormNotice } from "@/components/auth/auth-card";
import { buttonClass } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { PublicShell } from "@/components/site/site-page";
import {
  maskEmail,
  parseReturnPath,
  parseSignInError,
  SIGN_IN_FIELDS,
} from "@/contracts/auth";
import { COOKIES } from "@/contracts/cookies";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { getPathname, Link } from "@/i18n/navigation";
import { readPendingSignIn } from "@/use-cases/accounts/auth";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("verifyMetaTitle"), robots: { index: false } };
}

export default async function VerifyPage({
  params,
  searchParams,
}: PageProps<"/[locale]/sign-in/verify">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const sp = await searchParams;
  const next = parseReturnPath(sp.next);
  const pending = readPendingSignIn(
    (await cookies()).get(COOKIES.signIn)?.value,
  );
  if (!pending)
    redirect(
      `${getPathname({ href: "/sign-in", locale })}?next=${next}&error=expired_request`,
    );
  const error = parseSignInError(sp.error);
  const t = await getTranslations("auth");
  return (
    <PublicShell locale={locale} path="/sign-in" locales={availableLocales()}>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
        <AuthCard
          eyebrow={t("eyebrow")}
          title={t("verifyTitle")}
          intro={t("verifyIntro", { email: maskEmail(pending.email) })}
        >
          {sp.resent === "1" ? (
            <FormNotice tone="info">{t("resent")}</FormNotice>
          ) : null}
          {error ? (
            <FormNotice tone="error">{t(`errors.${error}`)}</FormNotice>
          ) : null}
          <form
            action={verifyCodeAction}
            className="flex flex-col gap-5"
            noValidate
          >
            <input type="hidden" name={LOCALE_FIELD} value={locale} />
            <input type="hidden" name={SIGN_IN_FIELDS.next} value={next} />
            <Field id="signin-code" label={t("codeLabel")} hint={t("codeHint")}>
              {({ describedBy, invalid }) => (
                <input
                  id="signin-code"
                  name={SIGN_IN_FIELDS.code}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  aria-describedby={describedBy}
                  aria-invalid={
                    invalid ||
                    error === "code_invalid" ||
                    error === "code_expired" ||
                    undefined
                  }
                  className={`${inputClass} tracking-[0.4em] tabular-nums`}
                />
              )}
            </Field>
            <button
              type="submit"
              className={`${buttonClass("primary")} w-full`}
            >
              {t("verify")}
            </button>
          </form>
          <form action={requestCodeAction} className="mt-4">
            <input type="hidden" name={LOCALE_FIELD} value={locale} />
            <input type="hidden" name={SIGN_IN_FIELDS.next} value={next} />
            <button
              type="submit"
              className="text-sm font-semibold text-navy-900 underline underline-offset-4"
            >
              {t("resend")}
            </button>
          </form>
          <p className="mt-3 text-sm">
            <Link
              href={{ pathname: "/sign-in", query: { next } }}
              className="text-slate-500 underline underline-offset-4"
            >
              {t("differentEmail")}
            </Link>
          </p>
        </AuthCard>
      </main>
    </PublicShell>
  );
}
