import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { COOKIES } from "@/contracts/cookies";
import { LOCALES } from "@/contracts/locale";
import { routing } from "@/i18n/routing";
import { secureCookies } from "@/use-cases/funnel";
import { landingCookies } from "@/use-cases/intake/landing-cookies";
import { availableLocales } from "@/use-cases/locale";

/** Prefix, `ll_locale` cookie, then Accept-Language (ADR-0005). */
const withDetection = createMiddleware(routing);
/** Prefix only: never redirects, so form posts are never bounced. */
const prefixOnly = createMiddleware({ ...routing, localeDetection: false });

const LANDING_PATHS = new Set(["/", ...LOCALES.map((locale) => `/${locale}`)]);

/**
 * 1. Language routing: maps `/` and `/es/...` to the `[locale]` routes and remembers an
 *    explicit choice. Unreviewed languages are never auto-detected in production.
 * 2. On landing-page views only: sets the signed form timestamp (bot timing check) and the
 *    first- and last-touch attribution cookies, so the landing page itself stays static.
 */
export function proxy(request: NextRequest) {
  const isRead = request.method === "GET" || request.method === "HEAD";
  const detect = isRead && availableLocales().length === LOCALES.length;
  const response: NextResponse = (detect ? withDetection : prefixOnly)(request);

  if (
    request.method !== "GET" ||
    response.headers.has("location") ||
    !LANDING_PATHS.has(request.nextUrl.pathname)
  ) {
    return response;
  }
  const cookies = landingCookies({
    url: request.nextUrl,
    referrer: request.headers.get("referer"),
    hasFirstTouch: request.cookies.has(COOKIES.attributionFirst),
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
