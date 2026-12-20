import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/ui/site-header";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

const SECTIONS = ["collect", "why", "share", "keep"] as const;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/privacy">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("meta");
  return {
    title: t("privacyTitle"),
    alternates: localeAlternates("/privacy", locale, availableLocales()),
  };
}

/** Privacy notice. Wording approved by the owner and counsel 2026-12-19 (EN and ES). */
export default async function PrivacyPage({
  params,
}: PageProps<"/[locale]/privacy">) {
  const locale = (await params).locale as Locale;
  if (!isLocaleAvailable(locale)) notFound();
  const t = await getTranslations("privacy");
  return (
    <>
      <SiteHeader path="/privacy" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-20 sm:px-6">
        <h1 className="mt-6 font-display text-3xl font-extrabold tracking-tight text-navy-900">
          {t("title")}
        </h1>
        {SECTIONS.map((key) => (
          <section key={key} className="mt-8">
            <h2 className="font-display text-xl font-bold text-navy-900">
              {t(`sections.${key}.title`)}
            </h2>
            <p className="mt-2 text-slate-500">{t(`sections.${key}.body`)}</p>
          </section>
        ))}
      </main>
    </>
  );
}
