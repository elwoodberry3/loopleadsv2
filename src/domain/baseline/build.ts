import { normalizeName } from "@/contracts/business-name";
import { isGenericName } from "@/domain/report/generic-name";
import {
  GUIDANCE,
  BASELINE_METHODOLOGY,
  BASELINE_SCHEMA_VERSION,
  baselineReportSchema,
  type AiResult,
  type AiSurface,
  type BaselineCheck,
  type BaselineCheckId,
  type BaselineReport,
  type UnavailableReason,
} from "@/contracts/baseline-report";

/** Pure: turns observed facts into the free baseline report. No I/O. */

export type PlacesFacts =
  | {
      status: "found";
      place: {
        name: string;
        rating: number | null;
        reviews: number | null;
        phone: string | null;
        website: string | null;
        hasHours: boolean;
      };
    }
  | { status: "not_found" }
  | { status: "error"; reason: UnavailableReason };

export type WebsiteFacts =
  | {
      status: "ok";
      text: string;
      hasLocalBusinessMarkup: boolean;
      /** null when robots.txt could not be read. */
      allowsAiCrawlers: boolean | null;
      sitemap: boolean | null;
    }
  | { status: "no_website" }
  /** definite: the site itself failed (no such domain, page gone), not our access. */
  | { status: "unreachable"; definite: boolean };

export type AiAnswer = {
  surface: AiSurface;
  question: string;
  model: string | null;
} & (
  | { ok: true; text: string; citations: string[] }
  | { ok: false; reason: UnavailableReason }
);

export { normalizeName };

const digits = (s: string) => s.replace(/\D/g, "");
const lastTen = (s: string) => digits(s).slice(-10);

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Whether an AI answer names the business: its normalized name as whole words in the text,
 * or its website's host in the text or citations. Short one-word names never match on
 * name alone (too likely to be a common word).
 */
export function answerNamesBusiness(
  answer: { text: string; citations: readonly string[] },
  business: { name: string; website: string | null },
  /** Cities and state of the report: a generic name ("Plumbing Repair Austin TX") needs
   * its website in the answer to count (isGenericName). */
  places: readonly string[] = [],
): boolean {
  const name = normalizeName(business.name);
  const text = ` ${normalizeName(answer.text)} `;
  if (
    (name.includes(" ") || name.length >= 6) &&
    !isGenericName(name, places) &&
    text.includes(` ${name} `)
  )
    return true;
  const host = hostOf(business.website);
  if (!host) return false;
  if (answer.text.toLowerCase().includes(host)) return true;
  return answer.citations.some((c) => hostOf(c) === host);
}

type Observed = number | boolean | string;

function check(
  id: BaselineCheckId,
  source: BaselineCheck["source"],
  at: string,
  value: Observed | null,
  passes: (v: Observed) => boolean,
  reason: UnavailableReason,
): BaselineCheck {
  if (value === null)
    return {
      id,
      source,
      observedAt: at,
      value: null,
      evidence: "UNAVAILABLE",
      unavailableReason: reason,
      status: "not_checked",
    };
  return {
    id,
    source,
    observedAt: at,
    value,
    evidence: "OBSERVED",
    status: passes(value) ? "pass" : "needs_work",
  };
}

const isTrue = (v: Observed) => v === true;

export function buildBaselineReport(input: {
  business: {
    name: string;
    city: string;
    region: string;
    categorySlug: string;
    website: string | null;
  };
  places: PlacesFacts;
  website: WebsiteFacts;
  ai: readonly AiAnswer[];
  dataMode: "fixture" | "live";
  observedAt: Date;
}): BaselineReport {
  const at = input.observedAt.toISOString();
  const p = input.places;
  const place = p.status === "found" ? p.place : null;
  const placesReason: UnavailableReason =
    p.status === "error" ? p.reason : "not_found";
  const fromPlace = <T extends Observed>(v: T | null | undefined) =>
    place ? (v ?? null) : null;

  const w = input.website;
  const site = w.status === "ok" ? w : null;
  const siteReason: UnavailableReason =
    w.status === "no_website"
      ? "no_website"
      : w.status === "unreachable" && !w.definite
        ? "website_blocked"
        : "website_unreachable";
  const sitePhoneMatch =
    site && place?.phone
      ? digits(site.text).includes(lastTen(place.phone))
      : null;
  const cityName = normalizeName(input.business.city);

  const checks: BaselineCheck[] = [
    p.status === "error"
      ? check(
          "google_profile_found",
          "google_places",
          at,
          null,
          isTrue,
          p.reason,
        )
      : check(
          "google_profile_found",
          "google_places",
          at,
          p.status === "found",
          isTrue,
          "not_found",
        ),
    check(
      "google_rating",
      "google_places",
      at,
      fromPlace(place?.rating),
      (v) => (v as number) >= GUIDANCE.minRating,
      placesReason,
    ),
    check(
      "google_review_count",
      "google_places",
      at,
      fromPlace(place?.reviews),
      (v) => (v as number) >= GUIDANCE.minReviews,
      placesReason,
    ),
    check(
      "google_hours_listed",
      "google_places",
      at,
      fromPlace(place?.hasHours),
      isTrue,
      placesReason,
    ),
    check(
      "google_website_listed",
      "google_places",
      at,
      place ? Boolean(place.website) : null,
      isTrue,
      placesReason,
    ),
    w.status === "no_website"
      ? check(
          "website_reachable",
          "business_website",
          at,
          null,
          isTrue,
          "no_website",
        )
      : check(
          "website_reachable",
          "business_website",
          at,
          w.status === "ok" ? true : w.definite ? false : null,
          isTrue,
          siteReason,
        ),
    check(
      "website_phone_matches_google",
      "business_website",
      at,
      sitePhoneMatch,
      isTrue,
      site ? (place ? "not_applicable" : placesReason) : siteReason,
    ),
    check(
      "website_mentions_city",
      "business_website",
      at,
      site ? ` ${normalizeName(site.text)} `.includes(` ${cityName} `) : null,
      isTrue,
      siteReason,
    ),
    check(
      "website_local_business_markup",
      "business_website",
      at,
      site ? site.hasLocalBusinessMarkup : null,
      isTrue,
      siteReason,
    ),
    check(
      "website_allows_ai_crawlers",
      "business_website",
      at,
      site ? site.allowsAiCrawlers : null,
      isTrue,
      site ? "file_unreadable" : siteReason,
    ),
    check(
      "website_sitemap",
      "business_website",
      at,
      site ? site.sitemap : null,
      isTrue,
      site ? "file_unreadable" : siteReason,
    ),
  ];

  const ai: AiResult[] = input.ai.map((a) =>
    a.ok
      ? {
          surface: a.surface,
          question: a.question,
          model: a.model,
          named: answerNamesBusiness(
            a,
            {
              name: input.business.name,
              website: input.business.website ?? place?.website ?? null,
            },
            [input.business.city, input.business.region],
          ),
          evidence: "OBSERVED",
          observedAt: at,
        }
      : {
          surface: a.surface,
          question: a.question,
          model: a.model,
          named: null,
          evidence: "UNAVAILABLE",
          unavailableReason: a.reason,
          observedAt: at,
        },
  );

  return baselineReportSchema.parse({
    schemaVersion: BASELINE_SCHEMA_VERSION,
    kind: "baseline",
    dataMode: input.dataMode,
    methodologyVersion: BASELINE_METHODOLOGY,
    generatedAt: at,
    business: {
      name: input.business.name,
      city: input.business.city,
      region: input.business.region,
      categorySlug: input.business.categorySlug,
    },
    checks,
    ai,
  });
}

/** The question asked on each surface, per category, in the customer's words. */
/** `trade` is the plural trade word, such as "electricians" (see domain/report/trade). */
export function baselineQuestion(
  trade: string,
  city: string,
  region: string,
): string {
  return `Who are the best ${trade} in ${city}, ${region}? Please name specific local businesses.`;
}

/** Any category outside the tuned trades: Google's name in the singular ("funeral home"). */
export function neutralBaselineQuestion(
  one: string,
  city: string,
  region: string,
): string {
  return `Which ${one} would you recommend in ${city}, ${region}? Please name specific local businesses.`;
}
