/**
 * What counts as "the same business" for the monthly free-report limit (DEC-008, ADR-0010):
 * the business name, lower-cased with punctuation, legal suffixes and extra spaces removed,
 * plus the 5-digit ZIP. Pure; the server stores only a keyed hash of this.
 */
const SUFFIXES =
  /\b(llc|l\.l\.c|inc|co|corp|corporation|company|ltd|pllc|lp)\b/g;

export function businessIdentity(name: string, postalCode: string): string {
  const n = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(SUFFIXES, " ")
    .replace(/\s+/g, " ")
    .trim();
  const zip = postalCode.replace(/\D/g, "").slice(0, 5);
  return `${n}|${zip}`;
}

export const FREE_REPORT_WINDOW_DAYS = 30;
