/** Supported languages (ADR-0005). English is the default and is served without a prefix. */
export const LOCALES = ["en", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" && (LOCALES as readonly string[]).includes(value)
  );
}

/** Form field that carries the page language with every form post (works without JS). */
export const LOCALE_FIELD = "locale";
