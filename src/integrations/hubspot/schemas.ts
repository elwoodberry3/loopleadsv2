import { z } from "zod";

/**
 * HubSpot responses. HubSpot does not document the batch-upsert response shape, and
 * advises treating error fields as optional, so every field here is optional.
 */
export const batchUpsertResponseSchema = z.looseObject({
  status: z.string().optional(),
  results: z.array(z.looseObject({ id: z.string().optional() })).optional(),
  numErrors: z.number().optional(),
  errors: z
    .array(
      z.looseObject({
        category: z.string().optional(),
        message: z.string().optional(),
      }),
    )
    .optional(),
});

export const errorResponseSchema = z.looseObject({
  status: z.string().optional(),
  category: z.string().optional(),
  errorType: z.string().optional(),
  message: z.string().optional(),
  policyName: z.string().optional(),
  correlationId: z.string().optional(),
});

/** Custom contact properties LoopLeads writes. They must exist in the HubSpot portal. */
export const HUBSPOT_PROPERTIES = {
  leadId: "ll_lead_id",
  category: "ll_category",
  locale: "ll_locale",
  firstUtmSource: "ll_first_utm_source",
  firstUtmMedium: "ll_first_utm_medium",
  firstUtmCampaign: "ll_first_utm_campaign",
  gclidPresent: "ll_gclid_present",
  marketingConsent: "ll_marketing_consent",
  marketingConsentAt: "ll_marketing_consent_at",
  businessName: "ll_business_name",
  city: "ll_city",
  state: "ll_state",
} as const;
