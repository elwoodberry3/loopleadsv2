import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import { DEEP_REPORT_PRICE_CENTS } from "@/components/report/report-body";
import { HeroArt } from "@/components/site/hero-art";
import { Section, SitePage } from "@/components/site/site-page";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BACKERS, BETA_FIGURES, DESIGN_PARTNERS } from "@/content/proof";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { Link } from "@/i18n/navigation";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("site.home");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
    alternates: localeAlternates("/", locale, availableLocales()),
  };
}

/** Company home (S7). Production keeps the holding page until go-live (S8). */
export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const locale = (await params).locale as Locale;
  if (!isLocaleAvailable(locale)) notFound();
  return isFunnelEnabled() ? (
    <SiteHome locale={locale} />
  ) : (
    <MinimalHome locale={locale} />
  );
}

const OUTCOMES = ["visibility", "competitors", "plan"] as const;
const STEPS = ["step1", "step2", "step3"] as const;
const TIERS = [
  { key: "free", href: "/register", primary: true },
  { key: "full", href: "/product/full-report", primary: false },
  { key: "enterprise", href: "/enterprise", primary: false },
] as const;

async function SiteHome({ locale }: { locale: Locale }) {
  const [t, format] = await Promise.all([
    getTranslations({ locale, namespace: "site.home" }),
    getFormatter({ locale }),
  ]);
  const price = format.number(DEEP_REPORT_PRICE_CENTS / 100, {
    style: "currency",
    currency: "USD",
  });
  const hasProof =
    DESIGN_PARTNERS.length > 0 || BETA_FIGURES.length > 0 || BACKERS.length > 0;
  return (
    <SitePage locale={locale} path="/" locales={availableLocales()}>
      <section
        aria-labelledby="hero-title"
        className="on-ink bleed relative -mt-8 overflow-hidden bg-ink-900 pt-10 pb-14 text-neutral-0 sm:pt-16 sm:pb-20"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 h-96 w-96 rounded-full bg-orange-500/15 blur-3xl"
        />
        <div className="relative grid items-center gap-10 lg:grid-cols-12">
          <div className="motion-rise lg:col-span-7">
            <p className="inline-flex rounded-full border border-ink-700 bg-ink-900 px-3 py-1 text-sm font-semibold text-orange-500">
              {t("eyebrow")}
            </p>
            <h1
              id="hero-title"
              className="mt-5 max-w-3xl font-display text-4xl font-extrabold tracking-tight text-balance sm:text-6xl"
            >
              {t("title")}
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-pretty text-ink-300">
              {t("subtitle")}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/register" className={buttonClass("primary")}>
                {t("ctaPrimary")}
              </Link>
              <Link
                href="/product"
                className="inline-flex min-h-12 items-center rounded-full border border-ink-700 px-6 font-semibold text-neutral-0 hover:bg-ink-800"
              >
                {t("ctaSecondary")}
              </Link>
            </div>
            <p className="mt-4 text-sm text-ink-300">{t("trustLine")}</p>
          </div>
          <div className="flex justify-center lg:col-span-5">
            <HeroArt />
          </div>
        </div>
      </section>

      {hasProof ? (
        <section aria-labelledby="proof-title" className="reveal mt-16">
          <h2
            id="proof-title"
            className="text-sm font-semibold tracking-wide text-slate-500 uppercase"
          >
            {t("proofTitle")}
          </h2>
          {BETA_FIGURES.length ? (
            <dl className="mt-4 grid gap-4 sm:grid-cols-3">
              {BETA_FIGURES.map((f) => (
                <Card key={f.key} className="p-5">
                  <dt className="text-sm text-slate-500">
                    {t(`figures.${f.key}`, {
                      date: format.dateTime(new Date(f.asOf), {
                        dateStyle: "medium",
                      }),
                    })}
                  </dt>
                  <dd className="mt-1 font-display text-3xl font-extrabold text-navy-900">
                    {format.number(f.value)}
                  </dd>
                </Card>
              ))}
            </dl>
          ) : null}
          {DESIGN_PARTNERS.length ? (
            <ul className="mt-6 flex flex-wrap items-center gap-8">
              {DESIGN_PARTNERS.map((p) => (
                <li key={p.name}>
                  <Image
                    src={p.logo}
                    alt={p.name}
                    width={140}
                    height={40}
                    unoptimized
                    className="h-10 w-auto"
                  />
                </li>
              ))}
            </ul>
          ) : null}
          {BACKERS.length ? (
            <p className="mt-6 text-slate-500">
              {t("backedBy", {
                names: format.list(BACKERS.map((b) => b.name)),
              })}
            </p>
          ) : null}
        </section>
      ) : null}

      <Section id="outcomes" title={t("outcomesTitle")}>
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          {OUTCOMES.map((key) => (
            <li key={key}>
              <Card className="h-full p-6 transition-shadow duration-200 hover:shadow-lift">
                <h3 className="font-display text-lg font-bold text-navy-900">
                  {t(`outcomes.${key}.title`)}
                </h3>
                <p className="mt-2 text-slate-500">
                  {t(`outcomes.${key}.body`)}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="how" title={t("howTitle")}>
        <ol className="mt-6 grid gap-4 sm:grid-cols-3">
          {STEPS.map((key, i) => (
            <li
              key={key}
              className="flex gap-4 rounded-2xl bg-navy-900 p-6 text-neutral-0"
            >
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500 font-display font-bold text-navy-900"
              >
                {i + 1}
              </span>
              <span>{t(`how.${key}`)}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        id="evidence"
        title={t("evidenceTitle")}
        intro={t("evidenceBody")}
      >
        <ul className="mt-6 grid gap-4 sm:grid-cols-3">
          {(["api", "runs", "noScore"] as const).map((key) => (
            <li key={key}>
              <Card className="h-full p-6">
                <p className="text-navy-900">{t(`evidence.${key}`)}</p>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="tiers" title={t("tiersTitle")}>
        <ul className="mt-6 grid gap-4 lg:grid-cols-3">
          {TIERS.map((tier) => (
            <li key={tier.key}>
              <Card
                className={`flex h-full flex-col p-6 ${tier.primary ? "border-orange-500" : ""}`}
              >
                <h3 className="font-display text-xl font-bold text-navy-900">
                  {t(`tiers.${tier.key}.name`)}
                </h3>
                <p className="mt-1 font-display text-2xl font-extrabold text-navy-900">
                  {t(`tiers.${tier.key}.price`, { price })}
                </p>
                <p className="mt-3 flex-1 text-slate-500">
                  {t(`tiers.${tier.key}.body`)}
                </p>
                <Link
                  href={tier.href}
                  className={`${buttonClass(tier.primary ? "primary" : "secondary")} mt-5`}
                >
                  {t(`tiers.${tier.key}.cta`)}
                </Link>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <section
        aria-labelledby="final-title"
        className="reveal mt-20 rounded-hero bg-navy-900 p-8 text-neutral-0 sm:p-12"
      >
        <h2
          id="final-title"
          className="font-display text-3xl font-extrabold tracking-tight"
        >
          {t("finalTitle")}
        </h2>
        <p className="mt-3 max-w-2xl text-neutral-200">{t("finalBody")}</p>
        <Link href="/register" className={`${buttonClass("primary")} mt-6`}>
          {t("ctaPrimary")}
        </Link>
      </section>
      <p className="mt-10 max-w-3xl text-sm text-slate-500">
        {t("noGuarantee")}
      </p>
    </SitePage>
  );
}

async function MinimalHome({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "minimalHome" });
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-6 px-4 py-16">
      <Image
        src="/loopleads_brand.svg"
        alt="LoopLeads"
        width={160}
        height={40}
        unoptimized
        priority
        className="h-10"
        style={{ width: "auto" }}
      />
      <h1 className="font-display text-4xl font-semibold tracking-tight text-navy-900">
        LoopLeads
      </h1>
      <p className="text-lg text-slate-500">{t("body")}</p>
    </main>
  );
}
