import { normalizeName } from "@/contracts/business-name";
import { getFormatter, getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { DeepReport } from "@/contracts/deep-report";
import type { Locale } from "@/contracts/locale";
import { US_STATES } from "@/contracts/us-states";
import { reportTimeFormat } from "@/contracts/us-time-zones";
import { BaselineChecklist } from "./baseline";

const h1 =
  "font-display text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl";
const h2 = "font-display text-xl font-extrabold text-navy-900";
const th = "px-3 py-2 text-left text-sm font-semibold text-slate-500";
const td = "px-3 py-2 align-top text-navy-900";
const STATUS_CLASS = {
  pass: "bg-good/10 text-good-700",
  needs_work: "bg-orange-100 text-orange-700",
  not_checked: "bg-neutral-200 text-slate-500",
} as const;

/** The paid deep report (S4), rendered on the server from its immutable snapshot. */
export async function DeepReportBody({
  locale,
  report,
  categoryLabel,
  printed = false,
}: {
  locale: Locale;
  report: DeepReport;
  categoryLabel: string;
  /** In the PDF every question is shown open. */
  printed?: boolean;
}) {
  const [t, tb, format] = await Promise.all([
    getTranslations({ locale, namespace: "deep" }),
    getTranslations({ locale, namespace: "baseline" }),
    getFormatter({ locale }),
  ]);
  const { business } = report;
  const regionName =
    US_STATES.find((s) => s.code === business.region)?.name ?? business.region;
  const num = (n: number | null, digits = 0) =>
    n === null
      ? t("unknown")
      : format.number(n, { maximumFractionDigits: digits });
  const list = (items: readonly string[]) =>
    format.list(items, { type: "conjunction" });
  const reason = (r: string | undefined) =>
    tb(`reasons.${r ?? "provider_error"}`);

  return (
    <div className="mt-6 flex flex-col gap-6">
      <Card className="motion-rise p-6 sm:p-10">
        {report.dataMode === "fixture" ? (
          <p className="mb-4 inline-block rounded-sm bg-ivory-500 px-3 py-1 text-sm font-semibold text-navy-900">
            {tb("exampleData")}
          </p>
        ) : null}
        <p className="text-sm font-semibold text-orange-700">{t("label")}</p>
        <h1 className={`mt-2 ${h1}`}>
          {t("title", { business: business.name })}
        </h1>
        <p className="mt-2 text-slate-500">
          {t("meta", {
            category: categoryLabel,
            city: business.city,
            region: regionName,
            answered: report.overall.answered,
            date: format.dateTime(
              new Date(report.generatedAt),
              reportTimeFormat(business.region),
            ),
          })}
        </p>
        <h2 className={`mt-6 ${h2}`}>{t("summaryTitle")}</h2>
        <p className="mt-2 text-lg font-semibold text-navy-900">
          {report.overall.answered > 0
            ? t("overall", {
                named: report.overall.named,
                answered: report.overall.answered,
              })
            : t("overallNone")}
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {report.surfaces.map((s) => (
            <li key={s.surface} className="text-navy-900">
              <span className="font-semibold">
                {t(`surfaces.${s.surface}`)}
              </span>
              {": "}
              {s.answered > 0
                ? t("surfaceLine", { named: s.named, answered: s.answered })
                : t("surfaceNone")}
              {". "}
              <span className="text-slate-500">
                {t("surfaceGaps", { failed: s.failed, skipped: s.skipped })}
                {s.model ? ` ${t("model", { model: s.model })}` : ""}
              </span>
            </li>
          ))}
        </ul>
        {report.budget.stoppedEarly ? (
          <p className="mt-3 rounded-xl bg-neutral-100 p-3 text-navy-900">
            {t("stoppedEarly", {
              ceiling: format.number(report.budget.ceilingUsd),
            })}
          </p>
        ) : null}
        <p className="mt-4 text-sm text-slate-500">{t("apiNote")}</p>
      </Card>

      <Card className="p-6 sm:p-10">
        <h2 className={h2}>{t("actionsTitle")}</h2>
        <p className="mt-1 text-slate-500">{t("actionsIntro")}</p>
        <ol className="mt-4 flex list-decimal flex-col gap-3 pl-6">
          {report.actions.map((a) => (
            <li key={a.id} className="text-navy-900">
              <span className="font-semibold">
                {t(`actions.${a.id}.title`)}
              </span>
              <p className="text-slate-500">
                {t(`actions.${a.id}.body`, {
                  detail: list(
                    a.id === "claim_listings"
                      ? a.detail.map((site) =>
                          t.has(`listingSites.${site}`)
                            ? t(`listingSites.${site}`)
                            : site,
                        )
                      : a.detail,
                  ),
                })}
              </p>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="p-6 sm:p-10">
        <h2 className={h2}>{t("stylesTitle")}</h2>
        <p className="mt-1 text-slate-500">{t("stylesIntro")}</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[32rem] border-collapse">
            <thead>
              <tr className="border-b border-neutral-200">
                <th scope="col" className={th}>
                  {t("styleHeader")}
                </th>
                {report.surfaces.map((s) => (
                  <th key={s.surface} scope="col" className={th}>
                    {t(`surfaces.${s.surface}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.styles
                // A style with no questions (emergency, outside the tuned trades) is left out.
                .filter((row) =>
                  report.appendix.some((q) => q.style === row.style),
                )
                .map((row) => (
                  <tr key={row.style} className="border-b border-neutral-200">
                    <th scope="row" className={`${td} text-left font-semibold`}>
                      {t(`styles.${row.style}`)}
                    </th>
                    {row.results.map((r) => (
                      <td key={r.surface} className={td}>
                        {r.answered > 0
                          ? t("share", { named: r.named, answered: r.answered })
                          : t("noAnswers")}
                      </td>
                    ))}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-6 sm:p-10">
        <h2 className={h2}>{t("competitorsTitle")}</h2>
        <p className="mt-1 text-slate-500">{t("competitorsIntro")}</p>
        {report.competitors.length === 0 ? (
          <p className="mt-4 text-navy-900">{t("competitorsEmpty")}</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[32rem] border-collapse">
              <thead>
                <tr className="border-b border-neutral-200">
                  <th scope="col" className={th}>
                    {t("colBusiness")}
                  </th>
                  <th scope="col" className={th}>
                    {t("colNamed")}
                  </th>
                  <th scope="col" className={th}>
                    {t("colRating")}
                  </th>
                  <th scope="col" className={th}>
                    {t("colReviews")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.competitors.map((c) => (
                  <tr key={c.placeId} className="border-b border-neutral-200">
                    <th scope="row" className={`${td} text-left font-semibold`}>
                      <BusinessName
                        name={c.name}
                        area={c.area}
                        shared={sharedNames(report.competitors).has(c.name)}
                      />
                    </th>
                    <td className={td}>
                      {t("share", { named: c.named, answered: c.answered })}
                    </td>
                    <td className={td}>{num(c.rating, 1)}</td>
                    <td className={td}>{num(c.reviews)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-6 sm:p-10">
        <h2 className={h2}>{t("standingTitle")}</h2>
        {report.googleStanding.status === "ok" ? (
          <>
            <p className="mt-1 text-slate-500">
              {t("standingIntro", { query: report.googleStanding.query })}
            </p>
            <p className="mt-4 font-semibold text-navy-900">
              {t("standingSelf", {
                rank:
                  report.googleStanding.self.rank === null
                    ? "none"
                    : String(report.googleStanding.self.rank),
                rating: num(report.googleStanding.self.rating, 1),
                reviews: num(report.googleStanding.self.reviews),
              })}
            </p>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[28rem] border-collapse">
                <thead>
                  <tr className="border-b border-neutral-200">
                    <th scope="col" className={th}>
                      {t("colRank")}
                    </th>
                    <th scope="col" className={th}>
                      {t("colBusiness")}
                    </th>
                    <th scope="col" className={th}>
                      {t("colRating")}
                    </th>
                    <th scope="col" className={th}>
                      {t("colReviews")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {report.googleStanding.top.map((c) => (
                    <tr key={c.rank} className="border-b border-neutral-200">
                      <td className={td}>{c.rank}</td>
                      <th
                        scope="row"
                        className={`${td} text-left font-semibold`}
                      >
                        <BusinessName
                          name={c.name}
                          area={c.area}
                          shared={sharedNames(
                            report.googleStanding.status === "ok"
                              ? report.googleStanding.top
                              : [],
                          ).has(c.name)}
                        />
                      </th>
                      <td className={td}>{num(c.rating, 1)}</td>
                      <td className={td}>{num(c.reviews)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="mt-2 text-navy-900">
            {t("standingUnavailable", {
              reason: reason(report.googleStanding.reason),
            })}
          </p>
        )}
      </Card>

      <Card className="p-6 sm:p-10">
        <h2 className={h2}>{t("categoryTitle")}</h2>
        <p className="mt-1 text-slate-500">{t("categoryIntro")}</p>
        <ul className="mt-4 flex flex-col gap-3">
          {report.categoryChecks
            // Trade-only checks (emergency, licence) don't apply to other categories.
            .filter((c) => c.unavailableReason !== "not_applicable")
            .map((c) => {
              const missing = c.expected.filter(
                (e) => !(c.found ?? []).includes(e),
              );
              return (
                <li
                  key={c.id}
                  className="rounded-xl border border-neutral-200 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-navy-900">
                      {t(`categoryChecks.${c.id}.title`)}
                    </span>
                    <span
                      className={`rounded-full px-3 py-0.5 text-sm font-semibold ${STATUS_CLASS[c.status]}`}
                    >
                      {tb(`status.${c.status}`)}
                    </span>
                  </div>
                  <p className="mt-2 text-slate-500">
                    {c.status === "not_checked"
                      ? reason(c.unavailableReason)
                      : t(`categoryChecks.${c.id}.${c.status}`, {
                          found: list(c.found ?? []),
                          missing: list(missing),
                        })}
                  </p>
                </li>
              );
            })}
        </ul>
      </Card>

      <Card className="p-6 sm:p-10">
        <h2 className={h2}>{t("listingsTitle")}</h2>
        <p className="mt-1 text-slate-500">{t("listingsIntro")}</p>
        <ul className="mt-4 flex flex-col gap-2">
          {report.listings.others.map((l) => (
            <li
              key={l.site}
              className="flex justify-between gap-3 text-navy-900"
            >
              <span>{t(`listingSites.${l.site}`)}</span>
              <span className="text-right text-slate-500">
                {l.status === "not_provided"
                  ? t("notProvided")
                  : t("youToldUs", {
                      status: t(`listingStatus.${l.status}`),
                    })}
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <BaselineChecklist locale={locale} report={report.baseline} />

      <Card className="p-6 sm:p-10">
        <h2 className={h2}>{t("appendixTitle")}</h2>
        <p className="mt-1 text-slate-500">{t("appendixIntro")}</p>
        <ul className="mt-4 flex flex-col gap-2">
          {report.appendix.map((q) => (
            <li
              key={q.questionId}
              className="rounded-xl border border-neutral-200 p-3"
            >
              <details className="group" open={printed}>
                <summary className="cursor-pointer font-semibold text-navy-900">
                  {q.question}{" "}
                  <span className="font-normal text-slate-500">
                    ({t(`styles.${q.style}`)})
                  </span>
                </summary>
                <ul className="mt-3 flex flex-col gap-2 text-sm">
                  {report.surfaces.map(({ surface }) => {
                    const rows = q.answers.filter((a) => a.surface === surface);
                    if (!rows.length) return null;
                    const ok = rows.filter((a) => a.status === "ok");
                    const names = [
                      ...new Set(ok.flatMap((a) => a.namedBusinesses)),
                    ];
                    const sources = [
                      ...new Set(ok.flatMap((a) => a.citations.map(host))),
                    ].slice(0, 5);
                    const missing = rows.filter((a) => a.status !== "ok");
                    return (
                      <li key={surface} className="text-navy-900">
                        <span className="font-semibold">
                          {t(`surfaces.${surface}`)}:
                        </span>{" "}
                        {t("appendixRuns", {
                          named: ok.filter((a) => a.namedSelf).length,
                          answered: ok.length,
                        })}
                        {missing.length ? (
                          <span className="text-slate-500">
                            {" "}
                            {t("appendixMissing", {
                              count: missing.length,
                              reason: reason(missing[0]!.unavailableReason),
                            })}
                          </span>
                        ) : null}
                        {names.length ? (
                          <span className="block text-slate-500">
                            {t("alsoNamed", { names: list(names) })}
                          </span>
                        ) : null}
                        {sources.length ? (
                          <span className="block break-all text-slate-500">
                            {t("sources", { sources: sources.join(", ") })}
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      </Card>

      <p className="text-sm text-slate-500">{tb("disclaimer")}</p>
    </div>
  );
}

/** Cited sources shown by site name only (no tracking parameters, no long URLs). */
function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url.slice(0, 60);
  }
}

/** Where the paid deep report stands while it is not ready yet (S4). */
export async function DeepStatus({
  locale,
  state,
}: {
  locale: Locale;
  state: {
    state: "waiting" | "running" | "failed" | "refunded";
    done: number;
    total: number;
  };
}) {
  const t = await getTranslations({ locale, namespace: "deep.status" });
  const title =
    state.state === "refunded"
      ? t("refundedTitle")
      : state.state === "failed"
        ? t("failedTitle")
        : state.state === "waiting"
          ? t("waitingTitle")
          : t("runningTitle");
  const body =
    state.state === "refunded"
      ? t("refundedBody")
      : state.state === "failed"
        ? t("failedBody")
        : state.state === "waiting"
          ? t("waitingBody")
          : state.total === 0
            ? t("planning")
            : t("runningBody", { done: state.done, total: state.total });
  return (
    <Card
      className="mt-6 border-orange-500 p-6"
      role="status"
      aria-live="polite"
    >
      <h2 className={h2}>{title}</h2>
      <p className="mt-2 text-navy-900">{body}</p>
      {state.state === "running" ? (
        <a href="" className={`mt-4 ${buttonClass("secondary")}`}>
          {t("refresh")}
        </a>
      ) : null}
    </Card>
  );
}

/**
 * Names in a table that another row shares once "LLC", "Inc" and punctuation are set aside
 * ("Supreme Electric" and "Supreme Electric LLC"): the same key matching uses.
 */
function sharedNames(rows: readonly { name: string }[]): Set<string> {
  const count = new Map<string, number>();
  for (const r of rows) {
    const key = normalizeName(r.name);
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  return new Set(
    rows
      .filter((r) => (count.get(normalizeName(r.name)) ?? 0) > 1)
      .map((r) => r.name),
  );
}

/** A business name, with its street and city underneath when another row has the same name. */
function BusinessName({
  name,
  area,
  shared,
}: {
  name: string;
  area: string | null | undefined;
  shared: boolean;
}) {
  return (
    <>
      {name}
      {shared && area ? (
        <span className="block text-sm font-normal text-slate-500">{area}</span>
      ) : null}
    </>
  );
}
