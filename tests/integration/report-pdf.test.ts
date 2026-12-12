import postgres from "postgres";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createTestAuth,
  TEST_SIGN_IN_CODE,
} from "@/integrations/supabase-auth/test-provider";
import { verifySignInCode } from "@/use-cases/accounts/auth";
import { reportPdfDownload } from "@/use-cases/reports/download";
import { processReportFiles } from "@/use-cases/reports/pdf";
import {
  PRINT_TOKEN_HEADER,
  verifyPrintToken,
} from "@/use-cases/reports/pdf-tokens";
import { printableReport } from "@/use-cases/reports/print";
import { getAccountReport, listAccountReports } from "@/use-cases/reports/view";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { adminUrl, TEST_DB } from "./db-urls";
import { fillAndSubmit } from "./support/calculator";
import { captureLogs } from "./support/funnel";
import { FAKE_PDF, fakePdfDeps } from "./support/pdf";

let admin: postgres.Sql;
const provider = createTestAuth("s3-secret");
const fixture = (t: { businessName: string }) =>
  fixtureProviders(t.businessName);

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

type FileRow = {
  id: string;
  status: string;
  attempts: number;
  locale: string;
  storage_path: string | null;
  sha256: string | null;
  byte_size: number | null;
  error_code: string | null;
  organization_id: string;
  report_snapshot_id: string;
};

async function fileFor(reportRequestId: string): Promise<FileRow> {
  const [f] = await admin<FileRow[]>`
    select id, status, attempts, locale, storage_path, sha256, byte_size, error_code,
      organization_id, report_snapshot_id
    from app.report_file where report_request_id = ${reportRequestId}`;
  return f!;
}

/** A finished free report and its queued PDF. */
async function finishedReport() {
  const run = await fillAndSubmit();
  if (run.result.kind !== "submitted" || !run.result.scanRunId)
    throw new Error("submit");
  await processScanRuns(fixture, { ids: [run.result.scanRunId] });
  const [r] = await admin<
    { organization_id: string; report_request_id: string }[]
  >`select organization_id, report_request_id from app.scan_run where id = ${run.result.scanRunId}`;
  return {
    email: run.email,
    organizationId: r!.organization_id,
    reportRequestId: r!.report_request_id,
  };
}

async function accountFor(email: string) {
  const r = await verifySignInCode({
    email,
    code: TEST_SIGN_IN_CODE,
    locale: "en",
    origin: "http://localhost:3000",
    provider,
  });
  if (!r.ok) throw new Error(r.error);
  return {
    userId: r.signedIn.userId,
    organizationId: r.signedIn.organizationId,
  };
}

describe("report PDFs (S3, ADR-0010)", () => {
  it("queues one PDF with the snapshot, in the lead's language", async () => {
    const report = await finishedReport();
    const file = await fileFor(report.reportRequestId);
    expect(file).toMatchObject({
      status: "queued",
      attempts: 0,
      locale: "en",
      storage_path: null,
    });
    const [count] = await admin<{ n: number }[]>`
      select count(*)::int as n from app.report_file
      where report_request_id = ${report.reportRequestId}`;
    expect(count!.n).toBe(1);
  });

  it("prints the report page with a print token and stores the file by ids only", async () => {
    const report = await finishedReport();
    const file = await fileFor(report.reportRequestId);
    const { deps, files, calls } = fakePdfDeps();
    const result = await processReportFiles({ ids: [file.id] }, deps);
    expect(result).toEqual({ claimed: 1, stored: 1, retry: 0, failed: 0 });

    // The renderer was pointed at this file's print page, with a token for this file only.
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      `http://localhost:3000/print/report-files/${file.id}`,
    );
    const token = calls[0]!.headers[PRINT_TOKEN_HEADER]!;
    expect(verifyPrintToken(token, file.id)).toEqual({
      organizationId: report.organizationId,
    });
    expect(verifyPrintToken(token, report.reportRequestId)).toBeNull();
    expect(calls[0]!.url).not.toContain(token);
    expect(calls[0]!.footerTemplate).toContain("pageNumber");

    const stored = await fileFor(report.reportRequestId);
    const path = `org/${report.organizationId}/${stored.report_snapshot_id}/en-v2.pdf`;
    expect(stored).toMatchObject({
      status: "stored",
      storage_path: path,
      byte_size: FAKE_PDF.byteLength,
      error_code: null,
    });
    expect(stored.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect([...files.keys()]).toEqual([path]);
  });

  it("lets the print page read a file only while the worker holds it", async () => {
    const report = await finishedReport();
    const file = await fileFor(report.reportRequestId);
    let seen: Awaited<ReturnType<typeof printableReport>> = null;
    let otherLocale: Awaited<ReturnType<typeof printableReport>> = null;
    const { deps, calls } = fakePdfDeps(async (input) => {
      const token = input.headers[PRINT_TOKEN_HEADER]!;
      seen = await printableReport(token, file.id, "en");
      otherLocale = await printableReport(token, file.id, "es");
      return { ok: true, bytes: FAKE_PDF };
    });
    await processReportFiles({ ids: [file.id] }, deps);
    expect(seen).toMatchObject({ locale: "en" });
    expect(otherLocale).toBeNull();
    const token = calls[0]!.headers[PRINT_TOKEN_HEADER]!;
    // Stored now: the same token no longer opens anything.
    expect(await printableReport(token, file.id, "en")).toBeNull();
    // Forged, missing or expired tokens open nothing either.
    expect(await printableReport(`${token}x`, file.id, "en")).toBeNull();
    expect(await printableReport(null, file.id, "en")).toBeNull();
    expect(
      verifyPrintToken(token, file.id, Date.now() + 3 * 60_000),
    ).toBeNull();
  });

  it("retries a failed print, then fails for good after the last attempt", async () => {
    const report = await finishedReport();
    const file = await fileFor(report.reportRequestId);
    const { deps } = fakePdfDeps(async () => ({
      ok: false,
      code: "print_timeout",
    }));
    const { output } = await captureLogs(async () => {
      for (let i = 0; i < 4; i++)
        await processReportFiles({ ids: [file.id] }, deps);
    });
    expect(output).toContain("report_pdf.failed");
    const failed = await fileFor(report.reportRequestId);
    expect(failed).toMatchObject({
      status: "failed",
      attempts: 4,
      error_code: "print_timeout",
      storage_path: null,
    });
    // Nothing left to claim.
    expect(await processReportFiles({ ids: [file.id] }, deps)).toMatchObject({
      claimed: 0,
    });
  });

  it("refuses to store something that is not a PDF", async () => {
    const report = await finishedReport();
    const file = await fileFor(report.reportRequestId);
    const { deps, files } = fakePdfDeps(async () => ({
      ok: true,
      bytes: new TextEncoder().encode("<html>404</html>"),
    }));
    await captureLogs(() => processReportFiles({ ids: [file.id] }, deps));
    expect(await fileFor(report.reportRequestId)).toMatchObject({
      status: "queued",
      error_code: "pdf_not_pdf",
    });
    expect(files.size).toBe(0);
  });

  it("downloads only for the owner, and only once the PDF is stored", async () => {
    vi.stubEnv("STORAGE_TEST_MODE", "true");
    vi.stubEnv("VERCEL_ENV", "");
    const mine = await finishedReport();
    const theirs = await finishedReport();
    const account = await accountFor(mine.email);
    expect(account.organizationId).toBe(mine.organizationId);

    // Before the PDF exists: the page shows "preparing", the download waits.
    expect(await reportPdfDownload(account, mine.reportRequestId)).toEqual({
      kind: "not_ready",
    });
    const view = await getAccountReport(account, mine.reportRequestId);
    expect(view?.pdf.state).toBe("preparing");
    const listed = await listAccountReports(account.organizationId);
    expect(listed.find((r) => r.id === mine.reportRequestId)?.pdfStored).toBe(
      false,
    );

    const file = await fileFor(mine.reportRequestId);
    await processReportFiles({ ids: [file.id] }, fakePdfDeps().deps);

    const download = await reportPdfDownload(account, mine.reportRequestId);
    expect(download.kind).toBe("redirect");
    if (download.kind === "redirect") {
      const url = new URL(download.url);
      expect(url.pathname).toBe("/api/test-storage");
      // The link names no business and no email.
      expect(download.url).not.toContain(mine.email);
    }
    expect(
      (await getAccountReport(account, mine.reportRequestId))?.pdf.state,
    ).toBe("stored");
    const listedAfter = await listAccountReports(account.organizationId);
    expect(
      listedAfter.find((r) => r.id === mine.reportRequestId)?.pdfStored,
    ).toBe(true);

    // Another organization's report, or junk: not found, the same answer.
    expect(await reportPdfDownload(account, theirs.reportRequestId)).toEqual({
      kind: "not_found",
    });
    expect(await reportPdfDownload(account, "not-a-uuid")).toEqual({
      kind: "not_found",
    });
  });

  it("says unavailable when no storage is configured", async () => {
    vi.stubEnv("STORAGE_TEST_MODE", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    const report = await finishedReport();
    const account = await accountFor(report.email);
    const file = await fileFor(report.reportRequestId);
    await processReportFiles({ ids: [file.id] }, fakePdfDeps().deps);
    expect(await reportPdfDownload(account, report.reportRequestId)).toEqual({
      kind: "unavailable",
    });
  });

  it("leaves files queued when PDFs are not configured", async () => {
    const report = await finishedReport();
    const file = await fileFor(report.reportRequestId);
    const { output } = await captureLogs(() =>
      processReportFiles({ ids: [file.id] }, null),
    );
    expect(output).toContain("report_pdf.not_configured");
    expect(await fileFor(report.reportRequestId)).toMatchObject({
      status: "queued",
      attempts: 0,
    });
  });
});
