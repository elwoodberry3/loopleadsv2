import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ContentPage } from "@/components/site/content-page";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

const PATH = "/legal/terms";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/legal/terms">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.terms");
  return {
    title: t("metaTitle"),
    description: t("intro"),
    alternates: localeAlternates(PATH, locale, availableLocales()),
  };
}

/** Website page (S7). Preview-only until go-live, like the rest of the site. */
export default async function Page({
  params,
}: PageProps<"/[locale]/legal/terms">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  return (
    <ContentPage
      locale={locale}
      path={PATH}
      locales={availableLocales()}
      namespace="terms"
      sections={[
        "service",
        "accounts",
        "reports",
        "payments",
        "use",
        "liability",
        "changes",
      ]}
      narrow
    />
  );
}
