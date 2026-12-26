import { z } from "zod";
import {
  baselineReportSchema,
  checkStatusSchema,
  unavailableReasonSchema,
} from "./baseline-report";
import { dataModeSchema } from "./report-snapshot";

/**
 * Paid deep report (ADR-0009, S4 specification approved 2026-12-12), schema version 1.
 * Immutable once stored. Every count says how many answers it rests on (N); failed or
 * skipped answers are left out of N, never counted as "not named". No overall score (D8).
 */
export const DEEP_SCHEMA_VERSION = 1 as const;
export const DEEP_METHODOLOGY = "deep-2026-12-v1" as const;
export const DEEP_QUESTION_VERSION = "deep-2026-12-v3" as const;
/** Every question set a stored snapshot may carry; snapshots are never rewritten. */
export const DEEP_QUESTION_VERSIONS = [
  "deep-2026-12-v1",
  "deep-2026-12-v2",
  DEEP_QUESTION_VERSION,
] as const;

/** The three AI surfaces of the deep report, each reported separately (owner, 2026-12-12). */
export const DEEP_SURFACES = [
  "chatgpt_api_web_search",
  "gemini_api_google_search",
  "gemini_api_google_maps",
] as const;
export const deepSurfaceSchema = z.enum(DEEP_SURFACES);
export type DeepSurface = z.infer<typeof deepSurfaceSchema>;

export const QUESTION_STYLES = [
  "best",
  "emergency",
  "service",
  "area",
  "value",
  "reviews",
  "compare",
] as const;
export const questionStyleSchema = z.enum(QUESTION_STYLES);
export type QuestionStyle = z.infer<typeof questionStyleSchema>;

export const LISTING_SITES = [
  "bing",
  "apple",
  "facebook",
  "bbb",
  "angi",
] as const;

export const CATEGORY_CHECK_IDS = [
  "core_services_named",
  "emergency_service_named",
  "service_cities_named",
  "license_shown",
] as const;
export type CategoryCheckId = (typeof CATEGORY_CHECK_IDS)[number];

export const ACTION_IDS = [
  "get_more_reviews",
  "improve_rating",
  "add_website_to_google",
  "match_phone",
  "name_service_cities",
  "add_service_pages",
  "add_emergency_page",
  "add_business_markup",
  "allow_crawlers",
  "add_sitemap",
  "show_license",
  "build_ai_visibility",
  "claim_listings",
] as const;
export type ActionId = (typeof ACTION_IDS)[number];

const timestamp = z.iso.datetime({ offset: true });
const count = z.number().int().min(0);

/** "Named in X of N": N answered, X of them named the business. */
const shareSchema = z
  .object({ answered: count, named: count })
  .refine((s) => s.named <= s.answered, "named cannot exceed answered");

export const surfaceSummarySchema = z.object({
  surface: deepSurfaceSchema,
  model: z.string().max(100).nullable(),
  planned: count,
  answered: count,
  named: count,
  failed: count,
  skipped: count,
  evidence: z.literal("OBSERVED"),
  observedAt: timestamp,
});

export const styleRowSchema = z.object({
  style: questionStyleSchema,
  results: z.array(shareSchema.and(z.object({ surface: deepSurfaceSchema }))),
});

export const competitorSchema = z.object({
  name: z.string().min(1).max(200),
  placeId: z.string().max(300),
  rating: z.number().min(0).max(5).nullable(),
  reviews: count.nullable(),
  /** Position in the Google results for the service and city (1 = first), or null. */
  googleRank: z.number().int().min(1).nullable(),
  /** Street and city from Google, shown when two listings share a name (v2 snapshots). */
  area: z.string().max(120).nullable().optional(),
  named: count,
  answered: count,
  bySurface: z.array(shareSchema.and(z.object({ surface: deepSurfaceSchema }))),
  source: z.literal("google_places"),
  observedAt: timestamp,
});

export const googleStandingSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    query: z.string().max(200),
    self: z.object({
      found: z.boolean(),
      rating: z.number().min(0).max(5).nullable(),
      reviews: count.nullable(),
      rank: z.number().int().min(1).nullable(),
    }),
    top: z
      .array(
        z.object({
          name: z.string().max(200),
          rating: z.number().min(0).max(5).nullable(),
          reviews: count.nullable(),
          rank: z.number().int().min(1),
          area: z.string().max(120).nullable().optional(),
        }),
      )
      .max(10),
    source: z.literal("google_places"),
    observedAt: timestamp,
  }),
  z.object({
    status: z.literal("unavailable"),
    reason: unavailableReasonSchema,
  }),
]);

export const categoryCheckSchema = z.object({
  id: z.enum(CATEGORY_CHECK_IDS),
  status: checkStatusSchema,
  /** Found items (services, cities) or a yes/no; null when not checked. */
  found: z.array(z.string().max(100)).max(10).nullable(),
  expected: z.array(z.string().max(100)).max(10),
  evidence: z.enum(["OBSERVED", "UNAVAILABLE"]),
  unavailableReason: unavailableReasonSchema.optional(),
  source: z.literal("business_website"),
  observedAt: timestamp,
});

export const actionSchema = z.object({
  id: z.enum(ACTION_IDS),
  /** Extra words the action names (a service, a city), from the findings. */
  detail: z.array(z.string().max(100)).max(5),
  /** The finding it fixes, for "because" text. */
  basis: z.string().max(80),
});

export const appendixAnswerSchema = z.object({
  surface: deepSurfaceSchema,
  run: z.number().int().min(1).max(10),
  status: z.enum(["ok", "failed", "skipped"]),
  namedSelf: z.boolean().nullable(),
  namedBusinesses: z.array(z.string().max(200)).max(20),
  citations: z.array(z.string().max(500)).max(5),
  model: z.string().max(100).nullable(),
  unavailableReason: unavailableReasonSchema.optional(),
});

export const deepReportSchema = z.object({
  schemaVersion: z.literal(DEEP_SCHEMA_VERSION),
  kind: z.literal("deep"),
  dataMode: dataModeSchema,
  methodologyVersion: z.literal(DEEP_METHODOLOGY),
  questionVersion: z.enum(DEEP_QUESTION_VERSIONS),
  generatedAt: timestamp,
  business: z.object({
    name: z.string().min(1).max(200),
    city: z.string().min(1).max(100),
    region: z.string().length(2),
    categorySlug: z.string().min(1).max(80),
  }),
  budget: z.object({
    ceilingUsd: z.number().positive().max(15),
    spentUsd: z.number().min(0),
    stoppedEarly: z.boolean(),
  }),
  overall: shareSchema,
  surfaces: z.array(surfaceSummarySchema).length(DEEP_SURFACES.length),
  styles: z.array(styleRowSchema).length(QUESTION_STYLES.length),
  competitors: z.array(competitorSchema).max(10),
  googleStanding: googleStandingSchema,
  categoryChecks: z
    .array(categoryCheckSchema)
    .length(CATEGORY_CHECK_IDS.length),
  listings: z.object({
    /**
     * What the customer told us about each other listing (S6), labelled "you told us":
     * never checked by us. "not_provided" when they haven't said.
     */
    others: z.array(
      z.object({
        site: z.enum(LISTING_SITES),
        status: z.enum(["not_provided", "listed", "not_listed", "unsure"]),
        url: z.string().max(300).nullable().optional(),
      }),
    ),
  }),
  actions: z.array(actionSchema).max(8),
  baseline: baselineReportSchema,
  appendix: z
    .array(
      z.object({
        questionId: z.string().max(40),
        style: questionStyleSchema,
        question: z.string().max(300),
        answers: z.array(appendixAnswerSchema).max(30),
      }),
    )
    .max(60),
});
export type DeepReport = z.infer<typeof deepReportSchema>;
export type DeepCompetitor = z.infer<typeof competitorSchema>;
export type DeepCategoryCheck = z.infer<typeof categoryCheckSchema>;
export type DeepAction = z.infer<typeof actionSchema>;
