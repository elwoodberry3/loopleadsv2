import "server-only";
import { stateTimeZone } from "@/contracts/us-time-zones";
import { PDF_LINK_SECONDS, reportPdfFilename } from "@/domain/report/pdf";
import { createSupabaseStorage } from "@/integrations/supabase-storage/client";
import {
  createTestStorage,
  readTestFile,
  testStorageDir,
  type TestLink,
} from "@/integrations/supabase-storage/test-storage";
import type { FileStorage } from "@/integrations/supabase-storage/types";
import { isStorageTestMode, storageConfig } from "@/server/config";
import { log } from "@/server/log";
import { signValue, verifySignedValue } from "@/server/security/crypto";
import { z } from "zod";
import { siteOriginFromEnv } from "@/use-cases/checkout/urls";

/** Storage for report PDFs: local files in test mode, Supabase otherwise, or null. */
export function reportStorage(env = process.env): FileStorage | null {
  if (isStorageTestMode(env))
    return createTestStorage({
      dir: testStorageDir(env),
      origin: siteOriginFromEnv(env),
      sign: (link: TestLink) => signValue({ k: "teststore", ...link }),
    });
  const config = storageConfig(env);
  return config ? createSupabaseStorage(config) : null;
}

/** A short-lived download link for a stored PDF, named by the report date. */
export async function pdfDownloadUrl(
  storage: FileStorage,
  file: { storagePath: string },
  report: { generatedAt: string; region: string },
  kind: "baseline" | "deep" = "baseline",
): Promise<string | null> {
  const signed = await storage.signedDownloadUrl(
    file.storagePath,
    PDF_LINK_SECONDS,
    reportPdfFilename(
      new Date(report.generatedAt),
      stateTimeZone(report.region),
      kind,
    ),
  );
  if (!signed.ok) {
    log.error("report_pdf.sign_failed", { code: signed.code });
    return null;
  }
  return signed.url;
}

const testLinkSchema = z.object({
  k: z.literal("teststore"),
  path: z.string(),
  filename: z.string(),
  exp: z.number().int(),
});

/** The file a test-storage link points at, while it is valid (test mode only). */
export function verifyTestLink(
  token: string | null,
  now = Date.now(),
): TestLink | null {
  const parsed = testLinkSchema.safeParse(verifySignedValue(token));
  if (!parsed.success || parsed.data.exp < now) return null;
  const { path, filename, exp } = parsed.data;
  return { path, filename, exp };
}

/** A test-mode file for a signed, unexpired link, or null (and always null outside test mode). */
export async function testStorageFile(
  token: string | null,
): Promise<{ bytes: Uint8Array; filename: string } | null> {
  if (!isStorageTestMode()) return null;
  const link = verifyTestLink(token);
  if (!link) return null;
  const bytes = await readTestFile(testStorageDir(), link.path);
  return bytes ? { bytes, filename: link.filename } : null;
}
