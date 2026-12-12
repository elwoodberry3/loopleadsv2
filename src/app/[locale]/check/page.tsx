import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import {
  saveCalculatorStepAction,
  submitCalculatorAction,
} from "@/app/actions/calculator";
import { ReviewSubmit } from "@/components/calculator/review";
import {
  BaselineFailed,
  BaselineProgress,
  BaselineResults,
  type CheckoutView,
} from "@/components/report/baseline";
import { startCheckoutAction } from "@/app/actions/checkout";
import { getPurchaseState } from "@/use-cases/checkout/checkout";
import { parseCheckoutReturn } from "@/use-cases/checkout/urls";
import { StepForm, type StepFormCopy } from "@/components/calculator/step-form";
import { Stepper } from "@/components/calculator/stepper";
import {
  KnownCard,
  ReviewSummary,
  type SummarySection,
} from "@/components/calculator/summary";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import {
  CALCULATOR_STEPS,
  parseServiceArea,
  type CalculatorField,
  type CalculatorStep,
  type FieldStep,
} from "@/contracts/calculator";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import { COOKIES } from "@/contracts/cookies";
import type { Locale } from "@/contracts/locale";
import { US_STATES } from "@/contracts/us-states";
import { Link } from "@/i18n/navigation";
import { isFunnelEnabled } from "@/use-cases/funnel";
import {
  getCalculatorView,
  type CalculatorView,
} from "@/use-cases/intake/calculator";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { providersFor } from "@/use-cases/scan/providers";

// Reads the session cookie at request time and blocks on the server, so the page
// works with JavaScript off (no streamed Suspense content).
export const instant = false;

// A free scan runs inside after() on this route (submit, or a stalled-run restart).
export const maxDuration = 120;

/** Paid deep report price (ADR-0009). Display only; Stripe holds the charged price. */
const DEEP_REPORT_PRICE_CENTS = 7999;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  return { title: t("checkTitle"), robots: { index: false } };
}

const FIELDS: readonly CalculatorField[] = [
  "businessName",
  "website",
  "streetAddress",
  "city",
  "region",
  "postalCode",
  "category",
  "serviceArea",
];

export default async function CheckPage({
  params,
  searchParams,
}: PageProps<"/[locale]/check">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  // Per-request page: the state depends on the cookie and the current time.
  await connection();
  const requested = (await searchParams).step;
  const token = (await cookies()).get(COOKIES.session)?.value;
  const view = await getCalculatorView(
    token,
    typeof requested === "string" ? requested : undefined,
  );

  if (view.state === "submitted") {
    const kick = view.kickScanRunId;
    if (kick)
      after(() =>
        processScanRuns(providersFor, { ids: [kick] }).then(() => undefined),
      );
    const state = await getPurchaseState(token);
    const checkout: CheckoutView = {
      ...state,
      returned: parseCheckoutReturn((await searchParams).checkout),
      action: startCheckoutAction,
    };
    return <ReportPage locale={locale} view={view} checkout={checkout} />;
  }
  if (view.state !== "active")
    return <StatusPage locale={locale} state={view.state} />;

  const [t, tCategory, tProduct] = await Promise.all([
    getTranslations("calculator"),
    getTranslations("categories"),
    getTranslations("product"),
  ]);
  const product = tProduct("freeName");
  const categories = INTERIM_CATEGORIES.map((c) => ({
    slug: c.slug,
    label: tCategory(c.slug),
  }));
  const categoryLabel = (slug: string | undefined) =>
    categories.find((c) => c.slug === slug)?.label ?? null;
  const stateName = (code: string | undefined) =>
    US_STATES.find((s) => s.code === code)?.name ?? null;
  const stepLabel = (step: CalculatorStep) => t(`steps.${step}`);
  const index = CALCULATOR_STEPS.indexOf(view.step);
  const v = view.values;
  const label = (f: CalculatorField) => t(`fields.${f}.label`);

  const fieldCopy = {} as StepFormCopy["fields"];
  for (const f of FIELDS)
    fieldCopy[f] = {
      label: label(f),
      hint: t.has(`fields.${f}.hint`) ? t(`fields.${f}.hint`) : undefined,
      placeholder: t.has(`fields.${f}.placeholder`)
        ? t(`fields.${f}.placeholder`)
        : undefined,
    };

  const known = [
    { label: t("known.email"), value: view.email },
    { label: t("known.category"), value: categoryLabel(v.category) },
  ];

  return (
    <>
      {/* Switching language resumes at the saved step, so no step in the link. */}
      <SiteHeader path="/check" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
        <div className="mt-4 grid gap-6 lg:mt-8 lg:grid-cols-12 lg:gap-10">
          <aside className="flex flex-col gap-5 lg:col-span-4">
            <Stepper
              items={view.steps.map((s) => ({
                ...s,
                label: stepLabel(s.step),
              }))}
              copy={{
                label: t("navLabel"),
                progress: t("progress", {
                  current: index + 1,
                  total: CALCULATOR_STEPS.length,
                  step: stepLabel(view.step),
                }),
                done: t("stepDone"),
                upcoming: t("stepUpcoming"),
              }}
            />
            {view.step !== "review" ? (
              <div className="hidden lg:block">
                <KnownCard title={t("known.title")} rows={known} />
              </div>
            ) : null}
          </aside>

          <Card className="motion-rise p-5 sm:p-8 lg:col-span-8">
            {view.step === "review" ? (
              <div className="flex flex-col gap-6">
                <div>
                  <h1 className="font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
                    {t("titles.review")}
                  </h1>
                  <p className="mt-2 text-slate-500">
                    {t("intros.review", { product })}
                  </p>
                </div>
                <ReviewSummary
                  copy={{
                    edit: t("review.edit"),
                    notGiven: t("review.notGiven"),
                  }}
                  sections={reviewSections({
                    title: stepLabel,
                    label,
                    values: v,
                    category: categoryLabel(v.category),
                    state: stateName(v.region),
                  })}
                />
                <KnownCard
                  title={t("known.title")}
                  rows={[{ label: t("known.email"), value: view.email }]}
                />
                <ReviewSubmit
                  action={submitCalculatorAction}
                  locale={locale}
                  copy={{
                    submit: t("review.submit"),
                    sending: t("review.sending"),
                  }}
                />
              </div>
            ) : (
              <StepForm
                // A fresh form per step, so values never carry across steps.
                key={view.step}
                step={view.step as FieldStep}
                action={saveCalculatorStepAction}
                values={v}
                categories={categories}
                states={US_STATES}
                locale={locale}
                copy={{
                  title: t(`titles.${view.step}`),
                  intro: t(`intros.${view.step}`),
                  optional: t("optional"),
                  back: t("back"),
                  save: t("save"),
                  next: t("next"),
                  sending: t("sending"),
                  saved: t("saved"),
                  chooseState: t("chooseState"),
                  fields: fieldCopy,
                  picker: {
                    choose: t("chooseCategory"),
                    searchPlaceholder: t("categorySearch"),
                    listLabel: t("categoryList"),
                    noMatch: t("categoryNoMatch"),
                  },
                }}
              />
            )}
          </Card>
        </div>
      </main>
    </>
  );
}

function reviewSections(p: {
  title: (step: CalculatorStep) => string;
  label: (f: CalculatorField) => string;
  values: Partial<Record<CalculatorField, string>>;
  category: string | null;
  state: string | null;
}): SummarySection[] {
  const v = p.values;
  const area = parseServiceArea(v.serviceArea ?? "");
  return [
    {
      step: "business",
      title: p.title("business"),
      rows: [
        { label: p.label("businessName"), value: v.businessName ?? null },
        { label: p.label("website"), value: v.website ?? null },
      ],
    },
    {
      step: "location",
      title: p.title("location"),
      rows: [
        { label: p.label("streetAddress"), value: v.streetAddress ?? null },
        { label: p.label("city"), value: v.city ?? null },
        { label: p.label("region"), value: p.state },
        { label: p.label("postalCode"), value: v.postalCode ?? null },
      ],
    },
    {
      step: "service",
      title: p.title("service"),
      rows: [
        { label: p.label("category"), value: p.category },
        {
          label: p.label("serviceArea"),
          value: area.length ? area.join(", ") : null,
        },
      ],
    },
  ];
}

async function ReportPage({
  locale,
  view,
  checkout,
}: {
  locale: Locale;
  view: Extract<CalculatorView, { state: "submitted" }>;
  checkout: CheckoutView;
}) {
  const r = view.report;
  if (r.state === "none")
    return <StatusPage locale={locale} state="submitted" />;
  let body;
  if (r.state === "ready") {
    const [tCategory, format] = await Promise.all([
      getTranslations({ locale, namespace: "categories" }),
      getFormatter({ locale }),
    ]);
    const slug = r.report.business.categorySlug;
    body = (
      <BaselineResults
        locale={locale}
        report={r.report}
        categoryLabel={tCategory.has(slug) ? tCategory(slug) : slug}
        price={format.number(DEEP_REPORT_PRICE_CENTS / 100, {
          style: "currency",
          currency: "USD",
        })}
        checkout={checkout}
      />
    );
  } else if (r.state === "failed") body = <BaselineFailed locale={locale} />;
  else body = <BaselineProgress locale={locale} steps={r.steps} />;
  return (
    <>
      <SiteHeader path="/check" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 sm:px-6">
        {body}
      </main>
    </>
  );
}

async function StatusPage({
  locale,
  state,
}: {
  locale: Locale;
  state: "missing" | "expired" | "submitted";
}) {
  const [t, tProduct] = await Promise.all([
    getTranslations({ locale, namespace: "check" }),
    getTranslations({ locale, namespace: "product" }),
  ]);
  return (
    <>
      <SiteHeader path="/check" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-20 sm:px-6">
        <Card className="motion-rise mt-6 p-6 sm:p-10">
          {state === "submitted" ? (
            <>
              <p className="text-sm font-semibold text-good-700">
                {t("receivedLabel")}
              </p>
              <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-navy-900">
                {t("receivedTitle")}
              </h1>
              <p className="mt-4 text-lg text-slate-500">
                {t("receivedBody", { product: tProduct("freeName") })}
              </p>
            </>
          ) : (
            <>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-navy-900">
                {state === "expired" ? t("expiredTitle") : t("missingTitle")}
              </h1>
              <p className="mt-4 text-lg text-slate-500">
                {t("startAgainBody")}
              </p>
              <Link href="/" className={`${buttonClass()} mt-6`}>
                {t("startAgain")}
              </Link>
            </>
          )}
        </Card>
      </main>
    </>
  );
}
