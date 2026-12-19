import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { DEEP_REPORT_PRICE_CENTS } from "@/components/report/report-body";
import {
  Bullets,
  listItems,
  PageIntro,
  Section,
  SitePage,
} from "@/components/site/site-page";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { Link } from "@/i18n/navigation";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

const PLANS = [
  { key: "free", href: "/register", primary: true },
  { key: "full", href: "/product/full-report", primary: false },
  { key: "enterprise", href: "/enterprise", primary: false },
] as const;
const FAQ = ["free", "after", "delivery", "guarantee", "locations"] as const;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/pricing">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.pricing");
  return {
    title: t("metaTitle"),
    description: t("intro"),
    alternates: localeAlternates("/pricing", locale, availableLocales()),
  };
}

/**
 * Pricing (S7): free report, the $79.99 full report (APPROVED), and done-for-you work priced
 * on request (other tiers are still OPEN, so no prices are shown for them).
 */
export default async function PricingPage({
  params,
}: PageProps<"/[locale]/pricing">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  const [t, format] = await Promise.all([
    getTranslations({ locale, namespace: "site.pricing" }),
    getFormatter({ locale }),
  ]);
  const price = format.number(DEEP_REPORT_PRICE_CENTS / 100, {
    style: "currency",
    currency: "USD",
  });
  return (
    <SitePage locale={locale} path="/pricing" locales={availableLocales()}>
      <PageIntro title={t("title")} intro={t("intro")} />
      <ul className="mt-10 grid gap-4 lg:grid-cols-3">
        {PLANS.map((plan) => (
          <li key={plan.key}>
            <Card
              className={`flex h-full flex-col p-6 ${plan.primary ? "border-orange-500" : ""}`}
            >
              <h2 className="font-display text-xl font-bold text-navy-900">
                {t(`plans.${plan.key}.name`)}
              </h2>
              <p className="mt-1 font-display text-3xl font-extrabold text-navy-900">
                {t(`plans.${plan.key}.price`, { price })}
              </p>
              <p className="text-sm text-slate-500">
                {t(`plans.${plan.key}.unit`)}
              </p>
              <div className="flex-1">
                <Bullets items={listItems(t.raw(`plans.${plan.key}.items`))} />
              </div>
              <Link
                href={plan.href}
                className={`${buttonClass(plan.primary ? "primary" : "secondary")} mt-6`}
              >
                {t(`plans.${plan.key}.cta`)}
              </Link>
            </Card>
          </li>
        ))}
      </ul>
      <Section id="faq" title={t("faqTitle")}>
        <dl className="mt-6 flex max-w-3xl flex-col gap-6">
          {FAQ.map((q) => (
            <div key={q}>
              <dt className="font-semibold text-navy-900">{t(`faq.${q}.q`)}</dt>
              <dd className="mt-1 text-slate-500">
                {t(`faq.${q}.a`, { price })}
              </dd>
            </div>
          ))}
        </dl>
      </Section>
    </SitePage>
  );
}
