import { z } from "zod";
import { dataModeSchema, evidenceSchema } from "./report-snapshot";

/**
 * Free baseline report (ADR-0009), schema version 2. Immutable once stored. Only what was
 * observed in this scan, with source and time; anything not checked is `null` plus a reason.
 * There is deliberately no overall score: the scoring formula (D8) is not approved.
 */
export const BASELINE_SCHEMA_VERSION = 2 as const;
export const BASELINE_METHODOLOGY = "baseline-2026-12-v1" as const;

/** Guidance thresholds shown with the result ("commonly reported", not a promise). */
export const GUIDANCE = { minRating: 4.0, minReviews: 20 } as const;

const timestamp = z.iso.datetime({ offset: true });

export const BASELINE_CHECK_IDS = [
  "google_profile_found",
  "google_rating",
  "google_review_count",
  "google_hours_listed",
  "google_website_listed",
  "website_reachable",
  "website_phone_matches_google",
  "website_mentions_city",
  "website_local_business_markup",
  "website_allows_ai_crawlers",
  "website_sitemap",
] as const;
export type BaselineCheckId = (typeof BASELINE_CHECK_IDS)[number];

/** pass / needs_work describe the observed value against stated guidance; not_checked = unknown. */
export const checkStatusSchema = z.enum(["pass", "needs_work", "not_checked"]);
export type CheckStatus = z.infer<typeof checkStatusSchema>;

export const UNAVAILABLE_REASONS = [
  "not_found",
  "provider_error",
  "no_website",
  "website_unreachable",
  "website_blocked",
  "file_unreadable",
  "not_applicable",
  "budget_reached",
  "quota_exceeded",
  "not_configured",
] as const;
export const unavailableReasonSchema = z.enum(UNAVAILABLE_REASONS);
export type UnavailableReason = z.infer<typeof unavailableReasonSchema>;

export const baselineCheckSchema = z
  .object({
    id: z.enum(BASELINE_CHECK_IDS),
    status: checkStatusSchema,
    value: z.union([z.number(), z.boolean(), z.string().max(300), z.null()]),
    evidence: evidenceSchema,
    unavailableReason: unavailableReasonSchema.optional(),
    source: z.enum(["google_places", "business_website"]),
    observedAt: timestamp,
  })
  .superRefine((c, ctx) => {
    const unknown = c.value === null;
    if (unknown !== (c.evidence === "UNAVAILABLE"))
      ctx.addIssue({
        code: "custom",
        message: "A null value must be UNAVAILABLE, and only a null value.",
      });
    if (unknown !== (c.unavailableReason !== undefined))
      ctx.addIssue({
        code: "custom",
        message: "Only an unavailable value carries a reason.",
      });
    if (unknown !== (c.status === "not_checked"))
      ctx.addIssue({
        code: "custom",
        message: "Only an unavailable value is not_checked.",
      });
  });
export type BaselineCheck = z.infer<typeof baselineCheckSchema>;

export const AI_SURFACES = [
  "chatgpt_api_web_search",
  "gemini_api_google_search",
] as const;
export const aiSurfaceSchema = z.enum(AI_SURFACES);
export type AiSurface = z.infer<typeof aiSurfaceSchema>;

/** One real question asked once. `named` is null when the call failed (never "not named"). */
export const aiResultSchema = z
  .object({
    surface: aiSurfaceSchema,
    question: z.string().min(1).max(300),
    named: z.boolean().nullable(),
    evidence: evidenceSchema,
    unavailableReason: unavailableReasonSchema.optional(),
    model: z.string().max(100).nullable(),
    observedAt: timestamp,
  })
  .superRefine((r, ctx) => {
    const unknown = r.named === null;
    if (unknown !== (r.evidence === "UNAVAILABLE"))
      ctx.addIssue({
        code: "custom",
        message: "A null result must be UNAVAILABLE, and only a null result.",
      });
    if (unknown !== (r.unavailableReason !== undefined))
      ctx.addIssue({
        code: "custom",
        message: "Only an unavailable result carries a reason.",
      });
  });
export type AiResult = z.infer<typeof aiResultSchema>;

export const baselineReportSchema = z.object({
  schemaVersion: z.literal(BASELINE_SCHEMA_VERSION),
  kind: z.literal("baseline"),
  dataMode: dataModeSchema,
  methodologyVersion: z.literal(BASELINE_METHODOLOGY),
  generatedAt: timestamp,
  business: z.object({
    name: z.string().min(1).max(200),
    city: z.string().min(1).max(100),
    region: z.string().length(2),
    categorySlug: z.string().min(1).max(80),
  }),
  checks: z.array(baselineCheckSchema).length(BASELINE_CHECK_IDS.length),
  ai: z.array(aiResultSchema).min(1).max(4),
});
export type BaselineReport = z.infer<typeof baselineReportSchema>;

/** Progress steps shown on the honest status screen, in order. */
export const BASELINE_STEPS = ["google", "website", "ai", "report"] as const;
export type BaselineStep = (typeof BASELINE_STEPS)[number];
export const stepStateSchema = z.object({
  step: z.enum(BASELINE_STEPS),
  state: z.enum(["running", "done", "partial", "failed"]),
  at: timestamp,
});
export type StepState = z.infer<typeof stepStateSchema>;
