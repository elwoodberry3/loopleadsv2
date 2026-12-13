import { cronSecret } from "@/server/config";
import { safeEqual } from "@/server/security/crypto";
import { drainOutbox, type DrainSummary } from "./drain";

/** Vercel Cron calls with `Authorization: Bearer <CRON_SECRET>`. */
export function verifyCronAuthorization(
  authorization: string | null,
): { status: 200 } | { status: 401 | 503; body: { error: string } } {
  const secret = cronSecret();
  if (!secret) return { status: 503, body: { error: "cron_not_configured" } };
  if (!authorization || !safeEqual(authorization, `Bearer ${secret}`))
    return { status: 401, body: { error: "unauthorized" } };
  return { status: 200 };
}

export async function runOutboxCron(
  authorization: string | null,
): Promise<
  | { status: 200; body: DrainSummary }
  | { status: 401 | 503; body: { error: string } }
> {
  const auth = verifyCronAuthorization(authorization);
  if (auth.status !== 200) return auth;
  return { status: 200, body: await drainOutbox() };
}
