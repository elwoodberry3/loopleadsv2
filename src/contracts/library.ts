/** Report statuses shown in the signed-in library (S6, change request §9.2). */
export const LIBRARY_STATUSES = [
  "awaiting_payment",
  "queued",
  "generating",
  "preparing",
  "ready",
  "failed",
  "refunded",
] as const;
export type LibraryStatus = (typeof LIBRARY_STATUSES)[number];
