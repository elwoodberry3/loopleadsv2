import "server-only";
import type { ListingEntry } from "@/contracts/listings";
import {
  freeStatus,
  fullStatus,
  isMoving,
  type LibraryStatus,
} from "@/domain/account/library";
import { setAccountLocale } from "@/server/accounts/store";
import { openAccountIntake } from "@/server/intake/store";
import { log } from "@/server/log";
import { listLibrary, type LibraryRow } from "@/server/reports/library-store";
import { loadListings, saveListings } from "@/server/reports/listings-store";
import { randomToken, sha256Hex } from "@/server/security/crypto";
import { SESSION_MAX_AGE_SECONDS } from "@/contracts/cookies";
import type { Account } from "@/use-cases/accounts/auth";

export type LibraryItem = {
  id: string;
  businessName: string;
  city: string;
  region: string;
  createdAt: Date;
  free: LibraryStatus;
  /** Null when the report has no full report (never bought, or a failed payment). */
  full: LibraryStatus | null;
  payment: {
    amountCents: number | null;
    currency: string | null;
    paidAt: Date | null;
  } | null;
  /** The purchase is waiting for Stripe's confirmation, since this time. */
  pendingSince: Date | null;
  /** Waiting on Stripe for longer than the report page should keep reloading. */
  confirmingTooLong: boolean;
};

/** How long a page waits on Stripe's confirmation before saying it will email instead. */
export const CONFIRM_WAIT_MS = 2 * 60 * 1000;

function toItem(r: LibraryRow, now: Date): LibraryItem {
  const pendingSince =
    r.purchase?.status === "pending" ? r.purchase.createdAt : null;
  const full = fullStatus({
    purchase: r.purchase?.status ?? null,
    refundRequested: r.purchase?.refundRequested ?? false,
    run: r.deepRun,
    snapshot: r.deepSnapshot,
    pdfStored: r.deepPdfStored,
  });
  return {
    id: r.id,
    businessName: r.businessName,
    city: r.city,
    region: r.region,
    createdAt: r.createdAt,
    free: freeStatus({ status: r.status, pdfStored: r.pdfStored }),
    full,
    payment:
      r.purchase &&
      (r.purchase.status === "paid" || r.purchase.status === "refunded")
        ? {
            amountCents: r.purchase.amountCents,
            currency: r.purchase.currency,
            paidAt: r.purchase.paidAt,
          }
        : null,
    pendingSince,
    confirmingTooLong:
      pendingSince !== null &&
      now.getTime() - pendingSince.getTime() > CONFIRM_WAIT_MS,
  };
}

/** Every report of the signed-in account, newest first (S6 "My Reports"). */
export async function getLibrary(
  account: Account,
  now = new Date(),
): Promise<{
  items: LibraryItem[];
  moving: boolean;
}> {
  const items = (await listLibrary(account.organizationId)).map((r) =>
    toItem(r, now),
  );
  return {
    items,
    moving: items.some((i) => isMoving(i.free) || isMoving(i.full)),
  };
}

/** One report's library entry, or null when it isn't this account's. */
export async function getLibraryItem(
  account: Account,
  reportRequestId: string,
  now = new Date(),
): Promise<LibraryItem | null> {
  const [row] = await listLibrary(account.organizationId, {
    reportRequestId,
    limit: 1,
  });
  return row ? toItem(row, now) : null;
}

/**
 * "Start a new report" (S6): a fresh calculator session for the account's own lead, so a
 * signed-in customer skips the landing form. Returns the session token for the cookie, or
 * null when the account has no lead to attach it to.
 */
export async function startAccountReport(
  account: Account,
  now = new Date(),
): Promise<{ token: string; maxAge: number } | null> {
  const token = randomToken();
  const opened = await openAccountIntake({
    organizationId: account.organizationId,
    sessionTokenHash: sha256Hex(token),
    sessionExpiresAt: new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000),
  });
  if (!opened) {
    log.info("account.new_report_no_lead", { userId: account.userId });
    return null;
  }
  log.info("account.new_report", { userId: account.userId });
  return { token, maxAge: SESSION_MAX_AGE_SECONDS };
}

/** The email language chosen in Settings; later sign-ins keep it. */
export async function chooseEmailLanguage(
  account: Account,
  locale: "en" | "es",
): Promise<void> {
  await setAccountLocale(account.userId, locale);
  log.info("account.locale_chosen", { userId: account.userId, locale });
}

export async function getListings(
  account: Account,
  reportRequestId: string,
): Promise<ListingEntry[] | null> {
  return loadListings(account.organizationId, reportRequestId);
}

export async function updateListings(
  account: Account,
  reportRequestId: string,
  entries: readonly ListingEntry[],
): Promise<boolean> {
  const saved = await saveListings(
    account.organizationId,
    reportRequestId,
    entries,
  );
  log.info("account.listings_saved", {
    userId: account.userId,
    count: entries.length,
    saved,
  });
  return saved;
}
