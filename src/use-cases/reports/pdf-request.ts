import "server-only";
import { vercelBypassSecret } from "@/server/config";
import { log } from "@/server/log";
import { jobOriginFromEnv } from "@/use-cases/checkout/urls";
import { jobAuthorization } from "./pdf-tokens";

/**
 * Asks the PDF job route to run (a separate function with the browser in it). Never
 * throws: a missed call is picked up by the report page or the cron sweep.
 */
export async function requestPdfJobs(
  ids: string[] = [],
  doFetch: typeof fetch = fetch,
): Promise<void> {
  const headers: Record<string, string> = {
    authorization: jobAuthorization(),
    "content-type": "application/json",
  };
  const bypass = vercelBypassSecret();
  if (bypass) headers["x-vercel-protection-bypass"] = bypass;
  try {
    const res = await doFetch(`${jobOriginFromEnv()}/api/jobs/report-pdf`, {
      method: "POST",
      headers,
      body: JSON.stringify({ ids }),
      signal: AbortSignal.timeout(15_000),
    });
    await res.body?.cancel().catch(() => undefined);
    if (res.status !== 202)
      log.warn("report_pdf.request_rejected", {
        status: res.status,
        // 401 with no app body usually means Vercel Deployment Protection.
        server: res.headers.get("server"),
      });
  } catch (error) {
    log.warn("report_pdf.request_failed", { error });
  }
}
