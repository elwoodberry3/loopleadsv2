import type { Locale } from "@/contracts/locale";

/*
 * All user-facing copy lives in src/content/messages/{en,es}.json (one key set per
 * language; a unit test fails if they differ).
 *
 * - `product.freeName`: D1 is OPEN. "Free Local Visibility Report" is a placeholder.
 * - `consent.*` and `privacy.*`: DRAFT in every language; owner/legal to approve before
 *   production use. Bump CONSENT_TEXT_VERSION below when consent wording changes.
 * - Copy rules (CLAUDE.md): no guarantees of rankings, leads or AI recommendations; no
 *   "instant" or "exactly what customers see" claims; the same claims in every language.
 */

/**
 * Release status per language (ADR-0005). A language whose copy has not been reviewed by a
 * named person is served on preview deployments only; production returns 404 for it and
 * never auto-detects it.
 *
 * Spanish: reviewer named by the owner on 2026-12-19 (Marisol Ortiz-Rivera, Spanish copy lead).
 * Consent, privacy and legal wording stay drafts in every language until counsel approves.
 */
export const LOCALE_RELEASE: Record<
  Locale,
  { reviewed: boolean; reviewer: string | null }
> = {
  en: { reviewed: true, reviewer: "owner" },
  es: { reviewed: true, reviewer: "Marisol Ortiz-Rivera" },
};

/** Native names for the language switcher (always shown in their own language). */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  es: "Español",
};

/**
 * Consent text version per language. Bump the language's version whenever its consent
 * wording changes; the version is stored with each consent row.
 */
export const CONSENT_TEXT_VERSION: Record<Locale, string> = {
  en: "draft-2026-11-28",
  es: "draft-es-2026-12-03",
};
