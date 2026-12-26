import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHubSpotClient } from "@/integrations/hubspot/client";
import { toContactProperties } from "@/integrations/hubspot/contact-properties";
import { isFunnelEnabled } from "@/server/config";
import { redact } from "@/server/log";
import {
  hmacKey,
  signValue,
  verifySignedValue,
} from "@/server/security/crypto";
import { assertSafeRuntimeConfig } from "@/server/startup-checks";
import { landingCookies } from "@/use-cases/intake/landing-cookies";

const SECRETS = {
  SESSION_SECRET: "unit-session-secret-0123456789abcdef0123",
  HASH_SECRET: "unit-hash-secret-0123456789abcdef01234567",
};

beforeEach(() => {
  for (const [k, v] of Object.entries(SECRETS)) vi.stubEnv(k, v);
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("signed values", () => {
  it("round-trips and rejects tampering", () => {
    const signed = signValue({ t: 123 });
    expect(verifySignedValue(signed)).toEqual({ t: 123 });
    const [payload, mac] = signed.split(".");
    const forged = `${Buffer.from('{"t":999}').toString("base64url")}.${mac}`;
    expect(verifySignedValue(forged)).toBeNull();
    expect(verifySignedValue(`${payload}.x${mac!.slice(1)}`)).toBeNull();
    expect(verifySignedValue("garbage")).toBeNull();
    expect(verifySignedValue(undefined)).toBeNull();
  });

  it("refuses to run with a short secret", () => {
    vi.stubEnv("SESSION_SECRET", "short");
    expect(() => signValue({})).toThrow(/SESSION_SECRET/);
  });

  it("hashes rate-limit keys with a scope and no raw value", () => {
    const key = hmacKey("email", "owner@example.com");
    expect(key).toMatch(/^email:[0-9a-f]{64}$/);
    expect(key).not.toContain("owner");
  });
});

describe("log redaction", () => {
  it("removes personal-data keys and masks email-shaped strings anywhere", () => {
    expect(
      redact({
        email: "a@b.co",
        firstName: "Sam",
        sessionToken: "t",
        note: "contact owner@example.com now",
        nested: [{ message: "x@y.io" }],
        leadId: "123",
      }),
    ).toEqual({
      email: "[redacted]",
      firstName: "[redacted]",
      sessionToken: "[redacted]",
      note: "contact [email] now",
      nested: [{ message: "[email]" }],
      leadId: "123",
    });
    expect(redact(new Error("failed for a@b.co"))).toEqual({
      error: "Error",
      message: "failed for [email]",
    });
  });

  it("keeps the error code and the redacted cause chain", () => {
    const driver = Object.assign(
      new Error("password authentication failed for x@y.io"),
      { code: "28P01" },
    );
    const wrapped = new Error("Failed query: select 1", { cause: driver });
    expect(redact(wrapped)).toEqual({
      error: "Error",
      message: "Failed query: select 1",
      cause: {
        error: "Error",
        message: "password authentication failed for [email]",
        code: "28P01",
      },
    });
    // A connection string never survives: the password is masked with the rest.
    const masked = JSON.stringify(
      redact(new Error("postgresql://u:pw123@db.example.com:6543/postgres")),
    );
    expect(masked).not.toContain("pw123");
  });
});

describe("funnel flag and startup checks", () => {
  it("is off unless enabled, and always off in production", () => {
    expect(isFunnelEnabled({})).toBe(false);
    expect(isFunnelEnabled({ FUNNEL_ENABLED: "true" })).toBe(true);
    expect(
      isFunnelEnabled({ FUNNEL_ENABLED: "true", VERCEL_ENV: "production" }),
    ).toBe(false);
    expect(
      isFunnelEnabled({ FUNNEL_ENABLED: "true", VERCEL_ENV: "preview" }),
    ).toBe(true);
  });

  it("refuses to start production with fixture scans enabled", () => {
    expect(() =>
      assertSafeRuntimeConfig({
        VERCEL_ENV: "production",
        ENABLE_FIXTURE_SCAN: "true",
      }),
    ).toThrow(/ENABLE_FIXTURE_SCAN/);
    expect(() =>
      assertSafeRuntimeConfig({
        VERCEL_ENV: "preview",
        ENABLE_FIXTURE_SCAN: "true",
      }),
    ).not.toThrow();
    expect(() =>
      assertSafeRuntimeConfig({ VERCEL_ENV: "production" }),
    ).not.toThrow();
  });
});

describe("landing cookies (set by the proxy)", () => {
  const now = new Date("2026-11-28T12:00:00Z");
  it("sets nothing when the funnel is off", () => {
    expect(
      landingCookies({
        url: new URL("https://x.test/?utm_source=g"),
        referrer: null,
        hasFirstTouch: false,
        campaignConsent: true,
      }),
    ).toEqual([]);
  });

  it("sets the form timestamp, and first and last touch only with campaign data", () => {
    vi.stubEnv("FUNNEL_ENABLED", "true");
    const plain = landingCookies({
      url: new URL("https://x.test/"),
      referrer: null,
      hasFirstTouch: false,
      campaignConsent: true,
      now,
    });
    expect(plain.map((c) => c.name)).toEqual(["formIssuedAt"]);
    expect(verifySignedValue(plain[0]!.value)).toEqual({ t: now.getTime() });

    const campaign = landingCookies({
      url: new URL("https://x.test/?utm_source=google&email=owner@example.com"),
      referrer: "https://www.google.com/search?q=x",
      hasFirstTouch: false,
      campaignConsent: true,
      now,
    });
    expect(campaign.map((c) => c.name)).toEqual([
      "formIssuedAt",
      "attributionLast",
      "attributionFirst",
    ]);
    const touch = verifySignedValue(campaign[1]!.value);
    expect(touch).toEqual({
      params: { utm_source: "google" },
      landingPath: "/",
      referrerHost: "www.google.com",
      capturedAt: now.toISOString(),
    });
    expect(JSON.stringify(campaign)).not.toContain("owner");

    const returning = landingCookies({
      url: new URL("https://x.test/?gclid=abc"),
      referrer: null,
      hasFirstTouch: true,
      campaignConsent: true,
      now,
    });
    expect(returning.map((c) => c.name)).toEqual([
      "formIssuedAt",
      "attributionLast",
    ]);
  });

  it("records campaign data on website pages without starting a form timer (S7)", () => {
    vi.stubEnv("FUNNEL_ENABLED", "true");
    const site = landingCookies({
      url: new URL("https://x.test/pricing?utm_source=newsletter"),
      referrer: null,
      hasFirstTouch: false,
      campaignConsent: true,
      form: false,
      now,
    });
    expect(site.map((c) => c.name)).toEqual([
      "attributionLast",
      "attributionFirst",
    ]);
    expect(verifySignedValue(site[0]!.value)).toMatchObject({
      landingPath: "/pricing",
    });
    expect(
      landingCookies({
        url: new URL("https://x.test/about"),
        referrer: null,
        hasFirstTouch: false,
        campaignConsent: true,
        form: false,
        now,
      }),
    ).toEqual([]);
  });

  it("records campaign data only after the visitor accepts cookies (LL-CR-2026-1225-001)", () => {
    vi.stubEnv("FUNNEL_ENABLED", "true");
    const declined = landingCookies({
      url: new URL("https://x.test/?utm_source=google&gclid=abc"),
      referrer: "https://www.google.com/",
      hasFirstTouch: false,
      campaignConsent: false,
      now,
    });
    expect(declined.map((c) => c.name)).toEqual(["formIssuedAt"]);
  });
});

describe("HubSpot contact mapping", () => {
  const base = {
    leadId: "6f1c7a52-6f5e-4d4b-9b7a-2b2a7c0d9e11",
    categorySlug: "hvac",
    marketingConsent: false,
    consentAt: "2026-11-28T12:00:00.000Z",
    firstTouch: null,
  };
  it("never sets lifecyclestage, and sends consent only on an explicit opt-in", () => {
    expect(toContactProperties(base)).toEqual({
      ll_lead_id: base.leadId,
      ll_category: "HVAC (heating and air conditioning)",
    });
    expect(
      toContactProperties({ ...base, marketingConsent: true }),
    ).toMatchObject({
      ll_marketing_consent: "true",
      ll_marketing_consent_at: base.consentAt,
    });
  });
  it("sends first-touch fields only when present", () => {
    const props = toContactProperties({
      ...base,
      firstTouch: {
        utmSource: "google",
        utmMedium: null,
        utmCampaign: "c",
        gclidPresent: true,
      },
    });
    expect(props).toMatchObject({
      ll_first_utm_source: "google",
      ll_first_utm_campaign: "c",
      ll_gclid_present: "true",
    });
    expect(props).not.toHaveProperty("ll_first_utm_medium");
  });
});

describe("HubSpot client (mocked fetch)", () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

  function client(fetchImpl: typeof fetch) {
    return createHubSpotClient({
      accessToken: "test-token",
      fetch: fetchImpl,
      timeoutMs: 50,
    });
  }

  it("upserts by email with a bearer token", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      json(200, { status: "COMPLETE", results: [{ id: "42" }] }),
    );
    const result = await client(fetchMock).upsertContactByEmail(
      "owner@example.com",
      { ll_lead_id: "1" },
    );
    expect(result).toEqual({ ok: true, contactId: "42" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(
      "https://api.hubapi.com/crm/v3/objects/contacts/batch/upsert",
    );
    expect((init?.headers as Record<string, string>).authorization).toBe(
      "Bearer test-token",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      inputs: [
        {
          id: "owner@example.com",
          idProperty: "email",
          properties: { ll_lead_id: "1" },
        },
      ],
    });
  });

  it("classifies failures", async () => {
    const cases: [Response | Error, { retryable: boolean; code: RegExp }][] = [
      [
        json(429, { category: "RATE_LIMITS" }),
        { retryable: true, code: /^http_429/ },
      ],
      [json(500, {}), { retryable: true, code: /^http_500$/ }],
      [
        json(400, { category: "VALIDATION_ERROR" }),
        { retryable: false, code: /^http_400_VALIDATION_ERROR$/ },
      ],
      [
        json(207, {
          status: "COMPLETE",
          numErrors: 1,
          errors: [{ category: "VALIDATION_ERROR" }],
        }),
        { retryable: false, code: /^batch_error_VALIDATION_ERROR$/ },
      ],
      [new TypeError("fetch failed"), { retryable: true, code: /^network$/ }],
    ];
    for (const [outcome, expected] of cases) {
      const fetchMock = vi.fn<typeof fetch>(async () => {
        if (outcome instanceof Error) throw outcome;
        return outcome;
      });
      const result = await client(fetchMock).upsertContactByEmail("a@b.co", {});
      expect(result.ok).toBe(false);
      if (result.ok) continue;
      expect(result.retryable).toBe(expected.retryable);
      expect(result.code).toMatch(expected.code);
    }
  });

  it("keeps HubSpot's error message as a truncated detail", async () => {
    const message =
      'Property values were not valid: [{"name":"ll_locale","error":"INVALID_OPTION"}]';
    const rejected = await client(
      vi.fn<typeof fetch>(async () =>
        json(400, { category: "VALIDATION_ERROR", message }),
      ),
    ).upsertContactByEmail("a@b.co", {});
    expect(rejected).toMatchObject({ ok: false, detail: message });

    const batch = await client(
      vi.fn<typeof fetch>(async () =>
        json(207, {
          numErrors: 1,
          errors: [{ category: "VALIDATION_ERROR", message: "x".repeat(900) }],
        }),
      ),
    ).upsertContactByEmail("a@b.co", {});
    expect(batch.ok).toBe(false);
    if (!batch.ok) expect(batch.detail).toHaveLength(500);
  });

  it("times out a hung request as retryable", async () => {
    const hang = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          );
        }),
    );
    const result = await client(hang).upsertContactByEmail("a@b.co", {});
    expect(result).toEqual({ ok: false, retryable: true, code: "timeout" });
  });
});
