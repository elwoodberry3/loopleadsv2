/** Bounded retries for outbox deliveries to third parties. */
export const MAX_ATTEMPTS = 8;

/** Delay before attempt n+1, after n failed attempts (n starts at 1). */
const BACKOFF_SECONDS = [
  60,
  5 * 60,
  15 * 60,
  60 * 60,
  3 * 60 * 60,
  6 * 60 * 60,
  12 * 60 * 60,
];

export type DeliveryFailure = { retryable: boolean; code: string };

export type RetryDecision =
  { status: "pending"; nextAttemptAt: Date } | { status: "dead" };

export function decideRetry(
  attempts: number,
  failure: DeliveryFailure,
  now: Date,
): RetryDecision {
  if (!failure.retryable || attempts >= MAX_ATTEMPTS) return { status: "dead" };
  const index = Math.min(Math.max(attempts, 1), BACKOFF_SECONDS.length) - 1;
  const delay =
    BACKOFF_SECONDS[index] ?? BACKOFF_SECONDS[BACKOFF_SECONDS.length - 1]!;
  return {
    status: "pending",
    nextAttemptAt: new Date(now.getTime() + delay * 1000),
  };
}

/** Maps an HTTP status from a provider to a retry classification. */
export function classifyHttpStatus(status: number): DeliveryFailure {
  if (status === 429) return { retryable: true, code: "http_429" };
  if (status === 423) return { retryable: true, code: "http_423" };
  // Auth problems are fixed by configuration; retry within the bound so a corrected
  // key picks the event up again.
  if (status === 401 || status === 403)
    return { retryable: true, code: `http_${status}` };
  if (status >= 500) return { retryable: true, code: `http_${status}` };
  return { retryable: false, code: `http_${status}` };
}
