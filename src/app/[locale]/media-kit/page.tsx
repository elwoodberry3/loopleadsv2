import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import {
  Bullets,
  listItems,
  PageIntro,
  Section,
  SitePage,
} from "@/components/site/site-page";
import { Card } from "@/components/ui/card";
import type { Locale } from "@/contracts/locale";
import { SUPPORT_EMAIL } from "@/contracts/support";
import { localeAlternates } from "@/i18n/metadata";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

/** Approved palette (CLAUDE.md "Design"); names are shown, values are facts. */
const COLORS = [
  { key: "navy", hex: "#121627" },
  { key: "orange", hex: "#E07A40" },
  { key: "ivory", hex: "#DAD4BE" },
  { key: "slate", hex: "#38434F" },
] as const;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/media-kit">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.mediaKit");
  return {
    title: t("metaTitle"),
    description: t("intro"),
    alternates: localeAlternates("/media-kit", locale, availableLocales()),
  };
}

/** Media kit (S7): descriptions, facts, the logo as supplied (never recolored), colors. */
export default async function MediaKitPage({
  params,
}: PageProps<"/[locale]/media-kit">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "site.mediaKit" });
  return (
    <SitePage locale={locale} path="/media-kit" locales={availableLocales()}>
      <PageIntro title={t("title")} intro={t("intro")} />
      <Section id="short" title={t("shortTitle")}>
        <Card className="mt-4 max-w-3xl p-6">
          <p className="text-navy-900">{t("short")}</p>
        </Card>
      </Section>
      <Section id="long" title={t("longTitle")}>
        <Card className="mt-4 max-w-3xl p-6">
          <p className="text-navy-900">{t("long")}</p>
        </Card>
      </Section>
      <Section id="facts" title={t("factsTitle")}>
        <Bullets items={listItems(t.raw("facts"))} />
      </Section>
      <Section id="logo" title={t("logoTitle")} intro={t("logoBody")}>
        <Card className="mt-4 inline-flex flex-col items-start gap-4 p-8">
          <Image
            src="/loopleads_brand.svg"
            alt="LoopLeads"
            width={240}
            height={60}
            unoptimized
            className="h-14"
            style={{ width: "auto" }}
          />
          <a
            href="/loopleads_brand.svg"
            download="loopleads-logo.svg"
            className="inline-flex min-h-11 items-center font-semibold text-navy-900 underline underline-offset-4"
          >
            {t("logoDownload")}
          </a>
        </Card>
      </Section>
      <Section id="colors" title={t("colorsTitle")}>
        <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {COLORS.map((c) => (
            <li key={c.key}>
              <Card className="overflow-hidden">
                <div
                  aria-hidden="true"
                  className="h-20"
                  style={{ backgroundColor: c.hex }}
                />
                <p className="px-4 pt-3 font-semibold text-navy-900">
                  {t(`colors.${c.key}`)}
                </p>
                <p className="px-4 pb-3 font-mono text-sm text-slate-500">
                  {c.hex}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      </Section>
      <Section id="press" title={t("pressTitle")}>
        <p className="mt-2 text-slate-500">
          {t("pressBody")}{" "}
          <a
            href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t("pressSubject"))}`}
            className="font-semibold text-navy-900 underline underline-offset-4"
          >
            {SUPPORT_EMAIL}
          </a>
        </p>
      </Section>
    </SitePage>
  );
}
