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

export const leadFormSchema = z.object({
  email: z
    .string({ error: "Enter your email address." })
    .trim()
    .min(1, "Enter your email address.")
    .max(254, "That email address is too long.")
    .pipe(
      z.email({ error: "Enter a valid email address, like name@example.com." }),
    ),
  // Optional: an empty choice means "not given".
  category: z.preprocess(
    (v) => (v === "" || v === null ? undefined : v),
    z
      .enum(CATEGORY_SLUGS, { error: "Choose a category from the list." })
      .optional(),
  ),
  // An unticked checkbox is not posted at all, so a missing key means "no".
  marketingConsent: z
    .union([z.literal("on"), z.literal("true")])
    .nullish()
    .transform((v) => v === "on" || v === "true"),
});

export type LeadForm = z.output<typeof leadFormSchema>;

/** State returned to the form after a submit that did not redirect. */
export type LeadFormState = {
  status: "idle" | "invalid" | "rate_limited" | "error";
  fieldErrors?: Partial<Record<"email" | "category", string>>;
  formError?: string;
  values?: { email?: string; category?: string; marketingConsent?: boolean };
};

export const initialLeadFormState: LeadFormState = { status: "idle" };
