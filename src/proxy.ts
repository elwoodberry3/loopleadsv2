import { NextResponse, type NextRequest } from "next/server";
import { COOKIES } from "@/contracts/cookies";
import { secureCookies } from "@/use-cases/funnel";
import { landingCookies } from "@/use-cases/intake/landing-cookies";

/**
 * Landing-page views only. Sets the signed form timestamp (bot timing check) and the
 * first- and last-touch attribution cookies, so the page itself can stay static.
 */
export function proxy(request: NextRequest) {
  const response = NextResponse.next();
  if (request.method !== "GET") return response;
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

export const config = { matcher: ["/"] };
