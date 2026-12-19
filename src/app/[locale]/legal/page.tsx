import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { DraftNotice, PageIntro, SitePage } from "@/components/site/site-page";
import { Card } from "@/components/ui/card";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { Link } from "@/i18n/navigation";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

const DOCS = [
  { key: "terms", href: "/legal/terms" },
  { key: "privacy", href: "/privacy" },
  { key: "refunds", href: "/legal/refunds" },
  { key: "acceptableUse", href: "/legal/acceptable-use" },
] as const;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/legal">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.legal");
  return {
    title: t("metaTitle"),
    description: t("intro"),
    alternates: localeAlternates("/legal", locale, availableLocales()),
  };
}

/** Legal and compliance index (S7). Every document is a draft until counsel approves it. */
export default async function LegalPage({
  params,
}: PageProps<"/[locale]/legal">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  const [t, tSite] = await Promise.all([
    getTranslations({ locale, namespace: "site.legal" }),
    getTranslations({ locale, namespace: "site" }),
  ]);
  return (
    <SitePage locale={locale} path="/legal" locales={availableLocales()} narrow>
      <PageIntro title={t("title")} intro={t("intro")} />
      <DraftNotice>{tSite("legalDraft")}</DraftNotice>
      <ul className="mt-8 flex flex-col gap-4">
        {DOCS.map((d) => (
          <li key={d.key}>
            <Card className="p-6">
              <Link
                href={d.href}
                className="font-display text-xl font-bold text-navy-900 underline underline-offset-4"
              >
                {t(`docs.${d.key}.title`)}
              </Link>
              <p className="mt-1 text-slate-500">{t(`docs.${d.key}.body`)}</p>
            </Card>
          </li>
        ))}
      </ul>
    </SitePage>
  );
}
