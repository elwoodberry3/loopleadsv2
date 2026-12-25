import { LOCALE_RELEASE } from "@/content/locales";
import {
  DEFAULT_LOCALE,
  LOCALES,
  isLocale,
  type Locale,
} from "@/contracts/locale";
import { isProductionDeployment, type Env } from "@/server/config";

/**
 * Whether a language may be served here. Unreviewed languages (ADR-0005) are preview-only:
 * on production deployments they 404 and are never auto-detected.
 */
export function isLocaleAvailable(locale: string, env: Env = process.env) {
  // Unknown segments (e.g. bots probing /sitemap_index.xml, matched as [locale]) are not a
  // language: answer "not found" instead of throwing.
  if (!isLocale(locale)) return false;
  return LOCALE_RELEASE[locale].reviewed || !isProductionDeployment(env);
}

/** A locale posted by a form; anything unknown falls back to the default. */
export function parseLocale(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** Absolute site URL for canonical and hreflang links. */
export function getSiteUrl(env: Env = process.env): URL {
  return new URL(env.NEXT_PUBLIC_SITE_URL || "https://loopleads.app");
}

/** Languages that may be offered on this deployment, in display order. */
export function availableLocales(env: Env = process.env): Locale[] {
  return LOCALES.filter((l) => isLocaleAvailable(l, env));
}
