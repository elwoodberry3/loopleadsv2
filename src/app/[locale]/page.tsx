import Image from "next/image";
import Script from "next/script";
import { LeadForm } from "@/components/landing/lead-form";
import { Vsl } from "@/components/landing/vsl";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import { CONSENT_COPY, LANDING_COPY } from "@/content/product";
import { getGtmId, getLandingVideo, isFunnelEnabled } from "@/use-cases/funnel";
import { submitLeadAction } from "./actions/submit-lead";

export default function HomePage() {
  return isFunnelEnabled() ? <Landing /> : <MinimalHome />;
}

function Landing() {
  const video = getLandingVideo();
  const gtmId = getGtmId();
  return (
    <>
      {gtmId ? <GoogleTagManager id={gtmId} /> : null}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[640px] bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--color-orange-500)_16%,transparent),transparent_65%)]"
      />
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
        <section
          aria-labelledby="hero-title"
          className="motion-rise pt-6 text-center sm:pt-10"
        >
          <Badge>{LANDING_COPY.eyebrow}</Badge>
          <h1
            id="hero-title"
            className="mx-auto mt-5 max-w-4xl font-display text-3xl font-extrabold tracking-tight text-balance text-navy-900 sm:text-5xl"
          >
            {LANDING_COPY.headline}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-pretty text-slate-500">
            {LANDING_COPY.subhead}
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
              categories={INTERIM_CATEGORIES}
              copy={{
                title: LANDING_COPY.formTitle,
                submitLabel: LANDING_COPY.submitLabel,
                transactional: CONSENT_COPY.transactional,
                marketing: CONSENT_COPY.marketing,
              }}
            />
          </Card>
          <div
            className="lg:col-span-7 lg:col-start-1 lg:row-start-1"
            data-testid="vsl-region"
          >
            <Vsl title={LANDING_COPY.videoTitle} {...video} />
          </div>
        </div>

        <section aria-labelledby="what-title" className="reveal mt-20">
          <h2
            id="what-title"
            className="font-display text-2xl font-bold tracking-tight text-navy-900 sm:text-3xl"
          >
            What the report shows
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {LANDING_COPY.whatYouGet.map((item) => (
              <li key={item.title}>
                <Card className="h-full p-6 transition-shadow duration-200 hover:shadow-lift">
                  <h3 className="font-display text-lg font-bold text-navy-900">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-slate-500">{item.body}</p>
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
            How it works
          </h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {LANDING_COPY.howItWorks.map((step, i) => (
              <li
                key={step}
                className="flex gap-4 rounded-2xl bg-navy-900 p-6 text-neutral-0"
              >
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-500 font-display font-bold text-navy-900"
                >
                  {i + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-16 max-w-3xl text-sm text-slate-500">
          {LANDING_COPY.finePrint}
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

function MinimalHome() {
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
      <p className="text-lg text-slate-500">
        LoopLeads shows local service businesses how they appear in Google
        search and AI assistants.
      </p>
    </main>
  );
}
