import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after, connection } from "next/server";
import {
  saveCalculatorStepAction,
  submitCalculatorAction,
} from "@/app/actions/calculator";
import { ReviewSubmit } from "@/components/calculator/review";
import { sendFunnelCodeAction } from "@/app/actions/auth";
import { currentAccount } from "@/use-cases/accounts/auth";
import {
  maskEmail,
  parseSignInError,
  reportPath,
  type SignInError,
} from "@/contracts/auth";
import { LOCALE_FIELD } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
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
import { COOKIES } from "@/contracts/cookies";
import type { Locale } from "@/contracts/locale";
import { US_STATES } from "@/contracts/us-states";
import { Link } from "@/i18n/navigation";
import { categoryName } from "@/use-cases/categories";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { getCalculatorView } from "@/use-cases/intake/calculator";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { providersFor } from "@/use-cases/scan/providers";

// Reads the session cookie at request time and blocks on the server, so the page
// works with JavaScript off (no streamed Suspense content).
export const instant = false;

// A free scan runs inside after() on this route (submit, or a stalled-run restart).
export const maxDuration = 120;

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
    if (view.report.state === "none")
      return <StatusPage locale={locale} state="submitted" />;
    // The report lives in the account (ADR-0010): owners go to it, others sign up first.
    const jar = await cookies();
    const signedIn = await currentAccount({
      access: jar.get(COOKIES.authAccess)?.value,
      refresh: jar.get(COOKIES.authRefresh)?.value,
    });
    if (signedIn.state === "refresh")
      redirect(`/api/auth/refresh?next=/check&locale=${locale}`);
    if (
      signedIn.state === "signed_in" &&
      signedIn.account.organizationId === view.organizationId
    )
      redirect(
        getPathname({ href: reportPath(view.report.reportRequestId), locale }),
      );
    return (
      <ClaimPage
        locale={locale}
        email={view.email}
        error={parseSignInError((await searchParams).error)}
      />
    );
  }
  if (view.state !== "active")
    return <StatusPage locale={locale} state={view.state} />;

  const [t, tCategory, tProduct] = await Promise.all([
    getTranslations("calculator"),
    getTranslations("categories"),
    getTranslations("product"),
  ]);
  const product = tProduct("freeName");
  // Interim categories have translated labels; Google's are English names.
  const categoryLabel = (id: string | undefined) =>
    !id ? null : tCategory.has(id) ? tCategory(id) : categoryName(id);

  const stateName = (code: string | undefined) =>
    US_STATES.find((s) => s.code === code)?.name ?? null;
  const stepLabel = (step: CalculatorStep) => t(`steps.${step}`);
  const index = CALCULATOR_STEPS.indexOf(view.step);
  const v = view.values;
  const chosenId = v.category;
  const chosenName = categoryLabel(chosenId);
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
                selectedCategory={
                  chosenId && chosenName
                    ? { id: chosenId, name: chosenName }
                    : null
                }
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

/** "Create your account to see your report": the code goes to the landing-form email. */
async function ClaimPage({
  locale,
  email,
  error,
}: {
  locale: Locale;
  email: string | null;
  error: SignInError | null;
}) {
  const [t, tAuth] = await Promise.all([
    getTranslations({ locale, namespace: "check.claim" }),
    getTranslations({ locale, namespace: "auth" }),
  ]);
  return (
    <>
      <SiteHeader path="/check" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-20 sm:px-6">
        <Card className="motion-rise mt-6 p-6 sm:p-10">
          <p className="text-sm font-semibold text-orange-700">
            {t("eyebrow")}
          </p>
          <h1 className="mt-2 font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
            {t("title")}
          </h1>
          <p className="mt-3 text-slate-500">{t("body")}</p>
          {error ? (
            <p
              role="alert"
              className="mt-5 rounded-xl border border-bad-700 p-3 text-sm text-bad-700"
            >
              {tAuth(`errors.${error}`)}
            </p>
          ) : null}
          {email ? (
            <form action={sendFunnelCodeAction} className="mt-6">
              <input type="hidden" name={LOCALE_FIELD} value={locale} />
              <p className="text-navy-900">
                {t("sendTo", { email: maskEmail(email) })}
              </p>
              <button
                type="submit"
                className={`${buttonClass("primary")} mt-4 w-full sm:w-auto`}
              >
                {t("send")}
              </button>
            </form>
          ) : null}
          <p className="mt-4 text-sm text-slate-500">{t("noPassword")}</p>
          <p className="mt-2 text-sm">
            <Link
              href="/free-report"
              className="text-slate-500 underline underline-offset-4"
            >
              {t("startOver")}
            </Link>
          </p>
        </Card>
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
              <Link href="/register" className={`${buttonClass()} mt-6`}>
                {t("startAgain")}
              </Link>
            </>
          )}
        </Card>
      </main>
    </>
  );
}
