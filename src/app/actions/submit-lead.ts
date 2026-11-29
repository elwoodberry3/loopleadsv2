"use server";

import { after } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIES } from "@/contracts/cookies";
import type { LeadFormState } from "@/contracts/lead-form";
import { isFunnelEnabled, secureCookies } from "@/use-cases/funnel";
import { submitLead } from "@/use-cases/intake/submit-lead";
import { drainOutbox } from "@/use-cases/outbox/drain";

function clientIp(h: Headers): string | null {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || null;
}

/** Landing form action. Works as a plain HTML form post when JavaScript is off. */
export async function submitLeadAction(
  _previous: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  if (!isFunnelEnabled()) {
    return { status: "error", formError: "This form is not available yet." };
  }
  const form: Record<string, string | undefined> = {};
  for (const [key, value] of formData) {
    if (typeof value === "string") form[key] = value;
  }

  const jar = await cookies();
  const result = await submitLead(form, {
    ip: clientIp(await headers()),
    cookies: {
      formIssuedAt: jar.get(COOKIES.formIssuedAt)?.value,
      attributionFirst: jar.get(COOKIES.attributionFirst)?.value,
      attributionLast: jar.get(COOKIES.attributionLast)?.value,
    },
  });

  if (
    result.kind === "invalid" ||
    result.kind === "rate_limited" ||
    result.kind === "error"
  ) {
    return result.state;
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
  }
  // Dropped (bot) submissions get the same redirect, with no session.
  redirect("/check");
}
