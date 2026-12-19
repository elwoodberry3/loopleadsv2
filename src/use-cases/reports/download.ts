import "server-only";
import { trackEvent } from "@/server/events/store";
import { z } from "zod";
import { loadReportPdf } from "@/server/reports/file-store";
import { loadDeepState } from "@/server/scan/deep-store";
import { loadReportById } from "@/server/scan/store";
import { hmacKey } from "@/server/security/crypto";
import { withinRateLimit } from "@/server/security/rate-limit";
import { pdfDownloadUrl, reportStorage } from "./pdf-storage";

/** Download links one account may ask for in ten minutes. */
const DOWNLOAD_LIMIT = { windowSeconds: 600, max: 30 } as const;

export type PdfDownload =
  | { kind: "redirect"; url: string }
  | { kind: "not_found" }
  | { kind: "not_ready" }
  | { kind: "rate_limited" }
  | { kind: "unavailable" };

/**
 * A short-lived link to the report PDF, for the signed-in owner only (ADR-0010). Another
 * organization's report, or an unknown id, is "not found", the same as on the report page.
 */
export async function reportPdfDownload(
  account: { userId: string; organizationId: string },
  reportRequestId: string,
  which: "baseline" | "deep" = "baseline",
): Promise<PdfDownload> {
  if (!z.uuid().safeParse(reportRequestId).success)
    return { kind: "not_found" };
  const report = await loadReportById(account.organizationId, reportRequestId);
  if (report.state === "none") return { kind: "not_found" };
  if (report.state !== "ready") return { kind: "not_ready" };
  let dated = {
    generatedAt: report.report.generatedAt,
    region: report.report.business.region,
  };
  if (which === "deep") {
    const deep = await loadDeepState(account.organizationId, reportRequestId);
    if (deep.state !== "ready") return { kind: "not_ready" };
    dated = {
      generatedAt: deep.report.generatedAt,
      region: deep.report.business.region,
    };
  }
  const file = await loadReportPdf(
    account.organizationId,
    reportRequestId,
    which,
  );
  if (file?.status !== "stored" || !file.storagePath)
    return { kind: "not_ready" };
  const allowed = await withinRateLimit(
    hmacKey("pdfdownload", account.userId),
    DOWNLOAD_LIMIT.windowSeconds,
    DOWNLOAD_LIMIT.max,
  );
  if (!allowed) return { kind: "rate_limited" };
  const storage = reportStorage();
  if (!storage) return { kind: "unavailable" };
  const url = await pdfDownloadUrl(
    storage,
    { storagePath: file.storagePath },
    dated,
    which,
  );
  if (!url) return { kind: "unavailable" };
  await trackEvent(account.organizationId, "report.downloaded", {
    reportRequestId,
    kind: which === "deep" ? "full" : "free",
  });
  return { kind: "redirect", url };
}
