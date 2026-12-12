import "server-only";
import { vercelBypassSecret } from "@/server/config";
import { log } from "@/server/log";
import { jobOriginFromEnv } from "@/use-cases/checkout/urls";
import { deepJobAuthorization } from "./deep-tokens";

/**
 * Asks the deep job route to take the next step of a deep scan (a separate function, so
 * each claim gets its own time limit). Never throws: a missed call is picked up when the
 * owner opens the report page.
 */
export async function requestDeepJobs(
  ids: string[] = [],
  doFetch: typeof fetch = fetch,
): Promise<void> {
  const headers: Record<string, string> = {
    authorization: deepJobAuthorization(),
    "content-type": "application/json",
  };
  const bypass = vercelBypassSecret();
  if (bypass) headers["x-vercel-protection-bypass"] = bypass;
  try {
    const res = await doFetch(`${jobOriginFromEnv()}/api/jobs/deep-scan`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ids }),
      signal: AbortSignal.timeout(15_000),
    });
    await res.body?.cancel().catch(() => undefined);
    if (res.status !== 202)
      log.warn("deep.request_rejected", { status: res.status });
  } catch (error) {
    log.warn("deep.request_failed", { error });
  }
}
