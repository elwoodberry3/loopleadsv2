import "server-only";
import { z } from "zod";
import { errorDetail } from "@/integrations/ai-surfaces/clients";

/**
 * Google Places API (New) Text Search. Approved for business matching and profile data
 * (2026-12-10). Field mask kept to what the baseline report shows. Place content is used
 * to build the report snapshot only; see the Maps Platform terms on caching.
 */
const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.rating",
  "places.userRatingCount",
  "places.websiteUri",
  "places.nationalPhoneNumber",
  "places.regularOpeningHours.weekdayDescriptions",
  "places.location",
].join(",");

const placeSchema = z.object({
  id: z.string().min(1),
  displayName: z.object({ text: z.string() }).optional(),
  formattedAddress: z.string().optional(),
  rating: z.number().min(0).max(5).optional(),
  userRatingCount: z.number().int().min(0).optional(),
  websiteUri: z.string().optional(),
  nationalPhoneNumber: z.string().optional(),
  location: z
    .object({ latitude: z.number(), longitude: z.number() })
    .optional(),
  regularOpeningHours: z
    .object({ weekdayDescriptions: z.array(z.string()).optional() })
    .optional(),
});
const searchResponseSchema = z.object({
  places: z.array(placeSchema).optional(),
});

export type Place = {
  id: string;
  name: string;
  address: string | null;
  rating: number | null;
  reviews: number | null;
  website: string | null;
  phone: string | null;
  hasHours: boolean;
  /** Absent in older fixtures; the deep scan uses it to aim Gemini Maps grounding. */
  location?: { lat: number; lng: number } | null;
};

export type PlacesSearchResult =
  | { ok: true; places: Place[] }
  | {
      ok: false;
      code: "http_error" | "invalid_response" | "timeout" | "quota";
      /** HTTP status and the provider's own short error text, for logs only. */
      status?: number;
      detail?: string;
    };

export function createPlacesClient(opts: {
  apiKey: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}) {
  const doFetch = opts.fetch ?? fetch;
  return {
    /** Up to `pageSize` places (5 for matching one business, 20 for competitors). */
    async searchText(query: string, pageSize = 5): Promise<PlacesSearchResult> {
      let res: Response;
      try {
        res = await doFetch(
          "https://places.googleapis.com/v1/places:searchText",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-goog-api-key": opts.apiKey,
              "x-goog-fieldmask": FIELD_MASK,
            },
            body: JSON.stringify({
              textQuery: query,
              pageSize: Math.min(Math.max(pageSize, 1), 20),
            }),
            signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
          },
        );
      } catch (e) {
        return { ok: false, code: "timeout", detail: errorDetail(e) };
      }
      const json: unknown = await res.json().catch(() => null);
      if (!res.ok)
        return {
          ok: false,
          code: res.status === 429 ? "quota" : "http_error",
          status: res.status,
          detail: errorDetail(json),
        };
      const parsed = searchResponseSchema.safeParse(json);
      if (!parsed.success) return { ok: false, code: "invalid_response" };
      return {
        ok: true,
        places: (parsed.data.places ?? []).map((p) => ({
          id: p.id,
          name: p.displayName?.text ?? "",
          address: p.formattedAddress ?? null,
          rating: p.rating ?? null,
          reviews: p.userRatingCount ?? null,
          website: p.websiteUri ?? null,
          phone: p.nationalPhoneNumber ?? null,
          hasHours:
            (p.regularOpeningHours?.weekdayDescriptions?.length ?? 0) > 0,
          location: p.location
            ? { lat: p.location.latitude, lng: p.location.longitude }
            : null,
        })),
      };
    },
  };
}

export type PlacesClient = ReturnType<typeof createPlacesClient>;
