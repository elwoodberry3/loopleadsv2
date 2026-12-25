import { ATTRIBUTION_MAX_AGE_SECONDS } from "@/contracts/cookies";
import {
  buildTouch,
  hasCampaignData,
  pickAttributionParams,
} from "@/domain/attribution/allowlist";
import { isFunnelEnabled } from "@/server/config";
import { signValue } from "@/server/security/crypto";

/** How long a rendered form stays valid for the minimum-fill-time check. */
export const FORM_ISSUED_MAX_AGE_SECONDS = 24 * 60 * 60;

export type LandingCookie = {
  name: "formIssuedAt" | "attributionFirst" | "attributionLast";
  value: string;
  maxAge: number;
};

/**
 * Cookies the proxy sets on a landing-page view. Used by src/proxy.ts so the landing page
 * itself stays static. Values are signed and hold no personal data.
 */
export function landingCookies(input: {
  url: URL;
  referrer: string | null;
  hasFirstTouch: boolean;
  /**
   * The visitor accepted non-essential cookies (LL-CR-2026-1225-001): campaign attribution
   * is recorded only then. The form timer is bot protection and always set.
   */
  campaignConsent: boolean;
  /** The page shows the free-report form (landing or register): start its fill timer. */
  form?: boolean;
  now?: Date;
}): LandingCookie[] {
  if (!isFunnelEnabled()) return [];
  const now = input.now ?? new Date();
  const cookies: LandingCookie[] =
    (input.form ?? true)
      ? [
          {
            name: "formIssuedAt",
            value: signValue({ t: now.getTime() }),
            maxAge: FORM_ISSUED_MAX_AGE_SECONDS,
          },
        ]
      : [];
  const touch = buildTouch({
    params: pickAttributionParams((name) => input.url.searchParams.get(name)),
    landingPath: input.url.pathname,
    referrer: input.referrer,
    now,
  });
  if (input.campaignConsent && hasCampaignData(touch)) {
    const value = signValue(touch);
    cookies.push({
      name: "attributionLast",
      value,
      maxAge: ATTRIBUTION_MAX_AGE_SECONDS,
    });
    if (!input.hasFirstTouch) {
      cookies.push({
        name: "attributionFirst",
        value,
        maxAge: ATTRIBUTION_MAX_AGE_SECONDS,
      });
    }
  }
  return cookies;
}
