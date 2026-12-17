"use server";

import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import {
  parseReturnPath,
  SIGN_IN_FIELDS,
  type SignInError,
} from "@/contracts/auth";
import { COOKIES, SIGN_IN_PENDING_MAX_AGE_SECONDS } from "@/contracts/cookies";
import { LOCALE_FIELD, type Locale } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import {
  pendingSignInValue,
  readPendingSignIn,
  requestSignInCode,
  signOut,
  verifySignInCode,
} from "@/use-cases/accounts/auth";
import { clearAuthCookies, setAuthCookies } from "@/use-cases/accounts/cookies";
import { siteOrigin } from "@/use-cases/checkout/urls";
import { isFunnelEnabled, secureCookies } from "@/use-cases/funnel";
import { parseLocale } from "@/use-cases/locale";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { submittedSessionEmail } from "@/use-cases/intake/calculator";

function clientIp(h: Headers): string | null {
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || null;
}

function page(
  locale: Locale,
  href: "/sign-in" | "/sign-in/verify",
  params: Record<string, string>,
) {
  const qs = new URLSearchParams(params).toString();
  return `${getPathname({ href, locale })}${qs ? `?${qs}` : ""}`;
}

/** Step 1: email in, code out. The email travels in a signed httpOnly cookie, never a URL. */
export async function requestCodeAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const next = parseReturnPath(formData.get(SIGN_IN_FIELDS.next));
  if (!isFunnelEnabled()) redirect(getPathname({ href: "/", locale }));
  const jar = await cookies();
  // "Send a new code" posts without an email field: reuse the pending one.
  const emailField =
    formData.get(SIGN_IN_FIELDS.email) ??
    readPendingSignIn(jar.get(COOKIES.signIn)?.value)?.email;
  const result = await requestSignInCode({
    email: emailField,
    honeypot: formData.get(SIGN_IN_FIELDS.honeypot),
    ip: clientIp(await headers()),
  });
  if (!result.ok)
    redirect(page(locale, "/sign-in", { next, error: result.error }));
  jar.set(
    COOKIES.signIn,
    pendingSignInValue(result.email, SIGN_IN_PENDING_MAX_AGE_SECONDS),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(),
      path: "/",
      maxAge: SIGN_IN_PENDING_MAX_AGE_SECONDS,
    },
  );
  redirect(
    page(locale, "/sign-in/verify", {
      next,
      ...(emailField === formData.get(SIGN_IN_FIELDS.email)
        ? {}
        : { resent: "1" }),
    }),
  );
}

/** Step 2: the code. On success the session cookies are set and the visitor goes on. */
export async function verifyCodeAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const next = parseReturnPath(formData.get(SIGN_IN_FIELDS.next));
  if (!isFunnelEnabled()) redirect(getPathname({ href: "/", locale }));
  const jar = await cookies();
  const pending = readPendingSignIn(jar.get(COOKIES.signIn)?.value);
  if (!pending)
    redirect(
      page(locale, "/sign-in", {
        next,
        error: "expired_request" satisfies SignInError,
      }),
    );
  const result = await verifySignInCode({
    email: pending.email,
    code: formData.get(SIGN_IN_FIELDS.code),
    locale,
    origin: siteOrigin((await headers()).get("host")),
  });
  if (!result.ok)
    redirect(page(locale, "/sign-in/verify", { next, error: result.error }));
  setAuthCookies(jar, result.signedIn.session);
  jar.delete(COOKIES.signIn);
  const ids = result.signedIn.notifyEventIds;
  if (ids.length) after(() => drainOutbox({ ids }).then(() => undefined));
  redirect(getPathname({ href: next, locale }));
}

/**
 * Funnel sign-up after the calculator (DEC-003): the code goes to the landing-form email,
 * so a report can only be claimed by the address that requested it.
 */
export async function sendFunnelCodeAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const checkPath = getPathname({ href: "/check", locale });
  if (!isFunnelEnabled()) redirect(getPathname({ href: "/", locale }));
  const jar = await cookies();
  const email = await submittedSessionEmail(jar.get(COOKIES.session)?.value);
  if (!email) redirect(checkPath);
  const result = await requestSignInCode({
    email,
    honeypot: null,
    ip: clientIp(await headers()),
  });
  if (!result.ok) redirect(`${checkPath}?error=${result.error}`);
  jar.set(
    COOKIES.signIn,
    pendingSignInValue(result.email, SIGN_IN_PENDING_MAX_AGE_SECONDS),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(),
      path: "/",
      maxAge: SIGN_IN_PENDING_MAX_AGE_SECONDS,
    },
  );
  redirect(page(locale, "/sign-in/verify", { next: "/check" }));
}

export async function signOutAction(formData: FormData): Promise<void> {
  const locale = parseLocale(formData.get(LOCALE_FIELD));
  const jar = await cookies();
  // Settings offers "sign out on all devices" (S6): every session of this user ends.
  const scope = formData.get("scope") === "global" ? "global" : "local";
  await signOut(jar.get(COOKIES.authAccess)?.value, undefined, scope);
  clearAuthCookies(jar);
  redirect(page(locale, "/sign-in", { signedOut: "1" }));
}
