import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { signOutAction } from "@/app/actions/auth";
import { AuthCard } from "@/components/auth/auth-card";
import { buttonClass } from "@/components/ui/button";
import { SiteHeader } from "@/components/ui/site-header";
import { COOKIES } from "@/contracts/cookies";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import { currentAccount } from "@/use-cases/accounts/auth";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account");
  return { title: t("metaTitle"), robots: { index: false } };
}

/** Signed-in home. S1: who is signed in and sign out; reports arrive in S2 and S6. */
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
  const t = await getTranslations("account");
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
          <p className="mt-5 text-slate-500">{t("reportsSoon")}</p>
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
