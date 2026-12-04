/**
 * Canonical form used to match a returning lead: trimmed and lower-cased.
 * Provider-specific rewrites (dots, +tags) are deliberately not applied: they would
 * merge addresses that may belong to different people.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
