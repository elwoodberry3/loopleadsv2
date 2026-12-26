"use server";

import { getTranslations } from "next-intl/server";
import { after } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIES, SIGN_IN_PENDING_MAX_AGE_SECONDS } from "@/contracts/cookies";
import {
  LEAD_FORM_FIELDS,
  type LeadFormErrorCode,
  type LeadFormState,
} from "@/contracts/lead-form";
import { LOCALE_FIELD } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import {
  pendingSignInValue,
  requestSignInCode,
} from "@/use-cases/accounts/auth";
import { isFunnelEnabled, secureCookies } from "@/use-cases/funnel";
import { submitLead } from "@/use-cases/intake/submit-lead";
import { parseLocale } from "@/use-cases/locale";
import { drainOutbox } from "@/use-cases/outbox/drain";

function clientIp(h: Headers): string | null {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || null;
}

/**
 * Landing form action. Works as a plain HTML form post when JavaScript is off. The page
 * language arrives as a hidden field (root params are not available in Server Actions).
 */
export async function submitLeadAction(
  _previous: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  return handleLead(formData, "campaign_landing");
}

/**
 * Website sign-up (S7, DEC-003: on the website the account comes before the report). Same
 * checks and records as the landing form, tagged "website"; then the sign-in code goes to
 * that email and the calculator opens once the code is entered.
 */
export async function registerAction(
  _previous: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  return handleLead(formData, "website");
}

async function handleLead(
  formData: FormData,
  channel: "campaign_landing" | "website",
): Promise<LeadFormState> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const t = await getTranslations({ locale, namespace: "leadForm.errors" });
  const message = (code: LeadFormErrorCode | undefined) =>
    code ? t(code) : undefined;

  if (!isFunnelEnabled()) {
    return { status: "error", formError: message("unavailable") };
  }
  const form: Record<string, string | undefined> = {};
  for (const [key, value] of formData) {
    if (typeof value === "string") form[key] = value;
  }

  const jar = await cookies();
  const result = await submitLead(form, {
    ip: clientIp(await headers()),
    locale,
    cookies: {
      formIssuedAt: jar.get(COOKIES.formIssuedAt)?.value,
      attributionFirst: jar.get(COOKIES.attributionFirst)?.value,
      attributionLast: jar.get(COOKIES.attributionLast)?.value,
    },
    channel,
  });

  if (
    result.kind === "invalid" ||
    result.kind === "rate_limited" ||
    result.kind === "error"
  ) {
    return {
      status: result.kind,
      fieldErrors: {
        email: message(result.fieldErrors?.email),
        category:
          result.fieldErrors?.category === "category_unknown"
            ? t("category_unknown", {
                suggestions: (result.categorySuggestions ?? []).join(", "),
              })
            : message(result.fieldErrors?.category),
      },
      formError: message(result.formError),
      values: result.values,
    };
  }
  if (result.kind === "accepted") {
    jar.set(COOKIES.session, result.sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(),
      path: "/",
      maxAge: result.sessionMaxAge,
    });
    const eventId = result.outboxEventId;
    // HubSpot sync runs after the response; a failure is retried by the cron sweep.
    after(() => drainOutbox({ ids: [eventId] }).then(() => undefined));
    if (channel === "website") {
      const code = await requestSignInCode({
        email: formData.get(LEAD_FORM_FIELDS.email),
        honeypot: null,
        ip: clientIp(await headers()),
      });
      if (!code.ok)
        redirect(
          `${getPathname({ href: "/sign-in", locale })}?${new URLSearchParams({ next: "/check", error: code.error })}`,
        );
      jar.set(
        COOKIES.signIn,
        pendingSignInValue(code.email, SIGN_IN_PENDING_MAX_AGE_SECONDS),
        {
          httpOnly: true,
          sameSite: "lax",
          secure: secureCookies(),
          path: "/",
          maxAge: SIGN_IN_PENDING_MAX_AGE_SECONDS,
        },
      );
      redirect(
        `${getPathname({ href: "/sign-in/verify", locale })}?next=%2Fcheck`,
      );
    }
  }
  // Dropped (bot) submissions get the same redirect, with no session.
  redirect(getPathname({ href: "/check", locale }));
}
