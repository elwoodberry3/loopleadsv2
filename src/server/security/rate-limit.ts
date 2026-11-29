import "server-only";
import { hitRateLimit } from "@/server/db";

/** Fixed-window counter in Postgres. Returns false once `max` hits are exceeded in the window. */
export function withinRateLimit(
  keyHash: string,
  windowSeconds: number,
  max: number,
): Promise<boolean> {
  return hitRateLimit(keyHash, windowSeconds, max);
}
