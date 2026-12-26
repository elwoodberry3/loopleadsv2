import type {
  BaselineReport,
  UnavailableReason,
} from "@/contracts/baseline-report";
import {
  CATEGORY_CHECK_IDS,
  DEEP_METHODOLOGY,
  DEEP_QUESTION_VERSION,
  DEEP_SCHEMA_VERSION,
  DEEP_SURFACES,
  LISTING_SITES,
  QUESTION_STYLES,
  deepReportSchema,
  type DeepAction,
  type DeepCategoryCheck,
  type DeepReport,
  type DeepSurface,
  type QuestionStyle,
} from "@/contracts/deep-report";
import { answerNamesBusiness, normalizeName } from "@/domain/baseline/build";

/** A business from the Google results for the service and city, in Google's order. */
export type Candidate = {
  placeId: string;
  name: string;
  rating: number | null;
  reviews: number | null;
  website: string | null;
  rank: number;
  /** Street and city from Google, to tell same-name listings apart (absent in old plans). */
  area?: string | null;
};

/**
 * Which candidates an answer names, one per business name. Google sometimes lists two
 * businesses with the same name; the one whose website the answer carries gets the credit,
 * otherwise the higher-ranked one.
 */
export function namedCandidates(
  answer: { text: string; citations: readonly string[] },
  candidates: readonly Candidate[],
  self: { name: string; website: string | null },
  places: readonly string[] = [],
): string[] {
  const selfName = normalizeName(self.name);
  const byName = new Map<string, Candidate[]>();
  for (const c of candidates) {
    const key = normalizeName(c.name);
    if (!key || key === selfName) continue;
    byName.set(key, [...(byName.get(key) ?? []), c]);
  }
  const ids: string[] = [];
  for (const group of byName.values()) {
    const named = group.filter((c) =>
      answerNamesBusiness(answer, { name: c.name, website: c.website }, places),
    );
    if (!named.length) continue;
    const bySite = named.find((c) => carriesSite(answer, c.website));
    ids.push((bySite ?? named[0]!).placeId);
  }
  return ids;
}

/** The answer mentions or cites the business's website. */
function carriesSite(
  answer: { text: string; citations: readonly string[] },
  website: string | null,
): boolean {
  const host = siteHost(website);
  if (!host) return false;
  return (
    answer.text.toLowerCase().includes(host) ||
    answer.citations.some((c) => siteHost(c) === host)
  );
}

function siteHost(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

export type AnswerRow = {
  questionId: string;
  style: QuestionStyle;
  question: string;
  surface: DeepSurface;
  run: number;
  status: "pending" | "ok" | "failed" | "skipped";
  namedSelf: boolean | null;
  named: string[];
  citations: string[];
  model: string | null;
  errorCode: string | null;
};

export type StandingPlan =
  | {
      status: "ok";
      query: string;
      self: {
        found: boolean;
        rating: number | null;
        reviews: number | null;
        rank: number | null;
      };
    }
  | { status: "unavailable"; reason: UnavailableReason };

export type DeepBuildInput = {
  business: {
    name: string;
    city: string;
    region: string;
    categorySlug: string;
  };
  dataMode: "fixture" | "live";
  observedAt: Date;
  budget: { ceilingUsd: number; spentUsd: number; stoppedEarly: boolean };
  baseline: BaselineReport;
  candidates: Candidate[];
  standing: StandingPlan;
  site:
    | { status: "ok"; text: string }
    | { status: "unavailable"; reason: UnavailableReason };
  expectedServices: string[];
  serviceCities: string[];
  emergencyCategory: boolean;
  /**
   * Emergency and licence checks apply: tuned home-service trades only. Any other Google
   * category reports them as not applicable (LL-CR-2026-1226-001). Defaults to true.
   */
  tradeChecks?: boolean;
  answers: AnswerRow[];
  /** What the customer told us about other listings (S6); absent sites are "not provided". */
  listings?: {
    site: (typeof LISTING_SITES)[number];
    status: "listed" | "not_listed" | "unsure";
    url: string | null;
  }[];
};

const has = (text: string, phrase: string) =>
  ` ${normalizeName(text)} `.includes(` ${normalizeName(phrase)} `);

/** Category checks on the home page (OBSERVED), or not checked with the site's reason. */
export function categoryChecks(input: DeepBuildInput): DeepCategoryCheck[] {
  const at = input.observedAt.toISOString();
  const cities = [input.business.city, ...input.serviceCities]
    .map((c) => c.trim())
    .filter(Boolean)
    .filter(
      (c, i, all) =>
        all.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i,
    )
    .slice(0, 6);
  const expected: Record<(typeof CATEGORY_CHECK_IDS)[number], string[]> = {
    core_services_named: input.expectedServices.slice(0, 6),
    emergency_service_named: ["emergency", "24/7", "same-day"],
    service_cities_named: cities,
    license_shown: ["license number"],
  };
  const tradeOnly = (id: string) =>
    !(input.tradeChecks ?? true) &&
    (id === "emergency_service_named" || id === "license_shown");
  if (input.site.status !== "ok") {
    const reason = input.site.reason;
    return CATEGORY_CHECK_IDS.map((id) => ({
      id,
      status: "not_checked",
      found: null,
      expected: expected[id],
      evidence: "UNAVAILABLE",
      unavailableReason: tradeOnly(id) ? "not_applicable" : reason,
      source: "business_website",
      observedAt: at,
    }));
  }
  const text = input.site.text;
  const services = expected.core_services_named.filter((s) => has(text, s));
  const emergency = [
    /\bemergency\b/i.test(text) ? "emergency" : null,
    /\b24\s*\/\s*7\b|\b24 hours?\b/i.test(text) ? "24/7" : null,
    /\bsame[- ]day\b/i.test(text) ? "same-day" : null,
  ].filter((v): v is string => v !== null);
  const foundCities = cities.filter((c) => has(text, c));
  const license = text.match(
    /\blicen[sc]e\s*(?:#|no\.?|number)?\s*:?\s*([A-Z0-9][A-Z0-9-]{3,})/i,
  );
  const make = (
    id: (typeof CATEGORY_CHECK_IDS)[number],
    found: string[],
    pass: boolean,
  ): DeepCategoryCheck => ({
    id,
    status: pass ? "pass" : "needs_work",
    found,
    expected: expected[id],
    evidence: "OBSERVED",
    source: "business_website",
    observedAt: at,
  });
  const notApplicable = (
    id: (typeof CATEGORY_CHECK_IDS)[number],
  ): DeepCategoryCheck => ({
    id,
    status: "not_checked",
    found: null,
    expected: expected[id],
    evidence: "UNAVAILABLE",
    unavailableReason: "not_applicable",
    source: "business_website",
    observedAt: at,
  });
  const trade = input.tradeChecks ?? true;
  return [
    make(
      "core_services_named",
      services,
      services.length >= Math.min(2, expected.core_services_named.length),
    ),
    trade
      ? make("emergency_service_named", emergency, emergency.length > 0)
      : notApplicable("emergency_service_named"),
    make(
      "service_cities_named",
      foundCities,
      foundCities.length === cities.length,
    ),
    trade
      ? make("license_shown", license ? [license[1]!] : [], license !== null)
      : notApplicable("license_shown"),
  ];
}

const checkStatus = (b: BaselineReport, id: string) =>
  b.checks.find((c) => c.id === id)?.status ?? "not_checked";

/**
 * The action plan (S4 spec): fixed, versioned rules, each tied to an observed finding. At
 * most 8 steps, in this priority order. Nothing here is AI-written.
 */
export function deepActions(
  report: Omit<DeepReport, "actions">,
  input: Pick<DeepBuildInput, "emergencyCategory">,
): DeepAction[] {
  const out: DeepAction[] = [];
  const add = (id: DeepAction["id"], basis: string, detail: string[] = []) =>
    out.push({ id, basis, detail: detail.slice(0, 5) });
  const b = report.baseline;
  const cc = (id: string) => report.categoryChecks.find((c) => c.id === id)!;
  const style = (s: QuestionStyle) => {
    const rows = report.styles.find((r) => r.style === s)!.results;
    const answered = rows.reduce((t, r) => t + r.answered, 0);
    const named = rows.reduce((t, r) => t + r.named, 0);
    return { answered, named };
  };

  if (
    report.overall.answered >= 10 &&
    report.overall.named / report.overall.answered < 0.1
  )
    add("build_ai_visibility", "overall");
  const selfReviews =
    report.googleStanding.status === "ok"
      ? report.googleStanding.self.reviews
      : null;
  const topReviews = report.competitors[0]?.reviews ?? null;
  if (
    checkStatus(b, "google_review_count") === "needs_work" ||
    (selfReviews !== null &&
      topReviews !== null &&
      topReviews >= 2 * Math.max(selfReviews, 1))
  )
    add(
      "get_more_reviews",
      checkStatus(b, "google_review_count") === "needs_work"
        ? "google_review_count"
        : "competitor_reviews",
    );
  if (checkStatus(b, "google_rating") === "needs_work")
    add("improve_rating", "google_rating");
  if (checkStatus(b, "google_website_listed") === "needs_work")
    add("add_website_to_google", "google_website_listed");
  if (checkStatus(b, "website_phone_matches_google") === "needs_work")
    add("match_phone", "website_phone_matches_google");
  const emergency = style("emergency");
  if (
    input.emergencyCategory &&
    (cc("emergency_service_named").status === "needs_work" ||
      (emergency.answered >= 6 && emergency.named / emergency.answered < 0.1))
  )
    add(
      "add_emergency_page",
      cc("emergency_service_named").status === "needs_work"
        ? "emergency_service_named"
        : "emergency_style",
    );
  const services = cc("core_services_named");
  if (services.status === "needs_work")
    add(
      "add_service_pages",
      "core_services_named",
      // The same services the website check lists as missing (an action names up to 5).
      services.expected
        .filter((s) => !(services.found ?? []).includes(s))
        .slice(0, 5),
    );
  const cities = cc("service_cities_named");
  if (
    cities.status === "needs_work" ||
    checkStatus(b, "website_mentions_city") === "needs_work"
  )
    add(
      "name_service_cities",
      "service_cities_named",
      cities.expected
        .filter((c) => !(cities.found ?? []).includes(c))
        .slice(0, 3),
    );
  if (checkStatus(b, "website_local_business_markup") === "needs_work")
    add("add_business_markup", "website_local_business_markup");
  if (checkStatus(b, "website_allows_ai_crawlers") === "needs_work")
    add("allow_crawlers", "website_allows_ai_crawlers");
  if (checkStatus(b, "website_sitemap") === "needs_work")
    add("add_sitemap", "website_sitemap");
  if (cc("license_shown").status === "needs_work")
    add("show_license", "license_shown");
  const missing = report.listings.others
    .filter((l) => l.status === "not_listed")
    .map((l) => l.site);
  if (missing.length) add("claim_listings", "listings", missing);
  return out.slice(0, 8);
}

const reasonFor = (code: string | null): UnavailableReason =>
  code === "budget_reached"
    ? "budget_reached"
    : code === "quota"
      ? "quota_exceeded"
      : code === "not_configured"
        ? "not_configured"
        : "provider_error";

/** Assembles the immutable deep report from the plan and the stored answers. */
export function buildDeepReport(input: DeepBuildInput): DeepReport {
  const at = input.observedAt.toISOString();
  const answers = input.answers.filter((a) => a.status !== "pending");
  const ok = answers.filter((a) => a.status === "ok");
  const byId = new Map(input.candidates.map((c) => [c.placeId, c]));

  const share = (rows: AnswerRow[]) => ({
    answered: rows.filter((r) => r.status === "ok").length,
    named: rows.filter((r) => r.status === "ok" && r.namedSelf === true).length,
  });

  const surfaces = DEEP_SURFACES.map((surface) => {
    const rows = input.answers.filter((a) => a.surface === surface);
    const models = rows.map((r) => r.model).filter((m): m is string => !!m);
    return {
      surface,
      model: models[0] ?? null,
      planned: rows.length,
      ...share(rows),
      failed: rows.filter((r) => r.status === "failed").length,
      skipped: rows.filter((r) => r.status === "skipped").length,
      evidence: "OBSERVED" as const,
      observedAt: at,
    };
  });

  const styles = QUESTION_STYLES.map((style) => ({
    style,
    results: DEEP_SURFACES.map((surface) => ({
      surface,
      ...share(
        answers.filter((a) => a.style === style && a.surface === surface),
      ),
    })),
  }));

  const competitors = input.candidates
    .map((c) => {
      const bySurface = DEEP_SURFACES.map((surface) => {
        const rows = ok.filter((a) => a.surface === surface);
        return {
          surface,
          answered: rows.length,
          named: rows.filter((a) => a.named.includes(c.placeId)).length,
        };
      });
      return {
        name: c.name,
        placeId: c.placeId,
        rating: c.rating,
        reviews: c.reviews,
        googleRank: c.rank,
        area: c.area ?? null,
        named: bySurface.reduce((t, s) => t + s.named, 0),
        answered: ok.length,
        bySurface,
        source: "google_places" as const,
        observedAt: at,
      };
    })
    .filter((c) => c.named > 0)
    .sort(
      (x, y) =>
        y.named - x.named || (x.googleRank ?? 99) - (y.googleRank ?? 99),
    )
    .slice(0, 10);

  const googleStanding: DeepReport["googleStanding"] =
    input.standing.status === "ok"
      ? {
          status: "ok",
          query: input.standing.query,
          self: input.standing.self,
          top: [...input.candidates]
            .sort((x, y) => x.rank - y.rank)
            .slice(0, 10)
            .map((c) => ({
              name: c.name,
              rating: c.rating,
              reviews: c.reviews,
              rank: c.rank,
              area: c.area ?? null,
            })),
          source: "google_places",
          observedAt: at,
        }
      : { status: "unavailable", reason: input.standing.reason };

  const questions = [
    ...new Map(input.answers.map((a) => [a.questionId, a])).values(),
  ];
  const appendix = questions.map((q) => ({
    questionId: q.questionId,
    style: q.style,
    question: q.question,
    answers: answers
      .filter((a) => a.questionId === q.questionId)
      .sort(
        (x, y) =>
          DEEP_SURFACES.indexOf(x.surface) - DEEP_SURFACES.indexOf(y.surface) ||
          x.run - y.run,
      )
      .map((a) => ({
        surface: a.surface,
        run: a.run,
        status: a.status as "ok" | "failed" | "skipped",
        namedSelf: a.status === "ok" ? a.namedSelf : null,
        namedBusinesses: a.named
          .map((id) => byId.get(id)?.name)
          .filter((n): n is string => !!n),
        citations: a.citations.slice(0, 5),
        model: a.model,
        ...(a.status !== "ok" && { unavailableReason: reasonFor(a.errorCode) }),
      })),
  }));

  const partial: Omit<DeepReport, "actions"> = {
    schemaVersion: DEEP_SCHEMA_VERSION,
    kind: "deep",
    dataMode: input.dataMode,
    methodologyVersion: DEEP_METHODOLOGY,
    questionVersion: DEEP_QUESTION_VERSION,
    generatedAt: at,
    business: input.business,
    budget: {
      ceilingUsd: input.budget.ceilingUsd,
      spentUsd: Math.round(input.budget.spentUsd * 100) / 100,
      stoppedEarly: input.budget.stoppedEarly,
    },
    overall: share(answers),
    surfaces,
    styles,
    competitors,
    googleStanding,
    categoryChecks: categoryChecks(input),
    listings: {
      others: LISTING_SITES.map((site) => {
        const told = input.listings?.find((l) => l.site === site);
        return told
          ? { site, status: told.status, url: told.url }
          : { site, status: "not_provided" as const, url: null };
      }),
    },
    baseline: input.baseline,
    appendix,
  };
  return deepReportSchema.parse({
    ...partial,
    actions: deepActions(partial, input),
  });
}
