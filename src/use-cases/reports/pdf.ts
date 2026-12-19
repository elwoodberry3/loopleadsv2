import "server-only";
import type { ReportKind } from "@/contracts/events";
import { trackEvent } from "@/server/events/store";
import { createTranslator } from "next-intl";
import en from "@/content/messages/en.json";
import es from "@/content/messages/es.json";
import type { Locale } from "@/contracts/locale";
import { escapeHtml } from "@/domain/email/render";
import { checkPdfBytes, PDF_QUEUE, reportPdfPath } from "@/domain/report/pdf";
import {
  createChromiumRenderer,
  type PdfRenderer,
} from "@/integrations/pdf/chromium";
import type { FileStorage } from "@/integrations/supabase-storage/types";
import { pdfChromiumPath, vercelBypassSecret } from "@/server/config";
import { log } from "@/server/log";
import {
  claimReportFiles,
  endFailedFileAttempt,
  loadPrintReport,
  markReportFileStored,
  type ClaimedReportFile,
} from "@/server/reports/file-store";
import {
  queueDeepReadyEmails,
  queueReportReadyEmails,
} from "@/server/reports/notify-store";
import { sha256Bytes } from "@/server/security/crypto";
import { jobOriginFromEnv, siteOriginFromEnv } from "@/use-cases/checkout/urls";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { PRINT_TOKEN_HEADER, printToken } from "./pdf-tokens";
import { reportStorage } from "./pdf-storage";

const MESSAGES = { en, es } as const;

export type PdfDeps = { renderer: PdfRenderer; storage: FileStorage };

function defaultDeps(): PdfDeps | null {
  const storage = reportStorage();
  if (!storage) return null;
  return {
    storage,
    renderer: createChromiumRenderer({
      executablePath: pdfChromiumPath(),
      serverless: !!process.env.VERCEL,
    }),
  };
}

/** The print page for a file, in the file's language. */
export function printUrl(origin: string, file: { id: string; locale: Locale }) {
  const prefix = file.locale === "en" ? "" : `/${file.locale}`;
  return `${origin}${prefix}/print/report-files/${file.id}`;
}

/** Footer printed on every page: business name and page numbers, escaped. */
export function pdfFooter(locale: Locale, businessName: string): string {
  const t = createTranslator({
    locale,
    messages: MESSAGES[locale],
    namespace: "pdf",
  });
  const page = escapeHtml(t("footerPage", { page: "\u0001", total: "\u0002" }))
    .replace("\u0001", '<span class="pageNumber"></span>')
    .replace("\u0002", '<span class="totalPages"></span>');
  return `<div style="width:100%;margin:0 0.5in;display:flex;justify-content:space-between;font-family:Helvetica,Arial,sans-serif;font-size:8px;color:#38434F"><span>${escapeHtml(
    t("footer", { business: businessName }),
  )}</span><span>${page}</span></div>`;
}

async function processOne(file: ClaimedReportFile, deps: PdfDeps) {
  const final = file.attempts >= PDF_QUEUE.maxAttempts;
  /** Free or full, known once the snapshot is read (for the §17 events). */
  let kind: ReportKind | null = null;
  const fail = async (
    code: string,
    extra: { stage?: string; detail?: string } = {},
  ) => {
    log.error("report_pdf.failed", {
      reportFileId: file.id,
      attempt: file.attempts,
      final,
      code,
      ...extra,
    });
    await endFailedFileAttempt({
      organizationId: file.organizationId,
      reportFileId: file.id,
      errorCode: code,
      final,
    }).catch((e: unknown) =>
      log.error("report_pdf.release_failed", {
        reportFileId: file.id,
        error: e,
      }),
    );
    if (final && kind)
      await trackEvent(file.organizationId, "report.generation.failed", {
        reportRequestId: file.reportRequestId,
        kind,
        data: { stage: "pdf" },
      });
    return final ? ("failed" as const) : ("retry" as const);
  };
  try {
    const print = await loadPrintReport(file.organizationId, file.id);
    if (!print) return await fail("snapshot_missing");
    kind = "questionVersion" in print.report ? "full" : "free";
    const origin = jobOriginFromEnv();
    const headers: Record<string, string> = {
      [PRINT_TOKEN_HEADER]: printToken(file),
    };
    const bypass = vercelBypassSecret();
    if (bypass) headers["x-vercel-protection-bypass"] = bypass;
    const rendered = await deps.renderer({
      url: printUrl(origin, file),
      headers,
      footerTemplate: pdfFooter(file.locale, print.report.business.name),
    });
    if (!rendered.ok)
      return await fail(rendered.code, {
        stage: rendered.stage,
        detail: rendered.detail,
      });
    const check = checkPdfBytes(rendered.bytes);
    if (!check.ok) return await fail(`pdf_${check.reason}`);
    const path = reportPdfPath({
      organizationId: file.organizationId,
      reportSnapshotId: file.reportSnapshotId,
      locale: file.locale,
      templateVersion: file.templateVersion,
    });
    const upload = await deps.storage.upload(
      path,
      rendered.bytes,
      "application/pdf",
    );
    if (!upload.ok) return await fail(upload.code);
    const stored = await markReportFileStored(file.organizationId, file.id, {
      storagePath: path,
      byteSize: rendered.bytes.byteLength,
      sha256: sha256Bytes(rendered.bytes),
    });
    if (!stored) return await fail("lease_lost");
    log.info("report_pdf.stored", {
      reportFileId: file.id,
      bytes: rendered.bytes.byteLength,
      attempt: file.attempts,
    });
    // Report and its PDF are available: the generation is complete (§17).
    await trackEvent(file.organizationId, "report.generation.completed", {
      reportRequestId: file.reportRequestId,
      kind,
    });
    // The report now counts as ready (ADR-0010): tell an existing account.
    await notifyReportReady(file.organizationId);
    return "stored" as const;
  } catch (error) {
    log.error("report_pdf.error", { reportFileId: file.id, error });
    return fail(
      error instanceof Error ? error.message.slice(0, 60) : "unknown",
    );
  }
}

/**
 * Claims and renders due report PDFs (all of them, or only `ids`). Runs in the PDF job
 * route, never inside a page request. Without storage configured, files stay queued.
 */
export async function processReportFiles(
  opts: { ids?: string[] } = {},
  deps: PdfDeps | null = defaultDeps(),
) {
  if (!deps) {
    log.warn("report_pdf.not_configured", {
      storage: false,
      ids: opts.ids?.length ?? 0,
    });
    return { claimed: 0, stored: 0, retry: 0, failed: 0 };
  }
  const files = await claimReportFiles(
    PDF_QUEUE.batch,
    PDF_QUEUE.leaseSeconds,
    PDF_QUEUE.maxAttempts,
    opts.ids,
  );
  log.info("report_pdf.job", {
    claimed: files.length,
    requested: opts.ids?.length ?? 0,
  });
  // One at a time: each print starts a browser, and the function has two CPUs at most.
  const results = [];
  for (const f of files) results.push(await processOne(f, deps));
  return {
    claimed: files.length,
    stored: results.filter((r) => r === "stored").length,
    retry: results.filter((r) => r === "retry").length,
    failed: results.filter((r) => r === "failed").length,
  };
}

async function notifyReportReady(organizationId: string): Promise<void> {
  try {
    const origin = siteOriginFromEnv();
    const ids = [
      ...(await queueReportReadyEmails(organizationId, origin)),
      ...(await queueDeepReadyEmails(organizationId, origin)),
    ];
    if (ids.length) await drainOutbox({ ids });
  } catch (error) {
    // The PDF is stored either way; a missed email never fails the job.
    log.error("report_pdf.notify_failed", { error });
  }
}
