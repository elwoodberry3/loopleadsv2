import postgres from "postgres";
import Stripe from "stripe";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createStripeClient,
  type StripeCheckoutClient,
} from "@/integrations/stripe/client";
import {
  getPurchaseState,
  handleStripeEvent,
  receiveStripeWebhook,
  startCheckout,
} from "@/use-cases/checkout/checkout";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { adminUrl, TEST_DB } from "./db-urls";
import { submittedSession } from "./support/calculator";
import { captureLogs } from "./support/funnel";

const WEBHOOK_SECRET = "whsec_test_integration";
const ENV = {
  STRIPE_SECRET_KEY: "rk_test_integration",
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  STRIPE_PRICE_DEEP_REPORT: "price_test_deep",
};
const saved: Record<string, string | undefined> = {};
const urls = {
  success: "http://localhost:3000/check?checkout=success",
  cancel: "http://localhost:3000/check?checkout=cancelled",
};

let admin: postgres.Sql;
let sessionCount = 0;

/** Stripe stand-in: the price is $79.99 and every session gets a fresh id. */
function fakeStripe(seen: { email?: string; metadata?: unknown } = {}) {
  return {
    getPrice: async (id: string) => ({
      id,
      amountCents: 7999,
      currency: "usd",
    }),
    createCheckoutSession: async (args: {
      purchaseId: string;
      customerEmail: string;
      organizationId: string;
      reportRequestId: string;
    }) => {
      seen.email = args.customerEmail;
      seen.metadata = args;
      sessionCount += 1;
      return {
        id: `cs_test_${sessionCount}_${args.purchaseId.slice(0, 8)}`,
        url: "https://checkout.stripe.com/c/pay/test",
      };
    },
    verifyEvent: () => {
      throw new Error("not used");
    },
  } as unknown as StripeCheckoutClient;
}

/** The signed-in account (organization + email) and report behind a submitted session. */
async function accountFor(scanRunId: string) {
  const [row] = await admin<
    { organization_id: string; report_request_id: string; email: string }[]
  >`
    select s.organization_id, s.report_request_id, l.email
    from app.scan_run s join app.lead l on l.organization_id = s.organization_id
    where s.id = ${scanRunId}`;
  return {
    account: { organizationId: row!.organization_id, email: row!.email },
    reportRequestId: row!.report_request_id,
  };
}

/** A submitted session whose free report is ready (fixture scan). */
async function readySession() {
  const s = await submittedSession();
  await processScanRuns((t) => fixtureProviders(t.businessName), {
    ids: [s.scanRunId],
  });
  return { ...s, ...(await accountFor(s.scanRunId)) };
}

async function purchaseFor(scanRunId: string) {
  const [row] = await admin<
    {
      id: string;
      organization_id: string;
      report_request_id: string;
      status: string;
      stripe_checkout_session_id: string | null;
      deep_scan_run_id: string | null;
      amount_cents: number;
    }[]
  >`
    select p.* from app.purchase p
    join app.scan_run s on s.report_request_id = p.report_request_id
    where s.id = ${scanRunId}
    order by p.created_at desc limit 1`;
  return row!;
}

let eventCount = 0;
function sessionEvent(
  type: string,
  p: Awaited<ReturnType<typeof purchaseFor>>,
  over: Record<string, unknown> = {},
) {
  eventCount += 1;
  return {
    id: `evt_test_${eventCount}_${Date.now()}`,
    type,
    data: {
      object: {
        id: p.stripe_checkout_session_id,
        object: "checkout.session",
        payment_status: "paid",
        amount_total: 7999,
        currency: "usd",
        payment_intent: `pi_test_${p.id.slice(0, 8)}`,
        metadata: {
          purchase_id: p.id,
          organization_id: p.organization_id,
          report_request_id: p.report_request_id,
        },
        ...over,
      },
    },
  } as unknown as Stripe.Event;
}

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
  for (const [k, v] of Object.entries(ENV)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
});
afterAll(async () => {
  for (const [k, v] of Object.entries(saved)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await admin.end();
});

describe("Stripe checkout (test mode)", () => {
  it("offers checkout only once the report is ready, and only for its owner", async () => {
    const s = await submittedSession();
    const { account, reportRequestId } = await accountFor(s.scanRunId);
    expect(
      await startCheckout(account, reportRequestId, urls, "en", fakeStripe()),
    ).toEqual({ kind: "not_ready" });
    const other = await readySession();
    // Another organization's report is invisible to this account.
    expect(
      await startCheckout(
        account,
        other.reportRequestId,
        urls,
        "en",
        fakeStripe(),
      ),
    ).toEqual({ kind: "not_ready" });
  });

  it("pays, queues the deep scan once, and refunds", async () => {
    const s = await readySession();
    const seen: { email?: string } = {};
    const { output } = await captureLogs(async () => {
      const started = await startCheckout(
        s.account,
        s.reportRequestId,
        urls,
        "en",
        fakeStripe(seen),
      );
      expect(started).toEqual({
        kind: "redirect",
        url: "https://checkout.stripe.com/c/pay/test",
      });
    });
    // The email goes to Stripe to prefill checkout, never into logs.
    expect(seen.email).toMatch(/@/);
    expect(output).not.toContain(seen.email!);

    const pending = await purchaseFor(s.scanRunId);
    expect(pending).toMatchObject({ status: "pending", amount_cents: 7999 });
    // The return URL alone grants nothing.
    expect(await getPurchaseState(s.account, s.reportRequestId)).toEqual({
      enabled: true,
      purchase: "pending",
    });

    const paidEvent = sessionEvent("checkout.session.completed", pending);
    expect(await handleStripeEvent(paidEvent)).toBe("applied");
    // A redelivered event is recognized and changes nothing.
    expect(await handleStripeEvent(paidEvent)).toBe("duplicate_event");

    const paid = await purchaseFor(s.scanRunId);
    expect(paid.status).toBe("paid");
    const deep = await admin<{ kind: string; status: string }[]>`
      select kind, status from app.scan_run
      where report_request_id = ${paid.report_request_id} and kind = 'deep'`;
    expect(deep).toEqual([{ kind: "deep", status: "queued" }]);
    expect(paid.deep_scan_run_id).toBeTruthy();
    expect(await getPurchaseState(s.account, s.reportRequestId)).toMatchObject({
      purchase: "paid",
    });
    // No second charge for the same report.
    expect(
      await startCheckout(
        s.account,
        s.reportRequestId,
        urls,
        "en",
        fakeStripe(),
      ),
    ).toEqual({
      kind: "already_paid",
    });

    const refund = {
      id: `evt_test_refund_${Date.now()}`,
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_test_1",
          object: "charge",
          refunded: true,
          payment_intent: `pi_test_${paid.id.slice(0, 8)}`,
          metadata: {
            purchase_id: paid.id,
            organization_id: paid.organization_id,
            report_request_id: paid.report_request_id,
          },
        },
      },
    } as unknown as Stripe.Event;
    expect(await handleStripeEvent(refund)).toBe("applied");
    expect(await getPurchaseState(s.account, s.reportRequestId)).toMatchObject({
      purchase: "refunded",
    });
  });

  it("never grants access for a wrong amount or another organization", async () => {
    const a = await readySession();
    const b = await readySession();
    await startCheckout(a.account, a.reportRequestId, urls, "en", fakeStripe());
    await startCheckout(b.account, b.reportRequestId, urls, "en", fakeStripe());
    const pa = await purchaseFor(a.scanRunId);
    const pb = await purchaseFor(b.scanRunId);

    expect(
      await handleStripeEvent(
        sessionEvent("checkout.session.completed", pa, { amount_total: 100 }),
      ),
    ).toBe("amount_mismatch");
    // B's purchase id under A's organization: row level security hides it.
    expect(
      await handleStripeEvent(
        sessionEvent("checkout.session.completed", pb, {
          metadata: {
            purchase_id: pb.id,
            organization_id: pa.organization_id,
            report_request_id: pa.report_request_id,
          },
        }),
      ),
    ).toBe("unknown_purchase");
    // Completed but not yet paid (delayed payment method): wait.
    expect(
      await handleStripeEvent(
        sessionEvent("checkout.session.completed", pb, {
          payment_status: "unpaid",
        }),
      ),
    ).toBe("ignored");
    expect(
      await handleStripeEvent(
        sessionEvent("checkout.session.async_payment_failed", pb, {
          payment_status: "unpaid",
        }),
      ),
    ).toBe("applied");

    expect((await purchaseFor(a.scanRunId)).status).toBe("pending");
    expect((await purchaseFor(b.scanRunId)).status).toBe("failed");
    expect(await getPurchaseState(b.account, b.reportRequestId)).toMatchObject({
      purchase: "failed",
    });
  });

  it("accepts only events signed with the endpoint secret", async () => {
    const client = createStripeClient({
      secretKey: ENV.STRIPE_SECRET_KEY,
      webhookSecret: WEBHOOK_SECRET,
    });
    const payload = JSON.stringify({
      id: `evt_test_signed_${Date.now()}`,
      object: "event",
      type: "customer.created",
      data: { object: { id: "cus_test" } },
    });
    const good = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: WEBHOOK_SECRET,
    });
    const forged = Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_someone_else",
    });
    expect(await receiveStripeWebhook(payload, good, client)).toEqual({
      status: 200,
      body: { received: true, result: "ignored" },
      // Nothing was paid, so no deep scan to start.
      paid: [],
    });
    expect(await receiveStripeWebhook(payload, good, client)).toMatchObject({
      body: { result: "duplicate_event" },
    });
    const { output } = await captureLogs(async () => {
      expect(await receiveStripeWebhook(payload, forged, client)).toMatchObject(
        {
          status: 400,
        },
      );
      expect(await receiveStripeWebhook(payload, null, client)).toMatchObject({
        status: 400,
      });
    });
    expect(output).toContain("stripe.signature_rejected");
    expect(await receiveStripeWebhook(payload, good, null)).toMatchObject({
      status: 503,
    });
  });
});
