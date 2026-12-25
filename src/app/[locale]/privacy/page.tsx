import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageIntro, SitePage } from "@/components/site/site-page";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

const SECTIONS = ["collect", "why", "share", "cookies", "keep"] as const;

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
    <SitePage
      locale={locale}
      path="/privacy"
      locales={availableLocales()}
      narrow
    >
      <PageIntro title={t("title")} />
      {SECTIONS.map((key) => (
        <section key={key} id={key} className="mt-10 scroll-mt-24">
          <h2 className="font-display text-xl font-bold text-navy-900">
            {t(`sections.${key}.title`)}
          </h2>
          <p className="mt-2 text-slate-500">{t(`sections.${key}.body`)}</p>
        </section>
      ))}
    </SitePage>
  );
}
