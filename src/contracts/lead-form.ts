import { z } from "zod";
import { CATEGORY_SLUGS } from "./categories";

/** Field names posted by the landing form (also used by the no-JS form post). */
export const LEAD_FORM_FIELDS = {
  email: "email",
  category: "category",
  marketingConsent: "marketingConsent",
  /** Honeypot: hidden from people, filled by naive bots. Must stay empty. */
  honeypot: "company_website",
} as const;

/**
 * Error codes, not sentences: the page translates them (messages `leadForm.errors.*`), so
 * validation stays language-independent.
 */
export const LEAD_FORM_ERROR_CODES = [
  "email_required",
  "email_too_long",
  "email_invalid",
  "category_invalid",
  "form_expired",
  "rate_limited",
  "server_error",
  "unavailable",
] as const;
export type LeadFormErrorCode = (typeof LEAD_FORM_ERROR_CODES)[number];

const code = (c: LeadFormErrorCode) => c;

export const leadFormSchema = z.object({
  email: z
    .string({ error: code("email_required") })
    .trim()
    .min(1, code("email_required"))
    .max(254, code("email_too_long"))
    .pipe(z.email({ error: code("email_invalid") })),
  // Optional: an empty choice means "not given".
  category: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z.enum(CATEGORY_SLUGS, { error: code("category_invalid") }).optional(),
  ),
  // An unticked checkbox is not posted at all, so a missing key means "no".
  marketingConsent: z
    .union([z.literal("on"), z.literal("true")])
    .nullish()
    .transform((v) => v === "on" || v === "true"),
});

export type LeadForm = z.output<typeof leadFormSchema>;

export function isLeadFormErrorCode(
  value: unknown,
): value is LeadFormErrorCode {
  return (
    typeof value === "string" &&
    (LEAD_FORM_ERROR_CODES as readonly string[]).includes(value)
  );
}

/** State returned to the form after a submit that did not redirect (translated text). */
export type LeadFormState = {
  status: "idle" | "invalid" | "rate_limited" | "error";
  fieldErrors?: Partial<Record<"email" | "category", string>>;
  formError?: string;
  values?: { email?: string; category?: string; marketingConsent?: boolean };
};

export const initialLeadFormState: LeadFormState = { status: "idle" };
