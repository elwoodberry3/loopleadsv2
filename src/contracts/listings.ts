import { z } from "zod";
import { LISTING_SITES } from "@/contracts/deep-report";

/** What the customer says about one other listing (S6). Never checked by us. */
export const LISTING_STATUSES = ["listed", "not_listed", "unsure"] as const;
export type ListingSite = (typeof LISTING_SITES)[number];
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const LISTING_FIELDS = {
  status: (site: ListingSite) => `listing_${site}`,
  url: (site: ListingSite) => `listing_${site}_url`,
} as const;

const optionalUrl = z
  .string()
  .trim()
  .max(300, "url_invalid")
  .transform((v) => v || null)
  .pipe(z.url({ protocol: /^https$/, error: "url_invalid" }).nullable());

export const listingEntrySchema = z.object({
  site: z.enum(LISTING_SITES),
  status: z.enum(LISTING_STATUSES),
  url: optionalUrl,
});
export type ListingEntry = z.infer<typeof listingEntrySchema>;

/**
 * Reads the listings form (plain HTML post). A site left unanswered is skipped; a link is
 * kept only for a site marked "listed".
 */
export function parseListingsForm(
  form: FormData,
):
  | { ok: true; entries: ListingEntry[] }
  | { ok: false; invalid: ListingSite[] } {
  const entries: ListingEntry[] = [];
  const invalid: ListingSite[] = [];
  for (const site of LISTING_SITES) {
    const status = form.get(LISTING_FIELDS.status(site));
    if (typeof status !== "string" || !status) continue;
    const url = form.get(LISTING_FIELDS.url(site));
    const parsed = listingEntrySchema.safeParse({
      site,
      status,
      url: status === "listed" && typeof url === "string" ? url : "",
    });
    if (parsed.success) entries.push(parsed.data);
    else invalid.push(site);
  }
  return invalid.length ? { ok: false, invalid } : { ok: true, entries };
}
