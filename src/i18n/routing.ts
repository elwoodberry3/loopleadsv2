import { defineRouting } from "next-intl/routing";
import { DEFAULT_LOCALE, LOCALES } from "@/contracts/locale";

/**
 * Locale routing (ADR-0005). English at `/`, Spanish at `/es`. The language a visitor picks
 * is remembered in `ll_locale` for a year; otherwise Accept-Language decides, then English.
 * Location never decides language.
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "as-needed",
  localeCookie: { name: "ll_locale", maxAge: 60 * 60 * 24 * 365 },
});
