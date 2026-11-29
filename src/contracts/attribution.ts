import { z } from "zod";

/** Campaign parameters we keep. Anything else in the URL is ignored. */
export const ATTRIBUTION_PARAMS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "gbraid",
  "wbraid",
  "fbclid",
] as const;

export type AttributionParam = (typeof ATTRIBUTION_PARAMS)[number];

/** One captured touch, as stored in the signed attribution cookie. No personal data. */
export const attributionTouchSchema = z.strictObject({
  params: z.partialRecord(z.enum(ATTRIBUTION_PARAMS), z.string().max(200)),
  landingPath: z.string().max(200).nullable(),
  referrerHost: z.string().max(253).nullable(),
  capturedAt: z.iso.datetime(),
});

export type AttributionTouch = z.infer<typeof attributionTouchSchema>;
