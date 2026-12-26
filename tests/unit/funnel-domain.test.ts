import { describe, expect, it } from "vitest";
import { leadFormSchema } from "@/contracts/lead-form";
import {
  buildTouch,
  hasCampaignData,
  pickAttributionParams,
  referrerHost,
} from "@/domain/attribution/allowlist";
import { normalizeEmail } from "@/domain/lead/normalize-email";
import {
  classifyHttpStatus,
  decideRetry,
  MAX_ATTEMPTS,
} from "@/domain/outbox/retry-policy";

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Owner@Example.COM ")).toBe("owner@example.com");
  });
});

describe("attribution allowlist", () => {
  const query = (qs: string) => {
    const p = new URLSearchParams(qs);
    return (name: string) => p.get(name);
  };

  it("keeps only allowlisted campaign parameters", () => {
    expect(
      pickAttributionParams(
        query(
          "utm_source=google&utm_campaign=spring+sale&gclid=Cj0K-abc&foo=bar&email=a@b.co",
        ),
      ),
    ).toEqual({
      utm_source: "google",
      utm_campaign: "spring sale",
      gclid: "Cj0K-abc",
    });
  });

  it("drops values that look like personal data, markup or are too long", () => {
    expect(
      pickAttributionParams(
        query(
          `utm_source=owner%40example.com&utm_medium=<script>&utm_term=${"x".repeat(201)}&utm_content=%20%20`,
        ),
      ),
    ).toEqual({});
  });

  it("keeps only the referrer host", () => {
    expect(
      referrerHost("https://www.Google.com/search?q=owner@example.com"),
    ).toBe("www.google.com");
    expect(referrerHost("not a url")).toBeNull();
    expect(referrerHost(null)).toBeNull();
  });

  it("builds a touch and reports whether it has campaign data", () => {
    const now = new Date("2026-11-28T12:00:00Z");
    const touch = buildTouch({
      params: {},
      landingPath: "",
      referrer: null,
      now,
    });
    expect(touch).toEqual({
      params: {},
      landingPath: "/",
      referrerHost: null,
      capturedAt: now.toISOString(),
    });
    expect(hasCampaignData(touch)).toBe(false);
    expect(hasCampaignData({ ...touch, params: { gclid: "x" } })).toBe(true);
  });
});

describe("outbox retry policy", () => {
  const now = new Date("2026-11-28T12:00:00Z");
  const retryable = { retryable: true, code: "http_503" };

  it("backs off with growing delays", () => {
    const delays = [1, 2, 3, 4, 5, 6, 7].map((attempts) => {
      const d = decideRetry(attempts, retryable, now);
      if (d.status !== "pending") throw new Error("expected pending");
      return (d.nextAttemptAt.getTime() - now.getTime()) / 1000;
    });
    expect(delays).toEqual([60, 300, 900, 3600, 10800, 21600, 43200]);
  });

  it("stops at the maximum and on non-retryable failures", () => {
    expect(decideRetry(MAX_ATTEMPTS, retryable, now)).toEqual({
      status: "dead",
    });
    expect(decideRetry(1, { retryable: false, code: "http_400" }, now)).toEqual(
      { status: "dead" },
    );
  });

  it("classifies HTTP statuses", () => {
    expect(classifyHttpStatus(429).retryable).toBe(true);
    expect(classifyHttpStatus(500).retryable).toBe(true);
    expect(classifyHttpStatus(503).retryable).toBe(true);
    expect(classifyHttpStatus(401).retryable).toBe(true);
    expect(classifyHttpStatus(400)).toEqual({
      retryable: false,
      code: "http_400",
    });
    expect(classifyHttpStatus(409).retryable).toBe(false);
  });
});

describe("lead form schema", () => {
  it("accepts an email alone, with category and consent optional", () => {
    expect(leadFormSchema.parse({ email: " owner@example.com " })).toEqual({
      email: "owner@example.com",
      category: undefined,
      marketingConsent: false,
    });
    expect(
      leadFormSchema.parse({
        email: "a@example.com",
        category: "",
        marketingConsent: "on",
      }),
    ).toMatchObject({
      category: undefined,
      marketingConsent: true,
    });
    expect(
      leadFormSchema.parse({ email: "a@example.com", category: "hvac" })
        .category,
    ).toBe("hvac");
  });

  it("rejects a missing or invalid email and an over-long category, with error codes", () => {
    // Whether a category exists is checked on the server against the catalogue.
    const missing = leadFormSchema.safeParse({});
    expect(missing.error?.issues[0]?.message).toBe("email_required");
    const bad = leadFormSchema.safeParse({
      email: "nope",
      category: "x".repeat(121),
    });
    const messages = Object.fromEntries(
      (bad.error?.issues ?? []).map((i) => [String(i.path[0]), i.message]),
    );
    expect(messages.email).toBe("email_invalid");
    expect(messages.category).toBe("category_invalid");
    expect(
      leadFormSchema.safeParse({ email: `${"a".repeat(250)}@x.com` }).success,
    ).toBe(false);
  });

  it("treats marketing consent as unticked unless explicitly on", () => {
    expect(
      leadFormSchema.parse({
        email: "a@example.com",
        marketingConsent: undefined,
      }).marketingConsent,
    ).toBe(false);
    expect(
      leadFormSchema.safeParse({
        email: "a@example.com",
        marketingConsent: "yes please",
      }).success,
    ).toBe(false);
  });
});
