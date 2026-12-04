import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_ATTEMPTS } from "@/domain/outbox/retry-policy";
import { claimIntegrationEvents } from "@/server/outbox/store";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { runOutboxCron } from "@/use-cases/outbox/cron";
import { adminUrl, TEST_DB } from "./db-urls";
import {
  captureLogs,
  fakeHubSpot,
  submit,
  touchCookie,
  uniqueEmail,
} from "./support/funnel";

let admin: postgres.Sql;
beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

async function newEvent(email = uniqueEmail("Outbox"), cookies = {}) {
  const result = await submit(
    { email, category: "roofing", marketingConsent: "on" },
    { cookies },
  );
  if (result.kind !== "accepted")
    throw new Error(`expected accepted, got ${result.kind}`);
  return { email, eventId: result.outboxEventId };
}

async function eventRow(id: string) {
  const [row] = await admin<
    {
      status: string;
      attempts: number;
      next_attempt_at: Date;
      last_error_code: string | null;
      processed_at: Date | null;
    }[]
  >`select status, attempts, next_attempt_at, last_error_code, processed_at from app.integration_event where id = ${id}`;
  return row!;
}

describe("HubSpot outbox drain", () => {
  it("delivers an event once, with the email read at send time", async () => {
    const { email, eventId } = await newEvent(uniqueEmail("Deliver"), {
      attributionFirst: touchCookie({ utm_source: "google", gclid: "g1" }),
    });
    const hs = fakeHubSpot({ ok: true, contactId: "101" });
    const summary = await drainOutbox({ hubspot: hs.client, ids: [eventId] });
    expect(summary).toMatchObject({ claimed: 1, done: 1, retried: 0, dead: 0 });
    expect(hs.upsertContactByEmail).toHaveBeenCalledTimes(1);
    const [sentEmail, props] = hs.upsertContactByEmail.mock.calls[0]!;
    expect(sentEmail).toBe(email);
    expect(props).toMatchObject({
      ll_category: "roofing",
      ll_first_utm_source: "google",
      ll_gclid_present: "true",
      ll_marketing_consent: "true",
    });
    expect(props).not.toHaveProperty("lifecyclestage");
    expect((await eventRow(eventId)).status).toBe("done");

    const again = await drainOutbox({ hubspot: hs.client, ids: [eventId] });
    expect(again.claimed).toBe(0);
    expect(hs.upsertContactByEmail).toHaveBeenCalledTimes(1);
  });

  it("schedules a retry with backoff on a retryable failure", async () => {
    const { eventId } = await newEvent();
    const hs = fakeHubSpot({ ok: false, retryable: true, code: "http_503" });
    const before = Date.now();
    const summary = await drainOutbox({ hubspot: hs.client, ids: [eventId] });
    expect(summary).toMatchObject({ claimed: 1, retried: 1 });
    const row = await eventRow(eventId);
    expect(row).toMatchObject({
      status: "pending",
      attempts: 1,
      last_error_code: "http_503",
    });
    expect(row.next_attempt_at.getTime()).toBeGreaterThanOrEqual(
      before + 55_000,
    );
    // Not due yet: a second sweep leaves it alone.
    expect(
      (await drainOutbox({ hubspot: hs.client, ids: [eventId] })).claimed,
    ).toBe(0);
  });

  it("gives up after the maximum number of attempts", async () => {
    const { eventId } = await newEvent();
    await admin`update app.integration_event set attempts = ${MAX_ATTEMPTS - 1} where id = ${eventId}`;
    const hs = fakeHubSpot({ ok: false, retryable: true, code: "http_429" });
    const summary = await drainOutbox({ hubspot: hs.client, ids: [eventId] });
    expect(summary.dead).toBe(1);
    expect(await eventRow(eventId)).toMatchObject({
      status: "dead",
      attempts: MAX_ATTEMPTS,
    });
  });

  it("marks a non-retryable failure dead immediately", async () => {
    const { eventId } = await newEvent();
    const hs = fakeHubSpot({ ok: false, retryable: false, code: "http_400" });
    await drainOutbox({ hubspot: hs.client, ids: [eventId] });
    expect(await eventRow(eventId)).toMatchObject({
      status: "dead",
      attempts: 1,
      last_error_code: "http_400",
    });
  });

  it("survives a HubSpot client that throws, and logs no email", async () => {
    const { email, eventId } = await newEvent();
    const hs = fakeHubSpot(async () => {
      throw new Error(`boom for ${email}`);
    });
    const { result, output } = await captureLogs(() =>
      drainOutbox({ hubspot: hs.client, ids: [eventId] }),
    );
    expect(result.claimed).toBe(1);
    expect(output).not.toContain(email);
    // The lease expires, so a later sweep retries it.
    expect((await eventRow(eventId)).status).toBe("processing");
  });

  it("leaves events pending when HubSpot is not configured", async () => {
    const { eventId } = await newEvent();
    const summary = await drainOutbox({ hubspot: null, ids: [eventId] });
    expect(summary.skipped).toBe("hubspot_not_configured");
    expect(await eventRow(eventId)).toMatchObject({
      status: "pending",
      attempts: 0,
    });
  });

  it("does not hand the same event to two concurrent workers", async () => {
    const { eventId } = await newEvent();
    const [a, b] = await Promise.all([
      claimIntegrationEvents(10, 60, [eventId]),
      claimIntegrationEvents(10, 60, [eventId]),
    ]);
    expect(a.length + b.length).toBe(1);
  });
});

describe("outbox cron route", () => {
  it("rejects missing or wrong credentials and refuses when unconfigured", async () => {
    delete process.env.CRON_SECRET;
    expect((await runOutboxCron("Bearer x")).status).toBe(503);
    process.env.CRON_SECRET = "cron-secret-for-tests-0123456789";
    try {
      expect((await runOutboxCron(null)).status).toBe(401);
      expect((await runOutboxCron("Bearer wrong")).status).toBe(401);
      delete process.env.HUBSPOT_ACCESS_TOKEN;
      const ok = await runOutboxCron("Bearer cron-secret-for-tests-0123456789");
      expect(ok.status).toBe(200);
    } finally {
      delete process.env.CRON_SECRET;
    }
  });
});
