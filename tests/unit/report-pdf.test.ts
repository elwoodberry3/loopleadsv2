import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkPdfBytes,
  MAX_PDF_BYTES,
  pdfStateFor,
  reportPdfFilename,
  reportPdfPath,
} from "@/domain/report/pdf";
import { createSupabaseStorage } from "@/integrations/supabase-storage/client";
import { createTestStorage } from "@/integrations/supabase-storage/test-storage";
import { isStorageTestMode, storageConfig } from "@/server/config";
import { assertSafeRuntimeConfig } from "@/server/startup-checks";
import { jobOriginFromEnv } from "@/use-cases/checkout/urls";
import { pdfFooter, printUrl } from "@/use-cases/reports/pdf";
import {
  jobAuthorization,
  printToken,
  verifyJobAuthorization,
  verifyPrintToken,
} from "@/use-cases/reports/pdf-tokens";
import { verifyTestLink } from "@/use-cases/reports/pdf-storage";
import { signValue } from "@/server/security/crypto";

const ORG = "0b9f3c5e-1d2a-4c3b-9e8f-7a6b5c4d3e2f";
const SNAP = "1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const FILE = "2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f6a";
const PATH = `org/${ORG}/${SNAP}/en-v1.pdf`;

beforeEach(() => {
  vi.stubEnv("SESSION_SECRET", "unit-session-secret-0123456789abcdef0123");
  vi.stubEnv("HASH_SECRET", "unit-hash-secret-0123456789abcdef01234567");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("report PDF names and checks", () => {
  it("builds storage paths from ids only", () => {
    expect(
      reportPdfPath({
        organizationId: ORG,
        reportSnapshotId: SNAP,
        locale: "en",
        templateVersion: 1,
      }),
    ).toBe(PATH);
    expect(() =>
      reportPdfPath({
        organizationId: "acme@example.com",
        reportSnapshotId: SNAP,
        locale: "en",
        templateVersion: 1,
      }),
    ).toThrow();
    expect(() =>
      reportPdfPath({
        organizationId: ORG,
        reportSnapshotId: SNAP,
        locale: "../x",
        templateVersion: 1,
      }),
    ).toThrow();
  });

  it("names the download by the report date in the business's time zone", () => {
    // 02:30 UTC on 12 Dec is still 11 Dec in Michigan.
    const at = new Date("2026-12-12T02:30:00Z");
    expect(reportPdfFilename(at, "America/Detroit")).toBe(
      "LoopLeads-report-2026-12-11.pdf",
    );
    expect(reportPdfFilename(at, "UTC")).toBe(
      "LoopLeads-report-2026-12-12.pdf",
    );
  });

  it("accepts only real, reasonably sized PDFs", () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(checkPdfBytes(enc("%PDF-1.7 ..."))).toEqual({ ok: true });
    expect(checkPdfBytes(enc("<!doctype html>"))).toEqual({
      ok: false,
      reason: "not_pdf",
    });
    expect(checkPdfBytes(new Uint8Array())).toEqual({
      ok: false,
      reason: "empty",
    });
    const big = new Uint8Array(MAX_PDF_BYTES + 1);
    big.set(enc("%PDF-"));
    expect(checkPdfBytes(big)).toEqual({ ok: false, reason: "too_large" });
  });

  it("shows preparing, stored or failed, and spots a stalled job", () => {
    const now = new Date("2026-12-12T12:00:00Z");
    const later = new Date(now.getTime() + 60_000);
    const earlier = new Date(now.getTime() - 60_000);
    expect(pdfStateFor(null, 4, now)).toEqual({
      state: "none",
      needsWorker: false,
    });
    expect(
      pdfStateFor({ status: "stored", attempts: 1, lockedUntil: null }, 4, now),
    ).toEqual({ state: "stored", needsWorker: false });
    expect(
      pdfStateFor(
        { status: "rendering", attempts: 1, lockedUntil: later },
        4,
        now,
      ),
    ).toEqual({ state: "preparing", needsWorker: false });
    expect(
      pdfStateFor({ status: "queued", attempts: 0, lockedUntil: null }, 4, now),
    ).toEqual({ state: "preparing", needsWorker: true });
    expect(
      pdfStateFor(
        { status: "rendering", attempts: 4, lockedUntil: earlier },
        4,
        now,
      ),
    ).toEqual({ state: "failed", needsWorker: false });
    expect(
      pdfStateFor({ status: "failed", attempts: 4, lockedUntil: null }, 4, now),
    ).toEqual({ state: "failed", needsWorker: false });
  });
});

describe("print and job tokens", () => {
  it("opens one file for two minutes", () => {
    const now = Date.now();
    const token = printToken({ id: FILE, organizationId: ORG }, now);
    expect(verifyPrintToken(token, FILE, now)).toEqual({ organizationId: ORG });
    expect(verifyPrintToken(token, SNAP, now)).toBeNull();
    expect(verifyPrintToken(token, FILE, now + 121_000)).toBeNull();
    expect(verifyPrintToken(`${token}a`, FILE, now)).toBeNull();
    expect(verifyPrintToken(undefined, FILE, now)).toBeNull();
    // A job token is not a print token.
    const job = jobAuthorization(now).slice("Bearer ".length);
    expect(verifyPrintToken(job, FILE, now)).toBeNull();
  });

  it("authorizes the job route with a short-lived signed bearer token", () => {
    const now = Date.now();
    const header = jobAuthorization(now);
    expect(verifyJobAuthorization(header, now)).toBe(true);
    expect(verifyJobAuthorization(header, now + 6 * 60_000)).toBe(false);
    expect(verifyJobAuthorization(null, now)).toBe(false);
    expect(verifyJobAuthorization("Bearer nope", now)).toBe(false);
    const print = printToken({ id: FILE, organizationId: ORG }, now);
    expect(verifyJobAuthorization(`Bearer ${print}`, now)).toBe(false);
  });
});

describe("print page and footer", () => {
  it("prints in the file's language", () => {
    expect(printUrl("https://x.vercel.app", { id: FILE, locale: "en" })).toBe(
      `https://x.vercel.app/print/report-files/${FILE}`,
    );
    expect(printUrl("https://x.vercel.app", { id: FILE, locale: "es" })).toBe(
      `https://x.vercel.app/es/print/report-files/${FILE}`,
    );
  });

  it("escapes the business name in the footer and numbers the pages", () => {
    const footer = pdfFooter("en", `Bob's <script>alert(1)</script> & Sons`);
    expect(footer).not.toContain("<script>");
    expect(footer).toContain("&lt;script&gt;");
    expect(footer).toContain('<span class="pageNumber"></span>');
    expect(footer).toContain('<span class="totalPages"></span>');
    expect(pdfFooter("es", "Acme")).toContain("Página");
  });

  it("calls this exact preview deployment, never another host", () => {
    expect(
      jobOriginFromEnv({ VERCEL_URL: "loopleads-abc123.vercel.app" }),
    ).toBe("https://loopleads-abc123.vercel.app");
    expect(
      jobOriginFromEnv({ VERCEL_URL: "evil.example.com", PORT: "3100" }),
    ).toBe("http://localhost:3100");
    expect(
      jobOriginFromEnv({
        VERCEL_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://loopleads.app",
      }),
    ).toBe("https://loopleads.app");
  });
});

describe("storage configuration", () => {
  it("needs a Supabase URL and a server secret key", () => {
    const url = "https://abcd1234.supabase.co";
    expect(storageConfig({ SUPABASE_URL: url })).toBeNull();
    expect(
      storageConfig({
        SUPABASE_URL: url,
        SUPABASE_SECRET_KEY: "sb_publishable_x",
      }),
    ).toBeNull();
    expect(
      storageConfig({
        SUPABASE_URL: "https://evil.test",
        SUPABASE_SECRET_KEY: "sb_secret_x",
      }),
    ).toBeNull();
    expect(
      storageConfig({
        SUPABASE_URL: `${url}/`,
        SUPABASE_SECRET_KEY: "sb_secret_x",
      }),
    ).toEqual({ url, secretKey: "sb_secret_x", bucket: "reports" });
  });

  it("never uses local test storage on a Vercel deployment", () => {
    expect(isStorageTestMode({ STORAGE_TEST_MODE: "true" })).toBe(true);
    expect(
      isStorageTestMode({ STORAGE_TEST_MODE: "true", VERCEL_ENV: "preview" }),
    ).toBe(false);
    expect(() =>
      assertSafeRuntimeConfig({
        STORAGE_TEST_MODE: "true",
        VERCEL_ENV: "preview",
      }),
    ).toThrow(/STORAGE_TEST_MODE/);
    expect(() =>
      assertSafeRuntimeConfig({ STORAGE_TEST_MODE: "true" }),
    ).not.toThrow();
  });
});

describe("Supabase Storage client", () => {
  function fakeFetch(response: Response) {
    const calls: { url: string; init: RequestInit }[] = [];
    const doFetch = (async (
      url: string | URL | Request,
      init?: RequestInit,
    ) => {
      calls.push({ url: String(url), init: init ?? {} });
      return response;
    }) as typeof fetch;
    return { calls, doFetch };
  }

  it("uploads privately with the secret key in the apikey header only", async () => {
    const { calls, doFetch } = fakeFetch(new Response("{}", { status: 200 }));
    const storage = createSupabaseStorage({
      url: "https://abcd1234.supabase.co",
      secretKey: "sb_secret_abc",
      bucket: "reports",
      fetch: doFetch,
    });
    expect(
      await storage.upload(PATH, new Uint8Array([1]), "application/pdf"),
    ).toEqual({ ok: true });
    expect(calls[0]!.url).toBe(
      `https://abcd1234.supabase.co/storage/v1/object/reports/${PATH}`,
    );
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.apikey).toBe("sb_secret_abc");
    expect(headers.authorization).toBeUndefined();
    expect(headers["x-upsert"]).toBe("true");
  });

  it("refuses paths that are not ids", async () => {
    const { doFetch } = fakeFetch(new Response("{}"));
    const storage = createSupabaseStorage({
      url: "https://abcd1234.supabase.co",
      secretKey: "sb_secret_abc",
      bucket: "reports",
      fetch: doFetch,
    });
    await expect(
      storage.upload(
        "org/../../etc/passwd",
        new Uint8Array(),
        "application/pdf",
      ),
    ).rejects.toThrow(/invalid storage path/);
  });

  it("signs a 60-second download link with the file name", async () => {
    const { calls, doFetch } = fakeFetch(
      Response.json({ signedURL: `/object/sign/reports/${PATH}?token=abc` }),
    );
    const storage = createSupabaseStorage({
      url: "https://abcd1234.supabase.co",
      secretKey: "eyJlegacy.service.role",
      bucket: "reports",
      fetch: doFetch,
    });
    const signed = await storage.signedDownloadUrl(
      PATH,
      60,
      "LoopLeads-report-2026-12-12.pdf",
    );
    expect(signed).toEqual({
      ok: true,
      url: `https://abcd1234.supabase.co/storage/v1/object/sign/reports/${PATH}?token=abc&download=LoopLeads-report-2026-12-12.pdf`,
    });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ expiresIn: 60 });
    // A legacy service_role JWT also goes in Authorization.
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer eyJlegacy.service.role");
  });

  it("reports provider errors without throwing", async () => {
    const { doFetch } = fakeFetch(new Response("{}", { status: 503 }));
    const storage = createSupabaseStorage({
      url: "https://abcd1234.supabase.co",
      secretKey: "sb_secret_abc",
      bucket: "reports",
      fetch: doFetch,
    });
    expect(
      await storage.upload(PATH, new Uint8Array(), "application/pdf"),
    ).toEqual({
      ok: false,
      retryable: true,
      code: "storage_503",
    });
  });
});

describe("test storage links", () => {
  it("expire and cannot be forged", async () => {
    const now = Date.now();
    const storage = createTestStorage({
      dir: "/tmp/unused",
      origin: "http://localhost:3100",
      sign: (link) => signValue({ k: "teststore", ...link }),
      now: () => now,
    });
    const signed = await storage.signedDownloadUrl(
      PATH,
      60,
      "LoopLeads-report-2026-12-12.pdf",
    );
    if (!signed.ok) throw new Error("sign");
    const token = new URL(signed.url).searchParams.get("t");
    expect(verifyTestLink(token, now)).toMatchObject({ path: PATH });
    expect(verifyTestLink(token, now + 61_000)).toBeNull();
    expect(verifyTestLink(`${token}x`, now)).toBeNull();
  });
});
