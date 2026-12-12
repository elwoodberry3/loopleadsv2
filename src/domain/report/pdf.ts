/**
 * Report PDFs (slice S3, ADR-0010): names and limits. Pure, no I/O.
 *
 * The template version is part of the stored path, so a layout change makes new files
 * instead of overwriting old ones. Bump it whenever the printed layout changes.
 */
export const PDF_TEMPLATE_VERSION = 2;

/** A report PDF larger than this is treated as a rendering fault, not stored. */
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** Queue settings for report PDFs. One print takes seconds; the lease covers a cold start. */
export const PDF_QUEUE = {
  leaseSeconds: 150,
  maxAttempts: 4,
  batch: 2,
} as const;

/** How long a download link stays valid once issued (seconds). */
export const PDF_LINK_SECONDS = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Storage path: ids only, never a business name or email. Matches the 0008 check. */
export function reportPdfPath(args: {
  organizationId: string;
  reportSnapshotId: string;
  locale: string;
  templateVersion: number;
}): string {
  const { organizationId, reportSnapshotId, locale, templateVersion } = args;
  if (!UUID.test(organizationId) || !UUID.test(reportSnapshotId))
    throw new Error("report pdf path needs lowercase uuids");
  if (!/^[a-z]{2}$/.test(locale)) throw new Error("invalid locale");
  if (!Number.isInteger(templateVersion) || templateVersion < 1)
    throw new Error("invalid template version");
  return `org/${organizationId}/${reportSnapshotId}/${locale}-v${templateVersion}.pdf`;
}

/** Download file name: the report date in the business's time zone, nothing personal. */
export function reportPdfFilename(
  generatedAt: Date,
  timeZone: string,
  kind: "baseline" | "deep" = "baseline",
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(generatedAt);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const name = kind === "deep" ? "LoopLeads-full-report" : "LoopLeads-report";
  return `${name}-${get("year")}-${get("month")}-${get("day")}.pdf`;
}

/** A rendered file must look like a PDF and fit the size limit before it is stored. */
export function checkPdfBytes(
  bytes: Uint8Array,
): { ok: true } | { ok: false; reason: "empty" | "not_pdf" | "too_large" } {
  if (bytes.byteLength === 0) return { ok: false, reason: "empty" };
  if (bytes.byteLength > MAX_PDF_BYTES)
    return { ok: false, reason: "too_large" };
  const head = String.fromCharCode(...bytes.subarray(0, 5));
  return head === "%PDF-" ? { ok: true } : { ok: false, reason: "not_pdf" };
}

export type { PdfState } from "@/contracts/report-file";
import type { PdfState } from "@/contracts/report-file";

/** Folds the file row into what the page shows. A rendering file with a dead lease and no
 * attempts left has failed for good, even if no worker recorded it yet. */
export function pdfStateFor(
  file: {
    status: "queued" | "rendering" | "stored" | "failed";
    attempts: number;
    lockedUntil: Date | null;
  } | null,
  maxAttempts: number,
  now = new Date(),
): { state: PdfState; needsWorker: boolean } {
  if (!file) return { state: "none", needsWorker: false };
  if (file.status === "stored") return { state: "stored", needsWorker: false };
  if (file.status === "failed") return { state: "failed", needsWorker: false };
  const idle = !file.lockedUntil || file.lockedUntil <= now;
  if (!idle) return { state: "preparing", needsWorker: false };
  return file.attempts < maxAttempts
    ? { state: "preparing", needsWorker: true }
    : { state: "failed", needsWorker: false };
}
