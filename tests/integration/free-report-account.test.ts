import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ResendClient } from "@/integrations/resend/client";
import {
  createTestAuth,
  TEST_SIGN_IN_CODE,
} from "@/integrations/supabase-auth/test-provider";
import { verifySignInCode } from "@/use-cases/accounts/auth";
import { submittedSessionEmail } from "@/use-cases/intake/calculator";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { processReportFiles } from "@/use-cases/reports/pdf";
import { getAccountReport } from "@/use-cases/reports/view";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { adminUrl, TEST_DB } from "./db-urls";
import { fillAndSubmit } from "./support/calculator";
import { captureLogs, uniqueEmail, uniqueZip } from "./support/funnel";
import { fakePdfDeps } from "./support/pdf";

let admin: postgres.Sql;
const provider = createTestAuth("s2-secret");
const origin = "https://loopleads-git-s2-loop-leads.vercel.app";
const fixture = (t: { businessName: string }) =>
  fixtureProviders(t.businessName);

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

/** Prints the request's PDF with the fake renderer (the report is ready once it is stored). */
async function storePdf(reportRequestId: string) {
  const [f] = await admin<{ id: string }[]>`
    select id from app.report_file where report_request_id = ${reportRequestId}`;
  await processReportFiles({ ids: [f!.id] }, fakePdfDeps().deps);
}

async function requestFor(scanRunId: string) {
  const [r] = await admin<
    { organization_id: string; report_request_id: string }[]
  >`
    select organization_id, report_request_id from app.scan_run where id = ${scanRunId}`;
  return {
    organizationId: r!.organization_id,
    reportRequestId: r!.report_request_id,
  };
}

function fakeResend() {
  const sent: {
    to: string;
    subject: string;
    html: string;
    idempotencyKey: string;
  }[] = [];
  const client = {
    send: vi.fn(async (e: (typeof sent)[number]) => {
      sent.push(e);
      return { ok: true as const, id: `em_${sent.length}` };
    }),
  } as unknown as ResendClient;
  return {
    sent,
    resend: { client, from: "LoopLeads <no-reply@loopleads.app>" },
  };
}

const signIn = async (email: string) => {
  const r = await verifySignInCode({
    email,
    code: TEST_SIGN_IN_CODE,
    locale: "en",
    origin,
    provider,
  });
  if (!r.ok) throw new Error(r.error);
  return r.signedIn;
};

describe("free report limit (DEC-008)", () => {
  it("sends the same customer back to their report and refuses another organization", async () => {
    const zip = uniqueZip();
    const email = uniqueEmail("Limit");
    const first = await fillAndSubmit({
      email,
      businessName: "Acme Heating & Air LLC",
      zip,
    });
    if (first.result.kind !== "submitted" || !first.result.scanRunId)
      throw new Error("first");
    const { reportRequestId } = await requestFor(first.result.scanRunId);

    // Same email (same organization), same business written differently: the same report.
    const again = await fillAndSubmit({
      email,
      businessName: "ACME heating and air",
      zip,
    });
    expect(again.result).toEqual({ kind: "existing_report", reportRequestId });

    // A different email (another organization): refused, with nothing about the first.
    const other = await fillAndSubmit({
      businessName: "Acme Heating & Air",
      zip,
    });
    expect(other.result).toEqual({ kind: "error", formError: "limit_reached" });

    // A different ZIP is a different business.
    const elsewhere = await fillAndSubmit({
      businessName: "Acme Heating & Air",
      zip: uniqueZip(),
    });
    expect(elsewhere.result.kind).toBe("submitted");
  });
});

describe("free report in the account (ADR-0010)", () => {
  it("shows a report only to its own organization", async () => {
    const a = await fillAndSubmit();
    const b = await fillAndSubmit();
    if (a.result.kind !== "submitted" || b.result.kind !== "submitted")
      throw new Error("submit");
    const ra = await requestFor(a.result.scanRunId!);
    const rb = await requestFor(b.result.scanRunId!);
    expect(await getAccountReport(ra, ra.reportRequestId)).toMatchObject({
      report: { state: "queued", reportRequestId: ra.reportRequestId },
    });
    expect(await getAccountReport(ra, rb.reportRequestId)).toBeNull();
    expect(await getAccountReport(ra, "not-a-uuid")).toBeNull();
    expect(await submittedSessionEmail(a.token)).toBe(a.email);
  });

  it("emails 'report ready' once: at sign-up when the report finished first", async () => {
    const run = await fillAndSubmit();
    if (run.result.kind !== "submitted") throw new Error("submit");
    const { reportRequestId } = await requestFor(run.result.scanRunId!);
    await processScanRuns(fixture, { ids: [run.result.scanRunId!] });
    // No account yet: printing the PDF queues no email.
    await storePdf(reportRequestId);
    const before = await admin<{ n: number }[]>`
      select count(*)::int as n from app.integration_event
      where dedupe_key = ${`resend.report_ready:${reportRequestId}`}`;
    expect(before[0]!.n).toBe(0);

    const signedIn = await signIn(run.email);
    expect(signedIn.notifyEventIds).toHaveLength(2);
    const { sent, resend } = fakeResend();
    const { output } = await captureLogs(() =>
      drainOutbox({ hubspot: null, resend, ids: signedIn.notifyEventIds }),
    );
    const ready = sent.find((m) => m.subject.includes("is ready"));
    expect(ready).toMatchObject({
      to: run.email,
      subject: "Your LoopLeads report for Scan Test Heating & Air is ready",
      idempotencyKey: `report-ready-${reportRequestId}`,
    });
    expect(ready!.html).toContain(
      `${origin}/account/reports/${reportRequestId}`,
    );
    expect(output).not.toContain(run.email);

    // Signing in again queues nothing new.
    expect((await signIn(run.email)).notifyEventIds).toEqual([]);
  });

  it("emails 'report ready' when the scan finishes after the account exists", async () => {
    const run = await fillAndSubmit();
    if (run.result.kind !== "submitted") throw new Error("submit");
    const { reportRequestId } = await requestFor(run.result.scanRunId!);
    await signIn(run.email);
    await processScanRuns(fixture, { ids: [run.result.scanRunId!] });
    // The scan alone does not make the report ready: the PDF must be stored first.
    const waiting = await admin<{ n: number }[]>`
      select count(*)::int as n from app.integration_event
      where dedupe_key = ${`resend.report_ready:${reportRequestId}`}`;
    expect(waiting[0]!.n).toBe(0);
    await storePdf(reportRequestId);
    const rows = await admin<{ kind: string; payload: { origin: string } }[]>`
      select kind, payload from app.integration_event
      where dedupe_key = ${`resend.report_ready:${reportRequestId}`}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.kind).toBe("resend.email.report_ready");
    expect(rows[0]!.payload.origin).toMatch(/^http/);
  });
});
