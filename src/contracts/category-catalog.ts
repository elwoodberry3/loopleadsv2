import { GBP_CATEGORIES } from "./gbp-categories";
import { INTERIM_CATEGORIES } from "./categories";

/**
 * The category catalogue (LL-CR-2026-1226-001): Google Business Profile categories for new
 * sign-ups, plus the 34 interim categories that existing businesses and reports still use.
 * Server code only (the Google list is large); browsers search through /api/categories.
 */
export type CategoryEntry = { id: string; name: string };

const NAMES = new Map<string, string>([
  ...GBP_CATEGORIES.map(([id, name]) => [id, name] as const),
  ...INTERIM_CATEGORIES.map((c) => [c.slug, c.label] as const),
]);

/** Case- and accent-insensitive key, so "cafe" finds "Café". */
export function foldCategoryText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const SEARCH = GBP_CATEGORIES.map(([id, name]) => ({
  id,
  name,
  key: foldCategoryText(name),
}));
const BY_NAME = new Map(SEARCH.map((c) => [c.key, c] as const));

/** True for a Google category id or an interim slug that the database knows. */
export function isKnownCategory(id: string): boolean {
  return NAMES.has(id);
}

/** Display name for a stored category id ("gcid:funeral_home" → "Funeral home"). */
export function categoryName(id: string): string | null {
  return NAMES.get(id) ?? null;
}

/** True for a Google category (sign-ups since LL-CR-2026-1226-001). */
export function isGoogleCategory(id: string): boolean {
  return id.startsWith("gcid:");
}

/**
 * Up to `limit` Google categories matching `query` anywhere in the name ("food" finds
 * "Fast food restaurant"). Ranked: exact name, then names starting with the query, then
 * a word starting with it, then anywhere; shorter names first within a rank.
 */
export function searchCategories(query: string, limit = 20): CategoryEntry[] {
  const q = foldCategoryText(query);
  if (!q) return [];
  const ranked: { c: (typeof SEARCH)[number]; rank: number }[] = [];
  for (const c of SEARCH) {
    const at = c.key.indexOf(q);
    if (at < 0) continue;
    const rank = c.key === q ? 0 : at === 0 ? 1 : c.key[at - 1] === " " ? 2 : 3;
    ranked.push({ c, rank });
  }
  ranked.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.c.name.length - b.c.name.length ||
      a.c.name.localeCompare(b.c.name, "en"),
  );
  return ranked.slice(0, limit).map(({ c }) => ({ id: c.id, name: c.name }));
}

/**
 * A submitted category field: a known id (the JavaScript picker posts ids), or a typed
 * name (the no-JavaScript text box), matched exactly ignoring case and accents.
 * Otherwise the closest names to offer.
 */
export function resolveCategoryInput(
  raw: string,
): { ok: true; id: string } | { ok: false; suggestions: string[] } {
  const value = raw.trim();
  if (isKnownCategory(value)) return { ok: true, id: value };
  const byName = BY_NAME.get(foldCategoryText(value));
  if (byName) return { ok: true, id: byName.id };
  const words = foldCategoryText(value)
    .split(" ")
    .filter((w) => w.length > 2);
  const suggestions = [value, ...words]
    .flatMap((w) => searchCategories(w, 3))
    .filter((c, i, all) => all.findIndex((x) => x.id === c.id) === i)
    .slice(0, 3)
    .map((c) => c.name);
  return { ok: false, suggestions };
}
