import { z } from "zod";

/**
 * Where a report was started (S7, FR-ACQ-001): an ad landing page, the company website, or
 * from inside the signed-in account. Recorded per report; never used for access (FR-ACQ-004).
 */
export const ACQUISITION_CHANNELS = [
  "campaign_landing",
  "website",
  "account",
] as const;
export type AcquisitionChannel = (typeof ACQUISITION_CHANNELS)[number];

const touch = z
  .object({
    utmSource: z.string().nullable(),
    utmMedium: z.string().nullable(),
    utmCampaign: z.string().nullable(),
    utmTerm: z.string().nullable(),
    utmContent: z.string().nullable(),
    gclid: z.string().nullable(),
    gbraid: z.string().nullable(),
    wbraid: z.string().nullable(),
    fbclid: z.string().nullable(),
    landingPath: z.string().nullable(),
    referrerHost: z.string().nullable(),
    capturedAt: z.string(),
  })
  .nullable();

/** The lead's first and last campaign touch, copied onto a report when it is requested. */
export const reportAcquisitionSchema = z.object({
  first: touch,
  last: touch,
});
export type ReportAcquisition = z.infer<typeof reportAcquisitionSchema>;
