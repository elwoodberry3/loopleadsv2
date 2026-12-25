import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { CONSENT_COOKIE, parseConsent } from "@/contracts/consent";
import { COOKIES } from "@/contracts/cookies";
import { LOCALES } from "@/contracts/locale";
import { FORM_PAGES, SITE_PAGES } from "@/contracts/site";
import { routing } from "@/i18n/routing";
import { secureCookies } from "@/use-cases/funnel";
import { landingCookies } from "@/use-cases/intake/landing-cookies";
import { availableLocales } from "@/use-cases/locale";

/** Prefix, `ll_locale` cookie, then Accept-Language (ADR-0005). */
const withDetection = createMiddleware(routing);
/** Prefix only: never redirects, so form posts are never bounced. */
const prefixOnly = createMiddleware({ ...routing, localeDetection: false });

/** Every language version of a path: "/about" → "/about", "/en/about", "/es/about". */
const withPrefixes = (paths: readonly string[]) =>
  new Set(
    paths.flatMap((p) => [
      p,
      ...LOCALES.map((locale) => (p === "/" ? `/${locale}` : `/${locale}${p}`)),
    ]),
  );
const FORM_PATHS = withPrefixes(FORM_PAGES);
const ENTRY_PATHS = withPrefixes([...SITE_PAGES, ...FORM_PAGES]);

/**
 * 1. Language routing: maps `/` and `/es/...` to the `[locale]` routes and remembers an
 *    explicit choice. Unreviewed languages are never auto-detected in production.
 * 2. On public page views (website and landing pages, S7): sets the first- and last-touch
 *    attribution cookies, so campaign data survives wherever a visitor arrives, but only
 *    once the visitor has accepted non-essential cookies (LL-CR-2026-1225-001); after a
 *    reject they are removed. Pages with the free-report form also get the signed form
 *    timestamp (bot timing check, essential). The pages themselves stay static.
 */
export function proxy(request: NextRequest) {
  const isRead = request.method === "GET" || request.method === "HEAD";
  const detect = isRead && availableLocales().length === LOCALES.length;
  const response: NextResponse = (detect ? withDetection : prefixOnly)(request);

  if (
    request.method !== "GET" ||
    response.headers.has("location") ||
    !ENTRY_PATHS.has(request.nextUrl.pathname)
  ) {
    return response;
  }
  const consent = parseConsent(request.cookies.get(CONSENT_COOKIE)?.value);
  if (consent?.choice === "denied") {
    for (const name of [COOKIES.attributionFirst, COOKIES.attributionLast])
      if (request.cookies.has(name)) response.cookies.delete(name);
  }
  const cookies = landingCookies({
    url: request.nextUrl,
    referrer: request.headers.get("referer"),
    hasFirstTouch: request.cookies.has(COOKIES.attributionFirst),
    campaignConsent: consent?.choice === "granted",
    form: FORM_PATHS.has(request.nextUrl.pathname),
  });
  for (const cookie of cookies) {
    response.cookies.set(COOKIES[cookie.name], cookie.value, {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies(),
      path: "/",
      maxAge: cookie.maxAge,
    });
  }
  return response;
}

// Every page path; not API routes, Next internals, files, or the dev-only tools.
export const config = {
  matcher: ["/((?!api|_next|_vercel|dev/|.*\\..*).*)"],
};
