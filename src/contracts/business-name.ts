/**
 * The key two business names are compared by: lowercase, accents and punctuation removed,
 * "&" read as "and", and company suffixes (LLC, Inc, Co…) dropped. Shared by matching
 * (domain) and the report tables (components), so both treat "Supreme Electric" and
 * "Supreme Electric LLC" as the same name.
 */
const SUFFIXES = new Set([
  "llc",
  "inc",
  "co",
  "company",
  "corp",
  "ltd",
  "the",
  "and",
  "of",
]);

export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !SUFFIXES.has(w))
    .join(" ");
}
