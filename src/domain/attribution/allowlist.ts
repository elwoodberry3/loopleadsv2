import {
  ATTRIBUTION_PARAMS,
  type AttributionParam,
  type AttributionTouch,
} from "@/contracts/attribution";

const MAX_VALUE_LENGTH = 200;
// Click ids and UTM values are short tokens. Reject anything that could carry personal
// data (an @ sign suggests an email) or markup.
const SAFE_VALUE = /^[\w.~:+\-/ %|,()]+$/;

function cleanValue(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const value = raw.trim();
  if (!value || value.length > MAX_VALUE_LENGTH) return null;
  if (value.includes("@") || !SAFE_VALUE.test(value)) return null;
  return value;
}

/** Keeps only allowlisted campaign parameters with safe values. */
export function pickAttributionParams(
  get: (name: string) => string | null | undefined,
): Partial<Record<AttributionParam, string>> {
  const out: Partial<Record<AttributionParam, string>> = {};
  for (const name of ATTRIBUTION_PARAMS) {
    const value = cleanValue(get(name));
    if (value) out[name] = value;
  }
  return out;
}

/** Host only, never the full referrer URL (which can carry query strings). */
export function referrerHost(
  referrer: string | null | undefined,
): string | null {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return host.length <= 253 ? host : null;
  } catch {
    return null;
  }
}

export function buildTouch(input: {
  params: Partial<Record<AttributionParam, string>>;
  landingPath: string;
  referrer: string | null;
  now: Date;
}): AttributionTouch {
  return {
    params: input.params,
    landingPath: input.landingPath.slice(0, 200) || "/",
    referrerHost: referrerHost(input.referrer),
    capturedAt: input.now.toISOString(),
  };
}

export function hasCampaignData(touch: AttributionTouch): boolean {
  return Object.keys(touch.params).length > 0;
}
