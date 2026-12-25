import { describe, expect, it } from "vitest";
import en from "@/content/messages/en.json";
import es from "@/content/messages/es.json";
import { CONSENT_TEXT_VERSION, LOCALE_RELEASE } from "@/content/locales";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import { LEAD_FORM_ERROR_CODES } from "@/contracts/lead-form";
import { LOCALES } from "@/contracts/locale";
import { toContactProperties } from "@/integrations/hubspot/contact-properties";
import { getLandingVideo } from "@/use-cases/funnel";
import {
  availableLocales,
  isLocaleAvailable,
  parseLocale,
} from "@/use-cases/locale";

type Tree = { [key: string]: string | Tree };
const catalogs: Record<(typeof LOCALES)[number], Tree> = { en, es };

/** Flattens a message tree to "a.b.c" -> text. */
function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") out.set(path, value);
    else for (const [k, v] of flatten(value, path)) out.set(k, v);
  }
  return out;
}

/** ICU arguments used in a message, e.g. "{product}" -> ["product"]. */
const args = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("message catalogs (I18N-010: missing translations fail the build)", () => {
  const flat = Object.fromEntries(
    LOCALES.map((l) => [l, flatten(catalogs[l])]),
  ) as Record<(typeof LOCALES)[number], Map<string, string>>;
  const englishKeys = [...flat.en.keys()].sort();

  it.each(LOCALES)("%s has exactly the English key set", (locale) => {
    expect([...flat[locale].keys()].sort()).toEqual(englishKeys);
  });

  it.each(LOCALES)("%s has no empty messages", (locale) => {
    const empty = [...flat[locale]].filter(([, v]) => !v.trim());
    expect(empty).toEqual([]);
  });

  it.each(LOCALES)(
    "%s uses the same placeholders as English in every message",
    (locale) => {
      const mismatched = englishKeys.filter(
        (k) =>
          JSON.stringify(args(flat.en.get(k)!)) !==
          JSON.stringify(args(flat[locale].get(k)!)),
      );
      expect(mismatched).toEqual([]);
    },
  );

  it("covers every category slug and every form error code", () => {
    for (const locale of LOCALES) {
      for (const c of INTERIM_CATEGORIES)
        expect(flat[locale].has(`categories.${c.slug}`)).toBe(true);
      for (const code of LEAD_FORM_ERROR_CODES)
        expect(flat[locale].has(`leadForm.errors.${code}`)).toBe(true);
    }
  });

  it("keeps copy-rule wording out of every language", () => {
    // CLAUDE.md copy rules, checked in both languages.
    const banned = [
      /\bguarantee(s|d)?\b(?! rankings)/i,
      /\binstant(ly)?\b/i,
      /most popular/i,
      /\binstantáne/i,
      /más popular/i,
      /\bgarantizamos\b/i,
    ];
    for (const locale of LOCALES) {
      const hits = [...flat[locale].values()].filter((text) =>
        banned.some((re) => re.test(text)),
      );
      expect(hits).toEqual([]);
    }
  });
});

describe("language release gate (ADR-0005)", () => {
  it("records a consent text version per language", () => {
    for (const l of LOCALES) expect(CONSENT_TEXT_VERSION[l]).toMatch(/\S/);
    expect(new Set(Object.values(CONSENT_TEXT_VERSION)).size).toBe(
      LOCALES.length,
    );
  });

  it("treats an unknown path segment as an unavailable language, not an error", () => {
    for (const env of [{}, { VERCEL_ENV: "production" }]) {
      expect(isLocaleAvailable("sitemap_index.xml", env)).toBe(false);
      expect(isLocaleAvailable("wp-admin", env)).toBe(false);
    }
  });

  it("serves reviewed languages in production, each with a named reviewer", () => {
    for (const l of LOCALES)
      if (LOCALE_RELEASE[l].reviewed)
        expect(LOCALE_RELEASE[l].reviewer).toMatch(/\S/);
    expect(LOCALE_RELEASE.es).toEqual({
      reviewed: true,
      reviewer: "Marisol Ortiz-Rivera",
    });
    expect(isLocaleAvailable("es", { VERCEL_ENV: "production" })).toBe(true);
    expect(isLocaleAvailable("en", { VERCEL_ENV: "production" })).toBe(true);
    expect(availableLocales({ VERCEL_ENV: "production" })).toEqual([
      "en",
      "es",
    ]);
    expect(availableLocales({})).toEqual(["en", "es"]);
  });

  it("falls back to English for an unknown posted locale", () => {
    expect(parseLocale("es")).toBe("es");
    expect(parseLocale("fr")).toBe("en");
    expect(parseLocale(null)).toBe("en");
  });
});

describe("localized side effects", () => {
  it("sends ll_locale to HubSpot when known", () => {
    const props = toContactProperties({
      leadId: "00000000-0000-4000-8000-000000000000",
      categorySlug: null,
      locale: "es",
      marketingConsent: false,
      consentAt: new Date(0).toISOString(),
      firstTouch: null,
    });
    expect(props.ll_locale).toBe("es");
  });

  it("uses Spanish captions only when they exist, and labels the fallback honestly", () => {
    const saved = { ...process.env };
    try {
      process.env.LANDING_VIDEO_CAPTIONS_SRC = "/en.vtt";
      delete process.env.LANDING_VIDEO_CAPTIONS_SRC_ES;
      expect(getLandingVideo("es")).toMatchObject({
        captionsSrc: "/en.vtt",
        captionsLang: "en",
        captionsLabel: "English",
      });
      process.env.LANDING_VIDEO_CAPTIONS_SRC_ES = "/es.vtt";
      expect(getLandingVideo("es")).toMatchObject({
        captionsSrc: "/es.vtt",
        captionsLang: "es",
        captionsLabel: "Español",
      });
      expect(getLandingVideo("en").captionsSrc).toBe("/en.vtt");
    } finally {
      process.env = saved;
    }
  });
});
