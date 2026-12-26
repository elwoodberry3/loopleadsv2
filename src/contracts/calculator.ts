import { z } from "zod";
import { US_STATE_CODES } from "./us-states";

/**
 * Stepped calculator (funnel Slice B). Steps are fixed; the review step has no fields.
 * Values are validated on the server for every step, in every language.
 */
export const CALCULATOR_STEPS = [
  "business",
  "location",
  "service",
  "review",
] as const;
export type CalculatorStep = (typeof CALCULATOR_STEPS)[number];
export type FieldStep = Exclude<CalculatorStep, "review">;

export function isCalculatorStep(value: unknown): value is CalculatorStep {
  return (
    typeof value === "string" &&
    (CALCULATOR_STEPS as readonly string[]).includes(value)
  );
}

/** Posted field names (also used by the no-JS form post). */
export const CALCULATOR_FIELDS = {
  step: "step",
  intent: "intent",
  businessName: "businessName",
  website: "website",
  streetAddress: "streetAddress",
  city: "city",
  region: "region",
  postalCode: "postalCode",
  category: "category",
  serviceArea: "serviceArea",
} as const;

/** What the person asked the step form to do. */
export const CALCULATOR_INTENTS = ["next", "back", "save"] as const;
export type CalculatorIntent = (typeof CALCULATOR_INTENTS)[number];

export const MAX_SERVICE_AREAS = 5;

/** Error codes, translated by the page (messages `calculator.errors.*`). */
export const CALCULATOR_ERROR_CODES = [
  "business_name_required",
  "business_name_length",
  "website_invalid",
  "street_too_long",
  "city_required",
  "city_too_long",
  "region_required",
  "postal_code_invalid",
  "category_required",
  "category_unknown",
  "service_area_too_many",
  "service_area_entry_too_long",
  "incomplete",
  "session_missing",
  "server_error",
  "unavailable",
  "limit_reached",
] as const;
export type CalculatorErrorCode = (typeof CALCULATOR_ERROR_CODES)[number];

const code = (c: CalculatorErrorCode) => c;

/** Empty or whitespace-only input means "not given". */
const blankToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const HOSTNAME =
  /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * Accepts "example.com", "www.example.com/path" or a full http(s) URL and returns a
 * normalized https URL. Returns null for anything that is not a public web address.
 */
export function normalizeWebsite(input: string): string | null {
  const raw = input.trim();
  if (!raw || raw.length > 200 || /\s/.test(raw)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase();
  if (!HOSTNAME.test(host)) return null;
  const path = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
  return `https://${host}${path}`;
}

/** Splits "Plano, Frisco; 75034" into trimmed, de-duplicated entries. */
export function parseServiceArea(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of input.split(/[,;\n]/)) {
    const entry = part.trim().replace(/\s+/g, " ");
    const key = entry.toLowerCase();
    if (entry && !seen.has(key)) {
      seen.add(key);
      out.push(entry);
    }
  }
  return out;
}

export const businessStepSchema = z.object({
  businessName: z
    .string({ error: code("business_name_required") })
    .trim()
    .min(1, code("business_name_required"))
    .min(2, code("business_name_length"))
    .max(120, code("business_name_length")),
  website: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((v, ctx) => {
        const url = normalizeWebsite(v);
        if (!url) {
          ctx.addIssue({ code: "custom", message: code("website_invalid") });
          return z.NEVER;
        }
        return url;
      })
      .optional(),
  ),
});

export const locationStepSchema = z.object({
  streetAddress: z.preprocess(
    blankToUndefined,
    z.string().trim().max(200, code("street_too_long")).optional(),
  ),
  city: z
    .string({ error: code("city_required") })
    .trim()
    .min(1, code("city_required"))
    .max(80, code("city_too_long")),
  region: z.enum(US_STATE_CODES, { error: code("region_required") }),
  postalCode: z
    .string({ error: code("postal_code_invalid") })
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, code("postal_code_invalid")),
});

export const serviceStepSchema = z.object({
  // Google category id (picker) or typed name (no JavaScript); the server resolves it.
  category: z
    .string({ error: code("category_required") })
    .trim()
    .min(1, code("category_required"))
    .max(120, code("category_required")),
  serviceArea: z.preprocess(
    (v) => (typeof v === "string" ? parseServiceArea(v) : (v ?? [])),
    z
      .array(z.string().max(60, code("service_area_entry_too_long")))
      .max(MAX_SERVICE_AREAS, code("service_area_too_many")),
  ),
});

export const STEP_SCHEMAS = {
  business: businessStepSchema,
  location: locationStepSchema,
  service: serviceStepSchema,
} as const;

/** Everything the review step submits; valid only when all three steps are. */
export const calculatorSubmissionSchema = businessStepSchema
  .extend(locationStepSchema.shape)
  .extend(serviceStepSchema.shape);
export type CalculatorSubmission = z.output<typeof calculatorSubmissionSchema>;

/**
 * Saved progress, kept as the person typed it (strings), so Back and Save never lose
 * input even when a step is not valid yet. Lengths are capped before storage.
 */
export const calculatorDraftSchema = z.object({
  categorySlug: z.string().max(80).nullish(),
  businessName: z.string().max(400).optional(),
  website: z.string().max(400).optional(),
  streetAddress: z.string().max(400).optional(),
  city: z.string().max(400).optional(),
  region: z.string().max(10).optional(),
  postalCode: z.string().max(20).optional(),
  category: z.string().max(80).optional(),
  serviceArea: z.string().max(800).optional(),
});
export type CalculatorDraft = z.infer<typeof calculatorDraftSchema>;

export type CalculatorField = Exclude<
  keyof typeof CALCULATOR_FIELDS,
  "step" | "intent"
>;

/** Raw draft values for a submission check, with the landing category as a fallback. */
export function draftToInput(draft: CalculatorDraft): Record<string, unknown> {
  return {
    businessName: draft.businessName,
    website: draft.website,
    streetAddress: draft.streetAddress,
    city: draft.city,
    region: draft.region,
    postalCode: draft.postalCode,
    category: draft.category ?? draft.categorySlug ?? undefined,
    serviceArea: draft.serviceArea ?? "",
  };
}

/** State returned to a step form after a post that did not redirect (translated text). */
export type CalculatorFormState = {
  status: "idle" | "invalid" | "saved" | "error";
  fieldErrors?: Partial<Record<CalculatorField, string>>;
  formError?: string;
  values?: Partial<Record<CalculatorField, string>>;
  /** Display name of a chosen category id in `values`, so the picker shows it again. */
  categoryName?: string;
};

export const initialCalculatorFormState: CalculatorFormState = {
  status: "idle",
};
