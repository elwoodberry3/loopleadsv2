import { randomUUID } from "node:crypto";
import {
  attributionTouchSchema,
  type AttributionTouch,
} from "@/contracts/attribution";
import {
  categoryName,
  resolveCategoryInput,
} from "@/contracts/category-catalog";
import { SESSION_MAX_AGE_SECONDS } from "@/contracts/cookies";
import {
  LEAD_FORM_FIELDS,
  isLeadFormErrorCode,
  leadFormSchema,
  type LeadFormErrorCode,
} from "@/contracts/lead-form";
import type { Locale } from "@/contracts/locale";
import { CONSENT_TEXT_VERSION } from "@/content/locales";
import { normalizeEmail } from "@/domain/lead/normalize-email";
import { recordLeadSubmission, upsertLead } from "@/server/intake/store";
import { log } from "@/server/log";
import { withinRateLimit } from "@/server/security/rate-limit";
import {
  hmacKey,
  randomToken,
  sha256Hex,
  verifySignedValue,
} from "@/server/security/crypto";

/** A person needs a moment to type an email; bots post instantly. */
export const MIN_FILL_MS = 2_000;
const MAX_FORM_AGE_MS = 24 * 60 * 60 * 1000;
const LIMITS = {
  ip: { windowSeconds: 10 * 60, max: 20 },
  email: { windowSeconds: 60 * 60, max: 5 },
} as const;

export type SubmitLeadContext = {
  ip: string | null;
  /** Page language; stored on the lead and used for later email (I18N-005). */
  locale: Locale;
  cookies: {
    formIssuedAt?: string | undefined;
    attributionFirst?: string | undefined;
    attributionLast?: string | undefined;
  };
  now?: Date;
  /** "website" for the register page (S7); the ad landing page otherwise. */
  channel?: "campaign_landing" | "website";
};

/** What the visitor typed, echoed back so the form keeps it after an error. */
export type SubmittedValues = {
  email: string;
  category: string;
  categoryName?: string;
  marketingConsent: boolean;
};

export type SubmitLeadResult =
  | {
      kind: "invalid" | "rate_limited" | "error";
      fieldErrors?: Partial<Record<"email" | "category", LeadFormErrorCode>>;
      formError?: LeadFormErrorCode;
      /** Closest category names when a typed category did not match (no JavaScript). */
      categorySuggestions?: string[];
      values: SubmittedValues;
    }
  | { kind: "dropped" }
  | {
      kind: "accepted";
      sessionToken: string;
      sessionMaxAge: number;
      outboxEventId: string;
    };

function readTouch(signed: string | undefined): AttributionTouch | null {
  const parsed = attributionTouchSchema.safeParse(verifySignedValue(signed));
  return parsed.success ? parsed.data : null;
}

function readIssuedAt(signed: string | undefined): number | null {
  const value = verifySignedValue(signed) as { t?: unknown } | null;
  return typeof value?.t === "number" ? value.t : null;
}

/**
 * Landing-form submission. The person never waits on HubSpot: the contact upsert is
 * written to the outbox in the same transaction and delivered afterwards.
 */
export async function submitLead(
  form: Record<string, string | undefined>,
  ctx: SubmitLeadContext,
): Promise<SubmitLeadResult> {
  const now = ctx.now ?? new Date();

  // Bot checks: a filled honeypot or an impossibly fast submit is dropped without a hint.
  if (form[LEAD_FORM_FIELDS.honeypot]) {
    log.info("lead.dropped", { reason: "honeypot" });
    return { kind: "dropped" };
  }
  const issuedAt = readIssuedAt(ctx.cookies.formIssuedAt);
  if (issuedAt === null || now.getTime() - issuedAt < MIN_FILL_MS) {
    log.info("lead.dropped", {
      reason: issuedAt === null ? "no_form_cookie" : "too_fast",
    });
    return { kind: "dropped" };
  }

  const values: SubmittedValues = {
    email: form[LEAD_FORM_FIELDS.email] ?? "",
    category: form[LEAD_FORM_FIELDS.category] ?? "",
    marketingConsent: form[LEAD_FORM_FIELDS.marketingConsent] === "on",
  };
  if (now.getTime() - issuedAt > MAX_FORM_AGE_MS) {
    return { kind: "invalid", formError: "form_expired", values };
  }

  const parsed = leadFormSchema.safeParse({
    email: form[LEAD_FORM_FIELDS.email],
    category: form[LEAD_FORM_FIELDS.category],
    marketingConsent: form[LEAD_FORM_FIELDS.marketingConsent],
  });
  if (!parsed.success) {
    const fieldErrors: Partial<
      Record<"email" | "category", LeadFormErrorCode>
    > = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if ((field === "email" || field === "category") && !fieldErrors[field]) {
        fieldErrors[field] = isLeadFormErrorCode(issue.message)
          ? issue.message
          : field === "email"
            ? "email_invalid"
            : "category_invalid";
      }
    }
    // Report an unknown category alongside an email problem, not one at a time.
    const typed = form[LEAD_FORM_FIELDS.category]?.trim();
    let categorySuggestions: string[] | undefined;
    if (typed && !fieldErrors.category) {
      const match = resolveCategoryInput(typed);
      if (!match.ok) {
        fieldErrors.category = match.suggestions.length
          ? "category_unknown"
          : "category_invalid";
        categorySuggestions = match.suggestions;
      }
    }
    return { kind: "invalid", fieldErrors, categorySuggestions, values };
  }

  let categoryId: string | undefined;
  if (parsed.data.category) {
    const match = resolveCategoryInput(parsed.data.category);
    if (!match.ok)
      return {
        kind: "invalid",
        fieldErrors: {
          category: match.suggestions.length
            ? "category_unknown"
            : "category_invalid",
        },
        categorySuggestions: match.suggestions,
        values,
      };
    categoryId = match.id;
    values.category = match.id;
    values.categoryName = categoryName(match.id) ?? undefined;
  }

  try {
    const emailNormalized = normalizeEmail(parsed.data.email);
    const within = await Promise.all([
      ctx.ip
        ? withinRateLimit(
            hmacKey("ip", ctx.ip),
            LIMITS.ip.windowSeconds,
            LIMITS.ip.max,
          )
        : true,
      withinRateLimit(
        hmacKey("email", emailNormalized),
        LIMITS.email.windowSeconds,
        LIMITS.email.max,
      ),
    ]);
    if (within.includes(false)) {
      log.warn("lead.rate_limited", {});
      return { kind: "rate_limited", formError: "rate_limited", values };
    }

    const lead = await upsertLead(parsed.data.email.trim(), emailNormalized);
    const sessionToken = randomToken();
    const { outboxEventId } = await recordLeadSubmission({
      organizationId: lead.organizationId,
      leadId: lead.leadId,
      leadCreated: lead.created,
      submissionId: randomUUID(),
      categorySlug: categoryId,
      marketingConsent: parsed.data.marketingConsent,
      consentTextVersion: CONSENT_TEXT_VERSION[ctx.locale],
      locale: ctx.locale,
      firstTouch: readTouch(ctx.cookies.attributionFirst),
      lastTouch: readTouch(ctx.cookies.attributionLast),
      sessionTokenHash: sha256Hex(sessionToken),
      sessionExpiresAt: new Date(
        now.getTime() + SESSION_MAX_AGE_SECONDS * 1000,
      ),
      now,
      channel: ctx.channel ?? "campaign_landing",
    });

    log.info("lead.accepted", {
      leadId: lead.leadId,
      newLead: lead.created,
      channel: ctx.channel ?? "campaign_landing",
      outboxEventId,
    });
    return {
      kind: "accepted",
      sessionToken,
      sessionMaxAge: SESSION_MAX_AGE_SECONDS,
      outboxEventId,
    };
  } catch (error) {
    log.error("lead.submit_failed", { error });
    return { kind: "error", formError: "server_error", values };
  }
}
