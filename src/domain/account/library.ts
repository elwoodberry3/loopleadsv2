/**
 * Status of each report in the signed-in library (S6, change request §9.2). One free row per
 * report request and, once a purchase exists, one full-report row. Payment, building and the
 * PDF are kept apart so "paid but nothing to show" is never ambiguous (CR §11.3).
 */
export { LIBRARY_STATUSES, type LibraryStatus } from "@/contracts/library";
import type { LibraryStatus } from "@/contracts/library";

export type FreeRow = {
  /** report_request.status */
  status: "pending" | "scanning" | "ready" | "failed";
  pdfStored: boolean;
};

export type FullRow = {
  purchase: "pending" | "paid" | "failed" | "refunded" | null;
  /** The 24-hour refund was asked of Stripe (S5); Stripe confirms it later. */
  refundRequested: boolean;
  /** Latest deep scan_run, if any. */
  run: {
    status: "queued" | "running" | "partial" | "complete" | "failed";
    started: boolean;
    errorCode: string | null;
  } | null;
  snapshot: boolean;
  pdfStored: boolean;
};

export function freeStatus(r: FreeRow): LibraryStatus {
  if (r.status === "failed") return "failed";
  if (r.status === "ready") return r.pdfStored ? "ready" : "preparing";
  return "generating";
}

/** Null when there is no full report to show (no purchase, or a failed payment). */
export function fullStatus(r: FullRow): LibraryStatus | null {
  if (!r.purchase || r.purchase === "failed") return null;
  if (r.purchase === "pending") return "awaiting_payment";
  if (
    r.purchase === "refunded" ||
    r.refundRequested ||
    r.run?.errorCode === "refunded"
  )
    return "refunded";
  if (r.snapshot) return r.pdfStored ? "ready" : "preparing";
  if (!r.run || !r.run.started) return "queued";
  // A failed attempt is retried by the hourly check until the 24-hour refund (S5).
  if (r.run.status === "failed") return "failed";
  return r.run.status === "queued" ? "queued" : "generating";
}

/** Statuses that change on their own, so the library refreshes while one is showing. */
export function isMoving(s: LibraryStatus | null): boolean {
  return s === "queued" || s === "generating" || s === "preparing";
}
