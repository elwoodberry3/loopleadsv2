import { NextResponse, type NextRequest } from "next/server";
import { parseReturnPath } from "@/contracts/auth";
import { COOKIES } from "@/contracts/cookies";
import { getPathname } from "@/i18n/navigation";
import { refreshSession } from "@/use-cases/accounts/auth";
import { clearAuthCookies, setAuthCookies } from "@/use-cases/accounts/cookies";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { parseLocale } from "@/use-cases/locale";

/**
 * Renews an expired access token from the refresh token, then returns to the page.
 * Pages cannot set cookies while rendering, so they send the visitor here instead.
 */
export async function GET(request: NextRequest): Promise<Response> {
  const locale = parseLocale(request.nextUrl.searchParams.get("locale"));
  const next = parseReturnPath(request.nextUrl.searchParams.get("next"));
  const back = (path: string) =>
    NextResponse.redirect(new URL(path, request.url), 303);
  if (!isFunnelEnabled()) return back(getPathname({ href: "/", locale }));
  const session = await refreshSession(
    request.cookies.get(COOKIES.authRefresh)?.value,
  );
  if (!session) {
    const res = back(
      `${getPathname({ href: "/sign-in", locale })}?next=${encodeURIComponent(next)}`,
    );
    clearAuthCookies(res.cookies);
    return res;
  }
  const res = back(getPathname({ href: next, locale }));
  setAuthCookies(res.cookies, session);
  return res;
}
