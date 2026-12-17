import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageIntro, SitePage } from "@/components/site/site-page";
import { Card } from "@/components/ui/card";
import type { Locale } from "@/contracts/locale";
import { SUPPORT_EMAIL } from "@/contracts/support";
import { localeAlternates } from "@/i18n/metadata";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

const TOPICS = ["support", "sales", "press"] as const;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/contact">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.contact");
  return {
    title: t("metaTitle"),
    description: t("intro"),
    alternates: localeAlternates("/contact", locale, availableLocales()),
  };
}

/** Contact (S7): one monitored address for every topic; no form, so nothing new to store. */
export default async function ContactPage({
  params,
}: PageProps<"/[locale]/contact">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "site.contact" });
  return (
    <SitePage locale={locale} path="/contact" locales={availableLocales()}>
      <PageIntro title={t("title")} intro={t("intro")} />
      <ul className="mt-10 grid gap-4 md:grid-cols-3">
        {TOPICS.map((topic) => (
          <li key={topic}>
            <Card className="h-full p-6">
              <h2 className="font-display text-xl font-bold text-navy-900">
                {t(`topics.${topic}.title`)}
              </h2>
              <p className="mt-2 text-slate-500">{t(`topics.${topic}.body`)}</p>
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t(`topics.${topic}.subject`))}`}
                className="mt-4 inline-flex min-h-11 items-center font-semibold break-all text-navy-900 underline underline-offset-4"
              >
                {SUPPORT_EMAIL}
              </a>
            </Card>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-slate-500">{t("company")}</p>
    </SitePage>
  );
}
