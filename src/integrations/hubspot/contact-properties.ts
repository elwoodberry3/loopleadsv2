import { categoryName } from "@/contracts/category-catalog";
import { z } from "zod";
import { LOCALES } from "@/contracts/locale";
import { HUBSPOT_PROPERTIES } from "./schemas";

/** Outbox payload for `hubspot.contact.upsert`. Ids and non-personal fields only. */
export const contactUpsertPayloadSchema = z.object({
  leadId: z.uuid(),
  categorySlug: z.string().nullable(),
  // Optional so events queued before F1 (no locale) still deliver.
  locale: z.enum(LOCALES).optional(),
  marketingConsent: z.boolean(),
  consentAt: z.iso.datetime(),
  firstTouch: z
    .object({
      utmSource: z.string().nullable(),
      utmMedium: z.string().nullable(),
      utmCampaign: z.string().nullable(),
      gclidPresent: z.boolean(),
    })
    .nullable(),
});

export type ContactUpsertPayload = z.infer<typeof contactUpsertPayloadSchema>;

/**
 * Maps the payload to HubSpot properties. `lifecyclestage` is intentionally not set:
 * HubSpot only allows forward moves, and a write could fail for existing customers.
 * Set it with a HubSpot workflow instead (see docs/integrations/hubspot.md).
 * Report links are never sent to HubSpot.
 */
export function toContactProperties(
  p: ContactUpsertPayload,
): Record<string, string> {
  const props: Record<string, string> = {
    [HUBSPOT_PROPERTIES.leadId]: p.leadId,
  };
  // Google's category name ("Funeral home"), not the stored id (LL-CR-2026-1226-001).
  if (p.categorySlug)
    props[HUBSPOT_PROPERTIES.category] =
      categoryName(p.categorySlug) ?? p.categorySlug;
  if (p.locale) props[HUBSPOT_PROPERTIES.locale] = p.locale;
  // First touch is sent once, for a new lead (null afterwards).
  const ft = p.firstTouch;
  if (ft) {
    props[HUBSPOT_PROPERTIES.gclidPresent] = String(ft.gclidPresent);
    if (ft.utmSource) props[HUBSPOT_PROPERTIES.firstUtmSource] = ft.utmSource;
    if (ft.utmMedium) props[HUBSPOT_PROPERTIES.firstUtmMedium] = ft.utmMedium;
    if (ft.utmCampaign)
      props[HUBSPOT_PROPERTIES.firstUtmCampaign] = ft.utmCampaign;
  }
  // Only an explicit opt-in is sent. An unticked box on a later visit is not a
  // withdrawal, so it never overwrites an earlier opt-in. (Our consent table keeps
  // every answer; unsubscribes are handled by HubSpot's own subscription tools.)
  if (p.marketingConsent) {
    props[HUBSPOT_PROPERTIES.marketingConsent] = "true";
    props[HUBSPOT_PROPERTIES.marketingConsentAt] = p.consentAt;
  }
  return props;
}

/**
 * Outbox payload for `hubspot.contact.business`, queued when the calculator is submitted.
 * Ids only: the business name, city and state are read from the database at send time.
 */
export const contactBusinessPayloadSchema = z.object({
  leadId: z.uuid(),
  businessId: z.uuid(),
  locationId: z.uuid(),
});

export type ContactBusinessPayload = z.infer<
  typeof contactBusinessPayloadSchema
>;

export function toBusinessProperties(
  leadId: string,
  business: { name: string; city: string; region: string },
): Record<string, string> {
  return {
    [HUBSPOT_PROPERTIES.leadId]: leadId,
    [HUBSPOT_PROPERTIES.businessName]: business.name,
    [HUBSPOT_PROPERTIES.city]: business.city,
    [HUBSPOT_PROPERTIES.state]: business.region,
  };
}
