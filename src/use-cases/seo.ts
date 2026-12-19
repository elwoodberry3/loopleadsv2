import "server-only";
import { SITE_PAGES } from "@/contracts/site";
import { getPathname } from "@/i18n/navigation";
import { isProductionDeployment } from "@/server/config";
import { isFunnelEnabled } from "@/use-cases/funnel";
import { availableLocales, getSiteUrl } from "@/use-cases/locale";

/** Search engines see the site only on a launched production deployment (S8). */
export function isIndexable(): boolean {
  return isProductionDeployment() && isFunnelEnabled();
}

/** Public website pages in every released language, with their language alternates. */
export function sitemapEntries() {
  if (!isIndexable()) return [];
  const origin = getSiteUrl().origin;
  const locales = availableLocales();
  return SITE_PAGES.flatMap((page) =>
    locales.map((locale) => ({
      url: `${origin}${getPathname({ href: page, locale })}`,
      alternates: {
        languages: Object.fromEntries(
          locales.map((l) => [
            l,
            `${origin}${getPathname({ href: page, locale: l })}`,
          ]),
        ),
      },
    })),
  );
}

/** Never-indexed areas: accounts, reports, the funnel's steps, jobs and the API. */
export const PRIVATE_PATHS = [
  "/account",
  "/admin",
  "/api",
  "/check",
  "/print",
  "/register",
  "/sign-in",
  "/dev",
] as const;

export function siteOriginForRobots(): string | null {
  return isIndexable() ? getSiteUrl().origin : null;
}
