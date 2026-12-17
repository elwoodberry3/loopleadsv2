import "server-only";
import { and, eq, notInArray } from "drizzle-orm";
import type { ListingEntry } from "@/contracts/listings";
import { tables, withOrg, type ScopedTx } from "@/server/db";

/** The business key of one report (normalized name + ZIP), or null for older reports. */
async function businessKeyOf(
  tx: ScopedTx,
  reportRequestId: string,
): Promise<string | null> {
  const [r] = await tx
    .select({ key: tables.reportRequest.businessKey })
    .from(tables.reportRequest)
    .where(eq(tables.reportRequest.id, reportRequestId));
  return r?.key ?? null;
}

/**
 * The listings the customer told us about for this report's business, or null when the
 * report has no business key (made before the monthly limit existed).
 */
export async function loadListings(
  organizationId: string,
  reportRequestId: string,
): Promise<ListingEntry[] | null> {
  return withOrg(organizationId, async (tx) => {
    const key = await businessKeyOf(tx, reportRequestId);
    if (!key) return null;
    return tx
      .select({
        site: tables.businessListing.site,
        status: tables.businessListing.status,
        url: tables.businessListing.url,
      })
      .from(tables.businessListing)
      .where(eq(tables.businessListing.businessKey, key));
  });
}

/** Replaces the answers for this report's business. False when it has no business key. */
export async function saveListings(
  organizationId: string,
  reportRequestId: string,
  entries: readonly ListingEntry[],
): Promise<boolean> {
  return withOrg(organizationId, async (tx) => {
    const key = await businessKeyOf(tx, reportRequestId);
    if (!key) return false;
    const sites = entries.map((e) => e.site);
    await tx
      .delete(tables.businessListing)
      .where(
        and(
          eq(tables.businessListing.businessKey, key),
          sites.length
            ? notInArray(tables.businessListing.site, sites)
            : undefined,
        ),
      );
    for (const e of entries)
      await tx
        .insert(tables.businessListing)
        .values({
          organizationId,
          businessKey: key,
          site: e.site,
          status: e.status,
          url: e.url,
        })
        .onConflictDoUpdate({
          target: [
            tables.businessListing.organizationId,
            tables.businessListing.businessKey,
            tables.businessListing.site,
          ],
          set: { status: e.status, url: e.url },
        });
    return true;
  });
}
