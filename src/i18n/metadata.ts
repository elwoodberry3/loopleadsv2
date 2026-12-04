import type { Metadata } from "next";
import type { Locale } from "@/contracts/locale";
import { getPathname } from "./navigation";
import { routing } from "./routing";

/**
 * Canonical URL and hreflang alternates for an indexable page (APP-009). Only languages
 * actually served on this deployment are listed; x-default points at English.
 */
export function localeAlternates(
  path: string,
  locale: Locale,
  available: readonly Locale[],
): Metadata["alternates"] {
  const languages: Record<string, string> = {};
  for (const l of available)
    languages[l] = getPathname({ href: path, locale: l });
  languages["x-default"] = getPathname({
    href: path,
    locale: routing.defaultLocale,
  });
  return { canonical: getPathname({ href: path, locale }), languages };
}
