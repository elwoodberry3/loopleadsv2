import { afterEach, describe, expect, it, vi } from "vitest";
import { securityHeaders } from "@/contracts/security-headers";
import { leadershipMeasures, type MeasureRow } from "@/domain/measures";
import { renderSimpleEmail } from "@/domain/email/render";
import {
  isFunnelEnabled,
  LAUNCH_REQUIRED,
  launchProblems,
} from "@/server/config";
import { assertSafeRuntimeConfig } from "@/server/startup-checks";
import { alertEmail } from "@/use-cases/accounts/emails";

afterEach(() => vi.unstubAllEnvs());

const fullEnv = () =>
  Object.fromEntries(
    LAUNCH_REQUIRED.map((name) => [
      name,
      name.endsWith("SECRET") ? "x".repeat(40) : "set",
    ]),
  );

describe("go-live switch (S8)", () => {
  it("keeps production on the holding page until LAUNCH_APPROVED", () => {
    expect(isFunnelEnabled({ FUNNEL_ENABLED: "true" })).toBe(true);
    expect(
      isFunnelEnabled({ FUNNEL_ENABLED: "true", VERCEL_ENV: "production" }),
    ).toBe(false);
    expect(
      isFunnelEnabled({
        FUNNEL_ENABLED: "true",
        VERCEL_ENV: "production",
        LAUNCH_APPROVED: "true",
      }),
    ).toBe(true);
    expect(
      isFunnelEnabled({ VERCEL_ENV: "production", LAUNCH_APPROVED: "true" }),
    ).toBe(false);
  });

  it("names missing settings, short secrets, test switches and unapproved live Stripe", () => {
    expect(launchProblems(fullEnv())).toEqual([]);
    const env = {
      ...fullEnv(),
      OPENAI_API_KEY: "",
      SESSION_SECRET: "short",
      AUTH_TEST_MODE: "true",
      STRIPE_SECRET_KEY: "sk_live_abc",
    };
    expect(launchProblems(env)).toEqual([
      "missing:OPENAI_API_KEY",
      "short:SESSION_SECRET",
      "test_switch:AUTH_TEST_MODE",
      "stripe_live_not_approved",
    ]);
    expect(
      launchProblems({
        ...fullEnv(),
        STRIPE_SECRET_KEY: "sk_live_abc",
        STRIPE_ALLOW_LIVE: "true",
      }),
    ).toEqual([]);
  });

  it("refuses to start a launched production with problems, and never prints values", () => {
    const env = {
      ...fullEnv(),
      VERCEL_ENV: "production",
      LAUNCH_APPROVED: "true",
      GEMINI_API_KEY: "",
      HASH_SECRET: "tiny-secret-value",
    };
    expect(() => assertSafeRuntimeConfig(env)).toThrow(
      /missing:GEMINI_API_KEY, short:HASH_SECRET/,
    );
    expect(() => assertSafeRuntimeConfig(env)).not.toThrow(/tiny-secret-value/);
    // Not launched: the holding page needs none of them.
    expect(() =>
      assertSafeRuntimeConfig({ VERCEL_ENV: "production" }),
    ).not.toThrow();
  });
});

describe("leadership measures (§17.2)", () => {
  const row = (
    name: string,
    kind: "free" | "full" | null,
    n: number,
  ): MeasureRow => ({ name, kind, events: n, reports: n, organizations: n });

  it("computes the rates and says 'no data' instead of 0", () => {
    const m = leadershipMeasures([
      row("account.registration.started", null, 10),
      row("account.registration.completed", null, 6),
      row("report.free.requested", "free", 8),
      row("report.generation.completed", "free", 6),
      row("payment.checkout.started", "full", 3),
      row("payment.succeeded", "full", 2),
      row("report.generation.completed", "full", 2),
    ]);
    expect(m.accountCreation).toEqual({
      value: 0.6,
      numerator: 6,
      denominator: 10,
    });
    expect(m.freeCompletion.value).toBe(0.75);
    expect(m.freeToPaid.value).toBeCloseTo(2 / 6);
    expect(m.paymentSuccess.value).toBeCloseTo(2 / 3);
    expect(m.paidFulfilment.value).toBe(1);
    expect(m.notificationSuccess).toEqual({
      value: null,
      numerator: 0,
      denominator: 0,
    });
  });
});

describe("security headers (S8)", () => {
  it("sends a content security policy and the standard headers; eval only in dev", () => {
    const prod = Object.fromEntries(
      securityHeaders(false).map((h) => [h.key, h.value]),
    );
    expect(prod["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(prod["Content-Security-Policy"]).toContain(
      "form-action 'self' https://checkout.stripe.com",
    );
    expect(prod["Content-Security-Policy"]).not.toContain("unsafe-eval");
    expect(prod["X-Content-Type-Options"]).toBe("nosniff");
    expect(prod["X-Frame-Options"]).toBe("DENY");
    const dev = securityHeaders(true).find(
      (h) => h.key === "Content-Security-Policy",
    )!.value;
    expect(dev).toContain("'unsafe-eval'");
  });
});

describe("alert email (S8)", () => {
  it("carries ids and labels only, with no button", () => {
    const mail = alertEmail({
      alert: "report_late",
      reportRequestId: "6f1c7a52-6f5e-4d4b-9b7a-2b2a7c0d9e11",
      detail: "full",
      organizationId: "0b8a7c52-6f5e-4d4b-9b7a-2b2a7c0d9e12",
    });
    expect(mail.subject).toBe("[LoopLeads alert] A report is late");
    expect(mail.text).toContain("Report: 6f1c7a52-6f5e-4d4b-9b7a-2b2a7c0d9e11");
    expect(mail.html).not.toContain("<a ");
  });

  it("renders plain emails without a button, and still refuses unsafe links", () => {
    expect(
      renderSimpleEmail({
        lang: "en",
        heading: "H",
        paragraphs: ["p"],
        footer: "f",
      }).text,
    ).toBe("H\n\np\n\nf");
    expect(() =>
      renderSimpleEmail({
        lang: "en",
        heading: "H",
        paragraphs: [],
        button: { label: "x", url: "http://evil.example" },
        footer: "f",
      }),
    ).toThrow("unsafe_url");
  });
});
