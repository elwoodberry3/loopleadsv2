import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Image from "next/image";
import { notFound } from "next/navigation";
import Script from "next/script";
import { LeadForm } from "@/components/landing/lead-form";
import { Vsl } from "@/components/landing/vsl";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import type { Locale } from "@/contracts/locale";
import { localeAlternates } from "@/i18n/metadata";
import { getPathname } from "@/i18n/navigation";
import { getGtmId, getLandingVideo, isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";
import { submitLeadAction } from "../actions/submit-lead";

export async function generateMetadata({
  params,
}: PageProps<"/[locale]">): Promise<Metadata> {
  const locale = (await params).locale as Locale;
  const t = await getTranslations("meta");
  return {
    title: t("landingTitle"),
    alternates: localeAlternates("/", locale, availableLocales()),
  };
}

export default async function HomePage({ params }: PageProps<"/[locale]">) {
  const locale = (await params).locale as Locale;
  if (!isLocaleAvailable(locale)) notFound();
  return isFunnelEnabled() ? (
    <Landing locale={locale} />
  ) : (
    <MinimalHome locale={locale} />
  );
}

const WHAT_YOU_GET = ["where", "who", "gaps"] as const;
const HOW_IT_WORKS = ["step1", "step2", "step3"] as const;

async function Landing({ locale }: { locale: Locale }) {
  const [t, tForm, tConsent, tVideo, tCategory, tProduct] = await Promise.all([
    getTranslations("landing"),
    getTranslations("leadForm"),
    getTranslations("consent"),
    getTranslations("video"),
    getTranslations("categories"),
    getTranslations("product"),
  ]);
  const product = tProduct("freeName");
  const video = getLandingVideo(locale);
  const gtmId = getGtmId();
  const videoTitle = t("videoTitle");
  const categories = INTERIM_CATEGORIES.map((c) => ({
    slug: c.slug,
    label: tCategory(c.slug),
  }));
  return (
    <>
      {gtmId ? <GoogleTagManager id={gtmId} /> : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[640px] bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--color-orange-500)_16%,transparent),transparent_65%)]"
      />
      <SiteHeader path="/" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
        <section
          aria-labelledby="hero-title"
          className="motion-rise pt-6 text-center sm:pt-10"
        >
          <Badge>{product}</Badge>
          <h1
            id="hero-title"
            className="mx-auto mt-5 max-w-4xl font-display text-3xl font-extrabold tracking-tight text-balance text-navy-900 sm:text-5xl"
          >
            {t("headline")}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-pretty text-slate-500">
            {t("subhead")}
          </p>
        </section>

        {/* Form first in reading order; on wide screens the video sits to its left. */}
        <div className="mt-10 grid items-start gap-8 lg:grid-cols-12">
          <Card
            className="p-5 sm:p-7 lg:col-span-5 lg:col-start-8 lg:row-start-1"
            id="get-report"
          >
            <LeadForm
              action={submitLeadAction}
              categories={categories}
              locale={locale}
              privacyHref={getPathname({ href: "/privacy", locale })}
              copy={{
                title: t("formTitle", { product }),
                submitLabel: t("submitLabel"),
                sending: tForm("sending"),
                transactional: tConsent("transactional"),
                marketing: tConsent("marketing"),
                emailLabel: tForm("emailLabel"),
                emailPlaceholder: tForm("emailPlaceholder"),
                categoryLabel: tForm("categoryLabel"),
                categoryHint: tForm("categoryHint"),
                optional: tForm("optional"),
                honeypotLabel: tForm("honeypotLabel"),
                privacyLink: tForm("privacyLink"),
                picker: {
                  choose: tForm("categoryChoose"),
                  searchPlaceholder: tForm("categorySearchPlaceholder"),
                  listLabel: tForm("categoryListLabel"),
                  noMatch: tForm("categoryNoMatch"),
                },
              }}
            />
          </Card>
          <div
            className="lg:col-span-7 lg:col-start-1 lg:row-start-1"
            data-testid="vsl-region"
          >
            <Vsl
              title={videoTitle}
              {...video}
              copy={{
                comingSoon: tVideo("comingSoon"),
                comingSoonLabel: tVideo("comingSoonLabel", {
                  title: videoTitle,
                }),
                play: tVideo("play"),
              }}
            />
          </div>
        </div>

        <section aria-labelledby="what-title" className="reveal mt-20">
          <h2
            id="what-title"
            className="font-display text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl"
          >
            {t("whatTitle")}
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {WHAT_YOU_GET.map((key) => (
              <li key={key}>
                <Card className="h-full p-6 transition-shadow duration-200 hover:shadow-lift">
                  <h3 className="font-display text-lg font-bold text-navy-900">
                    {t(`whatYouGet.${key}.title`)}
                  </h3>
                  <p className="mt-2 text-slate-500">
                    {t(`whatYouGet.${key}.body`)}
                  </p>
                </Card>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="how-title" className="reveal mt-16">
          <h2
            id="how-title"
            className="font-display text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl"
          >
            {t("howTitle")}
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {HOW_IT_WORKS.map((key, i) => (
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
                <span>{t(`howItWorks.${key}`)}</span>
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-16 max-w-3xl text-sm text-slate-500">
          {t("finePrint")}
        </p>
      </main>
    </>
  );
}

/** Loaded only on the landing page. Events never carry personal data (see components/landing/analytics). */
function GoogleTagManager({ id }: { id: string }) {
  if (!/^GTM-[A-Z0-9]+$/.test(id)) return null;
  return (
    <Script id="gtm" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`}
    </Script>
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
