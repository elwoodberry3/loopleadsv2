import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Card } from "@/components/ui/card";
import { SiteHeader } from "@/components/ui/site-header";
import type { Locale } from "@/contracts/locale";
import type { Rate } from "@/use-cases/admin/measures";
import { Link } from "@/i18n/navigation";
import {
  getMeasures,
  isOwner,
  MEASURE_WINDOWS,
  type MeasureWindow,
} from "@/use-cases/admin/measures";
import { requireAccount } from "@/use-cases/accounts/require-account";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, isLocaleAvailable } from "@/use-cases/locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.measures");
  return { title: t("metaTitle"), robots: { index: false } };
}

const RATES = [
  "accountCreation",
  "freeCompletion",
  "freeToPaid",
  "paymentSuccess",
  "paidFulfilment",
  "notificationSuccess",
  "retrieval",
  "pdfDownload",
] as const;

/**
 * The owner's Measures page (S8, change request §17.2): counts of the §17.1 events and
 * the leadership rates, from app.event_measures (counts only, no customer data).
 */
export default async function MeasuresPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/measures">) {
  const locale = (await params).locale as Locale;
  if (!isFunnelEnabled() || !isLocaleAvailable(locale)) notFound();
  await connection();
  const account = await requireAccount(locale, "/account");
  if (!isOwner(account)) notFound();
  const asked = Number((await searchParams).days);
  const days: MeasureWindow = MEASURE_WINDOWS.includes(asked as MeasureWindow)
    ? (asked as MeasureWindow)
    : 30;
  const [t, format, m] = await Promise.all([
    getTranslations({ locale, namespace: "admin.measures" }),
    getFormatter({ locale }),
    getMeasures(days),
  ]);
  const pct = (r: Rate) =>
    r.value === null
      ? t("noData")
      : format.number(r.value, { style: "percent", maximumFractionDigits: 1 });
  const seconds = (s: number | null) =>
    s === null
      ? t("noData")
      : s < 120
        ? t("seconds", { n: Math.round(s) })
        : t("minutes", {
            n: format.number(s / 60, { maximumFractionDigits: 1 }),
          });
  return (
    <>
      <SiteHeader path="/admin/measures" locales={availableLocales()} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-20 sm:px-6">
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-navy-900">
          {t("title")}
        </h1>
        <p className="mt-1 text-slate-500">
          {t("window", {
            from: format.dateTime(m.from, { dateStyle: "medium" }),
            to: format.dateTime(m.to, { dateStyle: "medium" }),
          })}
        </p>
        <nav aria-label={t("windowLabel")} className="mt-4 flex gap-2">
          {MEASURE_WINDOWS.map((d) => (
            <Link
              key={d}
              href={`/admin/measures?days=${d}`}
              aria-current={d === days ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full px-4 font-semibold ${
                d === days
                  ? "bg-navy-900 text-neutral-0"
                  : "border border-neutral-200 bg-neutral-0 text-navy-900"
              }`}
            >
              {t("days", { n: d })}
            </Link>
          ))}
        </nav>

        <h2 className="mt-10 font-display text-xl font-extrabold text-navy-900">
          {t("ratesTitle")}
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {RATES.map((key) => (
            <Card key={key} className="p-5">
              <dt className="text-sm text-slate-500">{t(`rates.${key}`)}</dt>
              <dd className="mt-1 font-display text-3xl font-extrabold text-navy-900">
                {pct(m.rates[key])}
              </dd>
              <dd className="text-sm text-slate-500">
                {t("ofTotal", {
                  numerator: format.number(m.rates[key].numerator),
                  denominator: format.number(m.rates[key].denominator),
                })}
              </dd>
            </Card>
          ))}
        </dl>

        <h2 className="mt-10 font-display text-xl font-extrabold text-navy-900">
          {t("latencyTitle")}
        </h2>
        <table className="mt-4 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-neutral-200 text-sm text-slate-500">
              <th scope="col" className="py-2 pr-4">
                {t("kind")}
              </th>
              <th scope="col" className="py-2 pr-4">
                {t("reports")}
              </th>
              <th scope="col" className="py-2 pr-4">
                {t("p50")}
              </th>
              <th scope="col" className="py-2">
                {t("p90")}
              </th>
            </tr>
          </thead>
          <tbody>
            {(["free", "full"] as const).map((kind) => {
              const l = m.latency.find((x) => x.kind === kind);
              return (
                <tr key={kind} className="border-b border-neutral-200">
                  <th
                    scope="row"
                    className="py-2 pr-4 font-semibold text-navy-900"
                  >
                    {t(`kinds.${kind}`)}
                  </th>
                  <td className="py-2 pr-4">
                    {format.number(l?.reports ?? 0)}
                  </td>
                  <td className="py-2 pr-4">
                    {seconds(l?.p50Seconds ?? null)}
                  </td>
                  <td className="py-2">{seconds(l?.p90Seconds ?? null)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <h2 className="mt-10 font-display text-xl font-extrabold text-navy-900">
          {t("countsTitle")}
        </h2>
        <table className="mt-4 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-neutral-200 text-sm text-slate-500">
              <th scope="col" className="py-2 pr-4">
                {t("event")}
              </th>
              <th scope="col" className="py-2">
                {t("count")}
              </th>
            </tr>
          </thead>
          <tbody>
            {m.counts.map((c) => (
              <tr key={c.name} className="border-b border-neutral-200">
                <th
                  scope="row"
                  className="py-2 pr-4 font-mono text-sm font-normal text-navy-900"
                >
                  {c.name}
                </th>
                <td className="py-2">{format.number(c.events)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-6 text-sm text-slate-500">{t("note")}</p>
      </main>
    </>
  );
}
