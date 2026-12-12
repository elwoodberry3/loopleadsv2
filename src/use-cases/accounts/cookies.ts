import { AUTH_REFRESH_MAX_AGE_SECONDS, COOKIES } from "@/contracts/cookies";
import type { AuthSession } from "@/integrations/supabase-auth/client";
import { secureCookies } from "@/use-cases/funnel";

type Jar = {
  set(name: string, value: string, options: Record<string, unknown>): unknown;
  delete(name: string): unknown;
};

/** Session cookies: httpOnly so no page script can read a token. */
export function setAuthCookies(jar: Jar, session: AuthSession): void {
  const base = {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
  };
  jar.set(COOKIES.authAccess, session.accessToken, {
    ...base,
    maxAge: session.expiresIn,
  });
  jar.set(COOKIES.authRefresh, session.refreshToken, {
    ...base,
    maxAge: AUTH_REFRESH_MAX_AGE_SECONDS,
  });
}

export function clearAuthCookies(jar: Jar): void {
  jar.delete(COOKIES.authAccess);
  jar.delete(COOKIES.authRefresh);
}
