import "server-only";
import { z } from "zod";
import { signValue, verifySignedValue } from "@/server/security/crypto";

const TTL_MS = 5 * 60_000;
const schema = z.object({ k: z.literal("deepjob"), e: z.number().int() });

/** Authorizes a call to the deep job route (from the app itself). */
export function deepJobAuthorization(now = Date.now()): string {
  return `Bearer ${signValue({ k: "deepjob", e: now + TTL_MS })}`;
}

export function verifyDeepJobAuthorization(
  header: string | null,
  now = Date.now(),
): boolean {
  if (!header?.startsWith("Bearer ")) return false;
  const parsed = schema.safeParse(verifySignedValue(header.slice(7)));
  return parsed.success && parsed.data.e >= now;
}
