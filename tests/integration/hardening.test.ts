import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ResendClient } from "@/integrations/resend/client";
import {
  createTestAuth,
  TEST_SIGN_IN_CODE,
} from "@/integrations/supabase-auth/test-provider";
import { queueAlert } from "@/server/alerts/store";
import { tables, withOrg } from "@/server/db";
import {
  eventMeasures,
  funnelMeasures,
  generationLatency,
  lateReports,
  retentionSweep,
} from "@/server/events/store";
import { verifySignInCode } from "@/use-cases/accounts/auth";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { runRetention } from "@/use-cases/retention";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { adminUrl, TEST_DB } from "./db-urls";
import { fillAndSubmit } from "./support/calculator";
import { captureLogs } from "./support/funnel";

let admin: postgres.Sql;

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
  vi.unstubAllEnvs();
});

const eventsFor = (org: string) =>
  admin<{ name: string; kind: string | null; data: Record<string, unknown> }[]>`
    select name, kind, data from app.app_event
    where organization_id = ${org} order by occurred_at, name`;

function fakeResend() {
  const sent: { to: string; subject: string; idempotencyKey: string }[] = [];
  const client = {
    send: vi.fn(async (e: (typeof sent)[number]) => {
      sent.push(e);
      return { ok: true as const, id: `em_${sent.length}` };
    }),
  } as unknown as ResendClient;
  return {
    sent,
    resend: { client, from: "LoopLeads <no-reply@example.test>" },
  };
}

async function submitted() {
  const run = await fillAndSubmit();
  if (run.result.kind !== "submitted" || !run.result.scanRunId)
    throw new Error(run.result.kind);
  const [r] = await admin<{ id: string; organization_id: string }[]>`
    select rr.id, rr.organization_id from app.report_request rr
    join app.scan_run s on s.report_request_id = rr.id
    where s.id = ${run.result.scanRunId}`;
  return { ...run, scanRunId: run.result.scanRunId, request: r! };
}

describe("application events (§17)", () => {
  it("records the free report steps and the sign-in, with ids only", async () => {
    const s = await submitted();
    await processScanRuns((t) => fixtureProviders(t.businessName), {
      ids: [s.scanRunId],
    });
    const v = await verifySignInCode({
      email: s.email,
      code: TEST_SIGN_IN_CODE,
      locale: "en",
      origin: "https://x.vercel.app",
      provider: createTestAuth("integration-secret"),
    });
    expect(v.ok).toBe(true);
    const events = await eventsFor(s.request.organization_id);
    expect(events.map((e) => [e.name, e.kind])).toEqual(
      expect.arrayContaining([
        ["report.free.requested", "free"],
        ["report.generation.queued", "free"],
        ["report.generation.started", "free"],
        ["account.registration.completed", null],
        ["account.authentication.completed", null],
      ]),
    );
    expect(
      events.find((e) => e.name === "report.free.requested")?.data,
    ).toEqual({ channel: "campaign_landing" });
    expect(JSON.stringify(events)).not.toContain(s.email);
  });

  it("keeps each organization's events to itself", async () => {
    const a = await submitted();
    const b = await submitted();
    const seen = await withOrg(b.request.organization_id, (tx) =>
      tx.select().from(tables.appEvent),
    );
    expect(seen.length).toBeGreaterThan(0);
    expect(
      seen.every((e) => e.organizationId === b.request.organization_id),
    ).toBe(true);
    expect(seen.some((e) => e.reportRequestId === a.request.id)).toBe(false);
  });

  it("counts events and delivery times for the Measures page", async () => {
    const s = await submitted();
    const org = s.request.organization_id;
    const at = (minutesAgo: number) =>
      new Date(Date.now() - minutesAgo * 60_000).toISOString();
    await admin`insert into app.app_event (organization_id, name, report_request_id, kind, occurred_at)
      values (${org}, 'report.generation.completed', ${s.request.id}, 'free', ${at(1)})`;
    const from = new Date(Date.now() - 60 * 60_000);
    const to = new Date(Date.now() + 60_000);
    const rows = await eventMeasures(from, to);
    const requested = rows.find(
      (r) => r.name === "report.free.requested" && r.kind === "free",
    );
    expect(requested?.events).toBeGreaterThanOrEqual(1);
    const latency = await generationLatency(from, to);
    const free = latency.find((l) => l.kind === "free");
    expect(free?.reports).toBeGreaterThanOrEqual(1);
    expect(free?.p50Seconds).not.toBeNull();
  });

  it("measures cohorts: only starters in the window count, never above 100%", async () => {
    const [a, b, c] = [await submitted(), await submitted(), await submitted()];
    const ev = (
      org: string,
      name: string,
      at: string,
      report: string | null = null,
      kind: string | null = null,
    ) =>
      admin`insert into app.app_event (organization_id, name, report_request_id, kind, occurred_at)
        values (${org}, ${name}, ${report}, ${kind}, ${at})`;
    const orgA = a.request.organization_id;
    const orgB = b.request.organization_id;
    const orgC = c.request.organization_id;
    // A starts and signs in; B signs up without a recorded start; C starts and leaves.
    await ev(orgA, "account.registration.started", "2001-01-01T10:00Z");
    await ev(orgA, "account.authentication.completed", "2001-01-01T10:05Z");
    await ev(orgB, "account.registration.completed", "2001-01-01T11:00Z");
    await ev(orgB, "account.authentication.completed", "2001-01-01T11:00Z");
    await ev(orgC, "account.registration.started", "2001-01-01T12:00Z");
    // A's report finished before the window and is opened inside it; B's finishes inside
    // the window and is opened twice.
    await ev(
      orgA,
      "report.generation.completed",
      "2000-12-30T10:00Z",
      a.request.id,
      "free",
    );
    await ev(orgA, "report.viewed", "2001-01-01T13:00Z", a.request.id);
    await ev(
      orgB,
      "report.generation.completed",
      "2001-01-01T14:00Z",
      b.request.id,
      "free",
    );
    await ev(orgB, "report.viewed", "2001-01-01T14:01Z", b.request.id);
    await ev(orgB, "report.viewed", "2001-01-01T15:00Z", b.request.id);
    const rows = await funnelMeasures(
      new Date("2001-01-01T00:00Z"),
      new Date("2001-01-02T00:00Z"),
    );
    const get = (m: string) => rows.find((r) => r.measure === m);
    expect(get("account_creation")).toEqual({
      measure: "account_creation",
      numerator: 1,
      denominator: 2,
    });
    expect(get("retrieval")).toEqual({
      measure: "retrieval",
      numerator: 1,
      denominator: 1,
    });
    expect(get("pdf_download")).toEqual({
      measure: "pdf_download",
      numerator: 0,
      denominator: 1,
    });
    expect(get("payment_success")).toBeUndefined();
    expect(get("notification_success")).toBeUndefined();
  });

  it("refuses an unknown event name at the database", async () => {
    const s = await submitted();
    await expect(
      admin`insert into app.app_event (organization_id, name)
        values (${s.request.organization_id}, 'page.scrolled')`,
    ).rejects.toThrow(/app_event_name_check/);
  });
});

describe("alerts (S8)", () => {
  it("queues one alert per subject and emails it to ALERT_EMAIL with ids only", async () => {
    vi.stubEnv("ALERT_EMAIL", "alerts@example.test");
    const s = await submitted();
    const org = s.request.organization_id;
    const subject = randomUUID();
    const first = await queueAlert(org, "report_late", subject, {
      reportRequestId: s.request.id,
      detail: "free",
    });
    const again = await queueAlert(org, "report_late", subject);
    expect(first).not.toBeNull();
    expect(again).toBeNull();
    const { sent, resend } = fakeResend();
    await captureLogs(() =>
      drainOutbox({ ids: [first!], resend, hubspot: null }),
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: "alerts@example.test",
      subject: "[LoopLeads alert] A report is late",
    });
    expect(JSON.stringify(sent)).not.toContain(s.email);
  });

  it("a report email that gives up records a failed notification and alerts once", async () => {
    vi.stubEnv("ALERT_EMAIL", "alerts@example.test");
    const s = await submitted();
    const org = s.request.organization_id;
    const [ev] = await admin<{ id: string }[]>`
      insert into app.integration_event (organization_id, provider, kind, dedupe_key, payload, attempts)
      values (${org}, 'resend', 'resend.email.report_ready', ${`test.ready:${randomUUID()}`},
        ${admin.json({ reportRequestId: s.request.id, origin: "https://x.vercel.app" })}, 9)
      returning id`;
    const failing = {
      client: {
        send: async () => ({
          ok: false as const,
          retryable: false,
          code: "rejected",
        }),
      } as unknown as ResendClient,
      from: "x@example.test",
    };
    await captureLogs(() =>
      drainOutbox({ ids: [ev!.id], resend: failing, hubspot: null }),
    );
    const events = await eventsFor(org);
    expect(events.map((e) => e.name)).toContain("report.notification.failed");
    const alerts = await admin<{ n: number }[]>`
      select count(*)::int as n from app.integration_event
      where organization_id = ${org} and kind = 'resend.email.alert'
        and payload->>'alert' = 'outbox_dead'`;
    expect(alerts[0]!.n).toBe(1);
  });
});

describe("late reports (DEC-011)", () => {
  it("lists a free report with no PDF after 5 minutes", async () => {
    const s = await submitted();
    await admin`update app.report_request set created_at = now() - interval '10 minutes'
      where id = ${s.request.id}`;
    const late = await lateReports(5, 45);
    expect(late).toContainEqual({
      reportRequestId: s.request.id,
      organizationId: s.request.organization_id,
      kind: "free",
    });
  });
});

describe("retention (DEC-009)", () => {
  it("counts in a dry run and deletes only when applied", async () => {
    const s = await submitted();
    const key = `test:${randomUUID()}`;
    await admin`insert into app.rate_limit_bucket (key_hash, window_start, count)
      values (${key}, now() - interval '3 days', 1)`;
    await admin`update app.intake_session set expires_at = now() - interval '40 days'
      where organization_id = ${s.request.organization_id}`;

    const dry = await captureLogs(() => runRetention(false));
    expect(dry.result.applied).toBe(false);
    expect(dry.result.counts.rate_limit_bucket).toBeGreaterThanOrEqual(1);
    expect(dry.result.counts.intake_session).toBeGreaterThanOrEqual(1);
    expect(dry.result.counts).toHaveProperty("stale_lead_review");
    const still =
      await admin`select 1 from app.rate_limit_bucket where key_hash = ${key}`;
    expect(still).toHaveLength(1);

    await retentionSweep(true);
    expect(
      await admin`select 1 from app.rate_limit_bucket where key_hash = ${key}`,
    ).toHaveLength(0);
    expect(
      await admin`select 1 from app.intake_session where organization_id = ${s.request.organization_id}`,
    ).toHaveLength(0);
    // The report itself is untouched.
    expect(
      await admin`select 1 from app.report_request where id = ${s.request.id}`,
    ).toHaveLength(1);
  });
});
