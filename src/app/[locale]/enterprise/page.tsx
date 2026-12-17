import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ContentPage } from "@/components/site/content-page";
import { buttonClass } from "@/components/ui/button";
import { SUPPORT_EMAIL } from "@/contracts/support";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

const PATH = "/enterprise";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/enterprise">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.enterprise");
  return {
    title: t("metaTitle"),
    description: t("intro"),
    alternates: localeAlternates(PATH, locale, availableLocales()),
  };
}

/** Website page (S7). Preview-only until go-live, like the rest of the site. */
export default async function Page({
  params,
}: PageProps<"/[locale]/enterprise">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "site.enterprise" });
  return (
    <ContentPage
      locale={locale}
      path={PATH}
      locales={availableLocales()}
      namespace="enterprise"
      sections={["who", "help", "how"]}
      after={
        <section
          aria-labelledby="talk-title"
          className="mt-16 rounded-hero bg-navy-900 p-8 text-neutral-0 sm:p-12"
        >
          <h2
            id="talk-title"
            className="font-display text-3xl font-extrabold tracking-tight"
          >
            {t("talkTitle")}
          </h2>
          <p className="mt-3 max-w-2xl text-neutral-200">{t("talkBody")}</p>
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t("mailSubject"))}`}
            className={`${buttonClass("primary")} mt-6`}
          >
            {t("talkCta", { email: SUPPORT_EMAIL })}
          </a>
        </section>
      }
    />
  );
}
