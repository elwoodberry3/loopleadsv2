import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import { GBP_CATEGORIES } from "@/contracts/gbp-categories";
import { getIntakeStatus } from "@/use-cases/intake/get-intake-status";
import { adminUrl, TEST_DB } from "./db-urls";
import {
  captureLogs,
  issuedAgo,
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

async function leadRows(email: string) {
  return admin<{ id: string; organization_id: string; email: string }[]>`
    select id, organization_id, email from app.lead where email_normalized = ${email.toLowerCase()}`;
}

describe("submitLead", () => {
  it("stores the lead, attribution, consent, outbox event and session in one go", async () => {
    const email = uniqueEmail("Store");
    const result = await submit(
      { email, category: "plumbing", marketingConsent: "on" },
      {
        cookies: {
          attributionFirst: touchCookie({
            utm_source: "google",
            utm_campaign: "launch",
            gclid: "abc123",
          }),
          attributionLast: touchCookie({
            utm_source: "google",
            utm_campaign: "launch",
            gclid: "abc123",
          }),
        },
      },
    );
    expect(result.kind).toBe("accepted");
    if (result.kind !== "accepted") return;

    const [lead] = await leadRows(email);
    expect(lead).toBeDefined();
    const attribution = await admin<
      { touch: string; utm_source: string; gclid: string }[]
    >`
      select touch, utm_source, gclid from app.attribution where lead_id = ${lead!.id} order by touch`;
    expect(attribution).toEqual([
      { touch: "first", utm_source: "google", gclid: "abc123" },
      { touch: "last", utm_source: "google", gclid: "abc123" },
    ]);
    const consent = await admin<
      { purpose: string; granted: boolean; text_version: string }[]
    >`
      select purpose, granted, text_version from app.consent where lead_id = ${lead!.id} order by purpose`;
    expect(consent.map((c) => [c.purpose, c.granted])).toEqual([
      ["marketing_email", true],
      ["transactional_report", true],
    ]);
    expect(consent[0]!.text_version).toBe("2026-12-19");

    const [event] = await admin<
      { id: string; status: string; payload: Record<string, unknown> }[]
    >`
      select id, status, payload from app.integration_event where id = ${result.outboxEventId}`;
    expect(event?.status).toBe("pending");
    // The outbox never stores the email.
    expect(JSON.stringify(event?.payload)).not.toContain("@");
    expect(event?.payload).toMatchObject({
      leadId: lead!.id,
      categorySlug: "plumbing",
    });

    expect(await getIntakeStatus(result.sessionToken)).toEqual({
      state: "active",
      step: expect.any(String),
    });
  });

  it("updates rather than duplicates when the same email submits again", async () => {
    const email = uniqueEmail("Repeat");
    const first = await submit({ email, marketingConsent: "on" });
    const second = await submit({ email: `  ${email.toUpperCase()} ` });
    expect(first.kind).toBe("accepted");
    expect(second.kind).toBe("accepted");
    const leads = await leadRows(email);
    expect(leads).toHaveLength(1);
    const consent = await admin<{ purpose: string; granted: boolean }[]>`
      select purpose, granted from app.consent where lead_id = ${leads[0]!.id} and purpose = 'marketing_email'
      order by captured_at, id`;
    // Append-only: both answers are kept.
    expect(consent.map((c) => c.granted).sort()).toEqual([false, true]);
  });

  it("stores the page language, and a language switch updates the same lead (I18N-005, E2E-016)", async () => {
    const email = uniqueEmail("Idioma");
    const es = await submit({ email }, { locale: "es" });
    expect(es.kind).toBe("accepted");
    const [lead] = await admin<{ id: string; locale: string }[]>`
      select id, locale from app.lead where email_normalized = ${email.toLowerCase()}`;
    expect(lead!.locale).toBe("es");
    const consent = await admin<{ text_version: string }[]>`
      select text_version from app.consent where lead_id = ${lead!.id}`;
    expect(consent.every((c) => c.text_version.startsWith("es-"))).toBe(true);
    const [event] = await admin<{ payload: { locale?: string } }[]>`
      select payload from app.integration_event where organization_id = (
        select organization_id from app.lead where id = ${lead!.id})`;
    expect(event!.payload.locale).toBe("es");

    const en = await submit({ email }, { locale: "en" });
    expect(en.kind).toBe("accepted");
    const leads = await admin<{ locale: string }[]>`
      select locale from app.lead where email_normalized = ${email.toLowerCase()}`;
    expect(leads).toEqual([{ locale: "en" }]);
  });

  it("accepts a Google category by id or by typed name, and suggests close names (LL-CR-2026-1226-001)", async () => {
    const byName = await submit({
      email: uniqueEmail("Funeral"),
      category: " funeral HOME ",
    });
    expect(byName.kind).toBe("accepted");
    const [event] = await admin<{ payload: { categorySlug?: string } }[]>`
      select payload from app.integration_event
      where payload->>'categorySlug' = 'gcid:funeral_home'
      order by created_at desc limit 1`;
    expect(event?.payload.categorySlug).toBe("gcid:funeral_home");

    const byId = await submit({
      email: uniqueEmail("Software"),
      category: "gcid:software_company",
    });
    expect(byId.kind).toBe("accepted");

    const near = await submit({
      email: uniqueEmail("Near"),
      category: "funeral parlour",
    });
    expect(near.kind).toBe("invalid");
    if (near.kind !== "invalid") return;
    expect(near.fieldErrors?.category).toBe("category_unknown");
    expect(near.categorySuggestions).toContain("Funeral home");
  });

  it("records only the last touch for a returning lead", async () => {
    const email = uniqueEmail("Returning");
    await submit({ email });
    await submit(
      { email },
      {
        cookies: {
          attributionFirst: touchCookie({ utm_source: "bing" }),
          attributionLast: touchCookie({ utm_source: "bing" }),
        },
      },
    );
    const [lead] = await leadRows(email);
    const touches = await admin<{ touch: string }[]>`
      select touch from app.attribution where lead_id = ${lead!.id}`;
    expect(touches.map((t) => t.touch)).toEqual(["last"]);
  });

  it("returns field errors for an invalid email or category, without storing anything", async () => {
    const result = await submit({ email: "not-an-email", category: "made-up" });
    expect(result.kind).toBe("invalid");
    if (result.kind !== "invalid") return;
    expect(result.fieldErrors?.email).toBe("email_invalid");
    expect(result.fieldErrors?.category).toBe("category_invalid");
    expect(result.values.email).toBe("not-an-email");
  });

  it.each([
    [
      "a filled honeypot",
      { company_website: "https://spam.example" },
      issuedAgo(5_000),
    ],
    ["a submit faster than a person can type", {}, issuedAgo(300)],
    ["a missing form cookie", {}, undefined],
    [
      "a forged form cookie",
      {},
      `${Buffer.from('{"t":0}').toString("base64url")}.forged`,
    ],
  ])("silently drops %s", async (_label, extra, formIssuedAt) => {
    const email = uniqueEmail("Bot");
    const result = await submit(
      { email, ...extra },
      { cookies: { formIssuedAt } },
    );
    expect(result).toEqual({ kind: "dropped" });
    expect(await leadRows(email)).toHaveLength(0);
  });

  it("rate limits repeated submits for one email", async () => {
    const email = uniqueEmail("Limit");
    const kinds: string[] = [];
    for (let i = 0; i < 6; i++) kinds.push((await submit({ email })).kind);
    expect(kinds.slice(0, 5)).toEqual(Array(5).fill("accepted"));
    expect(kinds[5]).toBe("rate_limited");
  });

  it("rate limits many submits from one IP address", async () => {
    const ip = `203.0.113.${Math.floor(Math.random() * 250)}-${Date.now()}`;
    const kinds: string[] = [];
    for (let i = 0; i < 21; i++)
      kinds.push((await submit({ email: uniqueEmail("Ip") }, { ip })).kind);
    expect(kinds.filter((k) => k === "accepted")).toHaveLength(20);
    expect(kinds[20]).toBe("rate_limited");
  });

  it("never writes the email to logs", async () => {
    const email = uniqueEmail("Logged");
    const { result, output } = await captureLogs(() => submit({ email }));
    expect(result.kind).toBe("accepted");
    expect(output).toContain("lead.accepted");
    expect(output.toLowerCase()).not.toContain(email.toLowerCase());
    expect(output).not.toMatch(/@example\.test/);
  });
});

describe("intake session lookup", () => {
  it("returns missing for an unknown, empty or oversized token", async () => {
    expect(await getIntakeStatus("unknown-token")).toEqual({
      state: "missing",
    });
    expect(await getIntakeStatus(undefined)).toEqual({ state: "missing" });
    expect(await getIntakeStatus("x".repeat(500))).toEqual({
      state: "missing",
    });
  });

  it("returns expired after the session lifetime", async () => {
    const result = await submit({ email: uniqueEmail("Expire") });
    if (result.kind !== "accepted") throw new Error("expected accepted");
    const later = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    expect(await getIntakeStatus(result.sessionToken, later)).toEqual({
      state: "expired",
    });
  });
});

describe("Google category seed (LL-CR-2026-1226-001)", () => {
  it("matches src/contracts/gbp-categories.ts exactly", async () => {
    const rows = await admin<{ slug: string; label: string }[]>`
      select slug, label from app.category where source = 'gbp'`;
    const db = new Map(rows.map((r) => [r.slug, r.label]));
    expect(db.size).toBe(GBP_CATEGORIES.length);
    for (const [id, name] of GBP_CATEGORIES) expect(db.get(id), id).toBe(name);
  });
});

describe("interim category seed", () => {
  it("matches src/contracts/categories.ts exactly", async () => {
    const rows = await admin<{ slug: string; label: string }[]>`
      select slug, label from app.category where source = 'interim' order by slug`;
    const expected = [...INTERIM_CATEGORIES]
      .map((c) => ({ slug: c.slug, label: c.label }))
      .sort((a, b) => a.slug.localeCompare(b.slug));
    expect(rows.map((r) => ({ ...r }))).toEqual(expected);
  });
});
