/**
 * Cookie consent (LL-CR-2026-1225-001, LF-005). Google Tag Manager is the only non-essential
 * tool; it loads only after "Accept all". The cookie holds the choice and its date, nothing
 * else, and is readable by the page so the banner can work without a server round trip.
 */
export const CONSENT_COOKIE = "ll_consent";
/** Twelve months, in seconds. */
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 365;
/** Fired on window when the visitor saves a choice (detail: ConsentChoice). */
export const CONSENT_EVENT = "ll:consent";
/** Fired on window to reopen the banner from "Cookie settings". */
export const CONSENT_OPEN_EVENT = "ll:consent-open";

export type ConsentChoice = "granted" | "denied";
export type ConsentRecord = { choice: ConsentChoice; at: string };

/** `granted.2026-12-25` style value; the date is the day the choice was made (UTC). */
export function serializeConsent(choice: ConsentChoice, now: Date): string {
  return `${choice}.${now.toISOString().slice(0, 10)}`;
}

/** The stored choice, or null when there is none or it is not ours. */
export function parseConsent(
  value: string | undefined | null,
): ConsentRecord | null {
  const m = /^(granted|denied)\.(\d{4}-\d{2}-\d{2})$/.exec(value ?? "");
  return m ? { choice: m[1] as ConsentChoice, at: m[2]! } : null;
}

/** Reads the consent value out of a `document.cookie` string. */
export function consentFromCookieHeader(header: string): ConsentRecord | null {
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === CONSENT_COOKIE)
      return parseConsent(decodeURIComponent(rest.join("=")));
  }
  return null;
}
