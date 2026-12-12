import { describe, expect, it } from "vitest";
import {
  chargeSchema,
  checkoutSessionSchema,
} from "@/integrations/stripe/client";
import { stripeConfig } from "@/server/config";
import {
  checkoutOrigin,
  checkoutReturnUrls,
  parseCheckoutReturn,
} from "@/use-cases/checkout/urls";

const base = {
  STRIPE_SECRET_KEY: "rk_test_abc",
  STRIPE_WEBHOOK_SECRET: "whsec_abc",
  STRIPE_PRICE_DEEP_REPORT: "price_abc",
};

describe("stripe config", () => {
  it("is off unless all three values are present and well-formed", () => {
    expect(stripeConfig(base)).toMatchObject({
      priceId: "price_abc",
      live: false,
    });
    expect(stripeConfig({ ...base, STRIPE_PRICE_DEEP_REPORT: "" })).toBeNull();
    expect(
      stripeConfig({ ...base, STRIPE_PRICE_DEEP_REPORT: "prod_abc" }),
    ).toBeNull();
    expect(stripeConfig({ ...base, STRIPE_WEBHOOK_SECRET: "abc" })).toBeNull();
    expect(
      stripeConfig({ ...base, STRIPE_SECRET_KEY: "pk_test_abc" }),
    ).toBeNull();
    expect(
      stripeConfig({ ...base, STRIPE_SECRET_KEY: " rk_test_abc \n" }),
    ).toMatchObject({
      secretKey: "rk_test_abc",
    });
  });

  it("refuses live keys without explicit approval", () => {
    expect(
      stripeConfig({ ...base, STRIPE_SECRET_KEY: "rk_live_abc" }),
    ).toBeNull();
    expect(
      stripeConfig({ ...base, STRIPE_SECRET_KEY: "sk_live_abc" }),
    ).toBeNull();
    expect(
      stripeConfig({
        ...base,
        STRIPE_SECRET_KEY: "rk_live_abc",
        STRIPE_ALLOW_LIVE: "true",
      }),
    ).toMatchObject({ live: true });
  });
});

describe("checkout return URLs", () => {
  it("uses the preview host only for Vercel and local hosts", () => {
    expect(
      checkoutOrigin("loopleads-git-claude-x-loop-leads.vercel.app", {}),
    ).toBe("https://loopleads-git-claude-x-loop-leads.vercel.app");
    expect(checkoutOrigin("localhost:3000", {})).toBe("http://localhost:3000");
    expect(checkoutOrigin("evil.example", {})).toBe("https://loopleads.app");
    expect(
      checkoutOrigin("loopleads-x.vercel.app", {
        VERCEL_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://www.loopleads.app",
      }),
    ).toBe("https://www.loopleads.app");
    expect(checkoutReturnUrls("https://a.vercel.app", "/es/check")).toEqual({
      success: "https://a.vercel.app/es/check?checkout=success",
      cancel: "https://a.vercel.app/es/check?checkout=cancelled",
    });
    expect(parseCheckoutReturn("success")).toBe("success");
    expect(parseCheckoutReturn("paid")).toBeNull();
    expect(parseCheckoutReturn(["success"])).toBeNull();
  });
});

describe("stripe event objects", () => {
  const metadata = {
    purchase_id: "6a2b7c1e-1111-4222-8333-444455556666",
    organization_id: "6a2b7c1e-1111-4222-8333-444455556667",
    report_request_id: "6a2b7c1e-1111-4222-8333-444455556668",
  };
  it("reads the payment intent id whether expanded or not", () => {
    const s = {
      id: "cs_test_1",
      payment_status: "paid",
      amount_total: 7999,
      currency: "usd",
      metadata,
    };
    expect(
      checkoutSessionSchema.parse({ ...s, payment_intent: "pi_1" })
        .payment_intent,
    ).toBe("pi_1");
    expect(
      checkoutSessionSchema.parse({ ...s, payment_intent: { id: "pi_2" } })
        .payment_intent,
    ).toBe("pi_2");
    expect(
      checkoutSessionSchema.parse({ ...s, payment_intent: null })
        .payment_intent,
    ).toBeNull();
    // Sessions not created by LoopLeads carry no metadata and are not acted on.
    expect(
      checkoutSessionSchema.safeParse({ ...s, metadata: {} }).success,
    ).toBe(false);
    expect(
      chargeSchema.parse({
        id: "ch_1",
        payment_intent: "pi_1",
        refunded: false,
      }),
    ).toMatchObject({ refunded: false });
  });
});
