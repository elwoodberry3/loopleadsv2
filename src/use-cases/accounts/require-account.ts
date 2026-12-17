import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReturnPath } from "@/contracts/auth";
import { COOKIES } from "@/contracts/cookies";
import type { Locale } from "@/contracts/locale";
import { getPathname } from "@/i18n/navigation";
import { currentAccount, type Account } from "@/use-cases/accounts/auth";

/**
 * The signed-in account for a page or action, or a redirect: to refresh an expired session,
 * else to sign-in with a way back to `path` (ADR-0010: no link signs anyone in).
 */
export async function requireAccount(
  locale: Locale,
  path: ReturnPath,
): Promise<Account> {
  const jar = await cookies();
  const state = await currentAccount({
    access: jar.get(COOKIES.authAccess)?.value,
    refresh: jar.get(COOKIES.authRefresh)?.value,
  });
  if (state.state === "signed_in") return state.account;
  redirect(
    state.state === "refresh"
      ? `/api/auth/refresh?next=${encodeURIComponent(path)}&locale=${locale}`
      : `${getPathname({ href: "/sign-in", locale })}?next=${encodeURIComponent(path)}`,
  );
}
