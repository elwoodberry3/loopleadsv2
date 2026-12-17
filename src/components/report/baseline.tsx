import { getFormatter, getTranslations } from "next-intl/server";
import {
  BASELINE_STEPS,
  GUIDANCE,
  type BaselineCheck,
  type BaselineReport,
  type StepState,
} from "@/contracts/baseline-report";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { US_STATES } from "@/contracts/us-states";
import { reportTimeFormat } from "@/contracts/us-time-zones";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

const heading =
  "font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl";

/**
 * Honest progress: only steps the worker has recorded show as started or done. The page
 * reloads itself every few seconds with a meta refresh, so it works without JavaScript.
 */
export async function BaselineProgress({
  locale,
  steps,
}: {
  locale: Locale;
  steps: StepState[];
}) {
  const t = await getTranslations({ locale, namespace: "baseline" });
  return (
    <Card className="motion-rise mt-6 p-6 sm:p-10" aria-live="polite">
      <meta httpEquiv="refresh" content="4" />
      <p className="text-sm font-semibold text-orange-700">
        {t("progressLabel")}
      </p>
      <h1 className={`mt-2 ${heading}`}>{t("progressTitle")}</h1>
      <p className="mt-3 text-slate-500">{t("progressBody")}</p>
      <ol className="mt-6 flex flex-col gap-3">
        {BASELINE_STEPS.map((step) => {
          const state = steps.find((s) => s.step === step)?.state ?? "waiting";
          return (
            <li
              key={step}
              className="flex items-center justify-between gap-4 rounded-xl border border-neutral-200 px-4 py-3"
            >
              <span className="font-semibold text-navy-900">
                {t(`steps.${step}`)}
              </span>
              <span
                className={`text-sm ${
                  state === "done"
                    ? "text-good-700"
                    : state === "failed"
                      ? "text-bad-700"
                      : "text-slate-500"
                }`}
              >
                {state === "running" ? (
                  <span
                    aria-hidden="true"
                    className="mr-2 inline-block size-2 rounded-full bg-orange-500 motion-safe:animate-pulse"
                  />
                ) : null}
                {t(`stepState.${state}`)}
              </span>
            </li>
          );
        })}
      </ol>
      <a href="" className={`${buttonClass("secondary")} mt-6`}>
        {t("refresh")}
      </a>
    </Card>
  );
}

const STATUS_CLASS: Record<BaselineCheck["status"], string> = {
  pass: "bg-good/10 text-good-700",
  needs_work: "bg-orange-100 text-orange-700",
  not_checked: "bg-neutral-200 text-slate-500",
};

export type CheckoutView = {
  enabled: boolean;
  purchase: "none" | "pending" | "paid" | "failed" | "refunded";
  /** "slow": back from Stripe, but its confirmation hasn't arrived after a few minutes. */
  returned: "success" | "slow" | "cancelled" | "error" | null;
  action: (formData: FormData) => Promise<void>;
  /** The report request the purchase is for (posted with the form). */
  reportRequestId: string;
};

export async function BaselineResults({
  locale,
  report,
  categoryLabel,
  price,
  checkout,
}: {
  locale: Locale;
  report: BaselineReport;
  categoryLabel: string;
  price: string;
  /** Null in the printed PDF: no buttons, just the price. */
  checkout: CheckoutView | null;
}) {
  const [t, format] = await Promise.all([
    getTranslations({ locale, namespace: "baseline" }),
    getFormatter({ locale }),
  ]);
  const { business, checks, ai } = report;
  const count = (s: BaselineCheck["status"]) =>
    checks.filter((c) => c.status === s).length;
  const regionName =
    US_STATES.find((s) => s.code === business.region)?.name ?? business.region;

  return (
    <div className="mt-6 flex flex-col gap-6">
      <Card className="motion-rise p-6 sm:p-10">
        {report.dataMode === "fixture" ? (
          <p className="mb-4 inline-block rounded-sm bg-ivory-500 px-3 py-1 text-sm font-semibold text-navy-900">
            {t("exampleData")}
          </p>
        ) : null}
        <p className="text-sm font-semibold text-orange-700">
          {t("resultsLabel")}
        </p>
        <h1 className={`mt-2 ${heading}`}>
          {t("resultsTitle", { business: business.name })}
        </h1>
        <p className="mt-2 text-slate-500">
          {t("resultsMeta", {
            category: categoryLabel,
            city: business.city,
            region: regionName,
            date: format.dateTime(
              new Date(report.generatedAt),
              reportTimeFormat(business.region),
            ),
          })}
        </p>
        <p className="mt-5 text-lg font-semibold text-navy-900">
          {t("summary", {
            pass: count("pass"),
            checked: checks.length - count("not_checked"),
            needsWork: count("needs_work"),
            notChecked: count("not_checked"),
          })}
        </p>
      </Card>

      <BaselineChecklist locale={locale} report={report} />

      <Card className="p-6 sm:p-10">
        <h2 className="font-display text-xl font-extrabold text-navy-900">
          {t("aiTitle")}
        </h2>
        <p className="mt-1 text-slate-500">{t("aiIntro")}</p>
        {ai[0] ? (
          <p className="mt-4 rounded-xl bg-neutral-100 p-4 text-navy-900">
            <span className="block text-sm font-semibold text-slate-500">
              {t("aiQuestion")}
            </span>
            {ai[0].question}
          </p>
        ) : null}
        <ul className="mt-4 flex flex-col gap-3">
          {ai.map((a) => (
            <li
              key={a.surface}
              className="rounded-xl border border-neutral-200 p-4"
            >
              <span className="font-semibold text-navy-900">
                {t(`surfaces.${a.surface}`)}
              </span>
              <p
                className={`mt-2 ${
                  a.named === true
                    ? "text-good-700"
                    : a.named === false
                      ? "text-bad-700"
                      : "text-slate-500"
                }`}
              >
                {a.named === null
                  ? t("aiUnavailable", {
                      reason: t(
                        `reasons.${a.unavailableReason ?? "provider_error"}`,
                      ),
                    })
                  : a.named
                    ? t("aiNamed")
                    : t("aiNotNamed")}
              </p>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        id="full-report"
        className="scroll-mt-6 border-orange-500 p-6 sm:p-10"
      >
        <h2 className="font-display text-xl font-extrabold text-navy-900">
          {t("fullTitle")}
        </h2>
        <p className="mt-1 text-slate-500">{t("fullIntro")}</p>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-navy-900">
          {(["item1", "item2", "item3", "item4"] as const).map((k) => (
            <li key={k}>{t(`fullItems.${k}`)}</li>
          ))}
        </ul>
        <FullReportAction locale={locale} price={price} checkout={checkout} />
      </Card>

      <p className="text-sm text-slate-500">{t("disclaimer")}</p>
    </div>
  );
}

/** The free checklist card (also shown inside the deep report, from its rerun). */
export async function BaselineChecklist({
  locale,
  report,
}: {
  locale: Locale;
  report: BaselineReport;
}) {
  const [t, format] = await Promise.all([
    getTranslations({ locale, namespace: "baseline" }),
    getFormatter({ locale }),
  ]);
  const { business, checks } = report;
  const detail = (c: BaselineCheck) => {
    if (c.status === "not_checked")
      return t(`reasons.${c.unavailableReason ?? "provider_error"}`);
    const value =
      c.id === "google_rating" && typeof c.value === "number"
        ? format.number(c.value, { maximumFractionDigits: 1 })
        : typeof c.value === "number"
          ? format.number(c.value)
          : "";
    const min =
      c.id === "google_rating"
        ? format.number(GUIDANCE.minRating, { minimumFractionDigits: 1 })
        : String(GUIDANCE.minReviews);
    return t(`checks.${c.id}.${c.status}`, { value, min, city: business.city });
  };
  const groups = (["google_places", "business_website"] as const).map(
    (source) => ({
      source,
      items: checks.filter((c) => c.source === source),
    }),
  );
  return (
    <Card className="p-6 sm:p-10">
      <h2 className="font-display text-xl font-extrabold text-navy-900">
        {t("checksTitle")}
      </h2>
      <p className="mt-1 text-slate-500">{t("checksIntro")}</p>
      {groups.map((g) => (
        <section key={g.source} className="mt-6">
          <h3 className="text-sm font-semibold tracking-wide text-slate-500 uppercase">
            {t(`groups.${g.source}`)}
          </h3>
          <ul className="mt-3 flex flex-col gap-3">
            {g.items.map((c) => (
              <li
                key={c.id}
                className="rounded-xl border border-neutral-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-navy-900">
                    {t(`checks.${c.id}.title`)}
                  </span>
                  <span
                    className={`rounded-full px-3 py-0.5 text-sm font-semibold ${STATUS_CLASS[c.status]}`}
                  >
                    {t(`status.${c.status}`)}
                  </span>
                </div>
                <p className="mt-2 text-slate-500">{detail(c)}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Card>
  );
}

export async function BaselineFailed({ locale }: { locale: Locale }) {
  const t = await getTranslations({ locale, namespace: "baseline" });
  return (
    <Card className="motion-rise mt-6 p-6 sm:p-10">
      <h1 className={heading}>{t("failedTitle")}</h1>
      <p className="mt-4 text-lg text-slate-500">{t("failedBody")}</p>
    </Card>
  );
}

/**
 * The buy button, or the purchase state. Only the verified webhook changes the state; the
 * "?checkout=success" return only switches on the waiting message.
 */
async function FullReportAction({
  locale,
  price,
  checkout,
}: {
  locale: Locale;
  price: string;
  checkout: CheckoutView | null;
}) {
  const t = await getTranslations({ locale, namespace: "baseline.checkout" });
  if (!checkout)
    return (
      <p className="mt-5 text-lg font-semibold text-navy-900">
        {t("price", { price })}
      </p>
    );
  const { purchase, returned } = checkout;
  if (purchase === "paid")
    return (
      <div className="mt-5 rounded-xl bg-good/10 p-4" role="status">
        <p className="font-semibold text-good-700">{t("paidTitle")}</p>
        <p className="mt-1 text-navy-900">{t("paidBody")}</p>
      </div>
    );
  if (purchase === "refunded")
    return <p className="mt-5 text-slate-500">{t("refunded")}</p>;
  if (returned === "slow")
    return (
      <div className="mt-5 rounded-xl bg-neutral-100 p-4" role="status">
        <p className="font-semibold text-navy-900">{t("slowTitle")}</p>
        <p className="mt-1 text-slate-500">{t("slowBody")}</p>
      </div>
    );
  if (returned === "success")
    return (
      <div
        className="mt-5 rounded-xl bg-neutral-100 p-4"
        role="status"
        aria-live="polite"
      >
        <meta httpEquiv="refresh" content="3" />
        <p className="font-semibold text-navy-900">{t("confirmingTitle")}</p>
        <p className="mt-1 text-slate-500">{t("confirmingBody")}</p>
      </div>
    );
  if (!checkout.enabled)
    return (
      <>
        <p className="mt-5 text-lg font-semibold text-navy-900">
          {t("price", { price })}
        </p>
        <p className="mt-1 text-sm text-slate-500">{t("comingSoon")}</p>
      </>
    );
  const notice =
    purchase === "failed"
      ? t("failed")
      : returned === "cancelled"
        ? t("cancelled")
        : returned === "error"
          ? t("error")
          : null;
  return (
    <form action={checkout.action} className="mt-5">
      <input type="hidden" name={LOCALE_FIELD} value={locale} />
      <input type="hidden" name="report" value={checkout.reportRequestId} />
      {notice ? (
        <p
          className="mb-3 rounded-xl bg-neutral-100 p-3 text-navy-900"
          role="status"
        >
          {notice}
        </p>
      ) : null}
      <button
        type="submit"
        className={`${buttonClass("primary")} w-full sm:w-auto`}
      >
        {t("button", { price })}
      </button>
      <p className="mt-2 text-sm text-slate-500">{t("secureNote")}</p>
    </form>
  );
}
