import postgres from "postgres";
import type Stripe from "stripe";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadDeepState } from "@/server/scan/deep-store";
import { handleStripeEvent } from "@/use-cases/checkout/checkout";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { processReportFiles } from "@/use-cases/reports/pdf";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { processDeepRuns } from "@/use-cases/scan/deep";
import { fixtureDeepProviders } from "@/use-cases/scan/deep-providers";
import { runDeepWatchdog } from "@/use-cases/scan/deep-watchdog";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { adminUrl, TEST_DB } from "./db-urls";
import { submittedSession } from "./support/calculator";
import { captureLogs } from "./support/funnel";
import { fakePdfDeps } from "./support/pdf";

let admin: postgres.Sql;
const deepFixture = (t: { businessName: string }) =>
  fixtureDeepProviders(t.businessName);

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

let n = 0;
/** A finished free report with a pending purchase that reached Stripe Checkout. */
async function pendingPurchase() {
  const s = await submittedSession();
  await processScanRuns((t) => fixtureProviders(t.businessName), {
    ids: [s.scanRunId],
  });
  const [r] = await admin<
    { organization_id: string; report_request_id: string }[]
  >`select organization_id, report_request_id from app.scan_run where id = ${s.scanRunId}`;
  n += 1;
  const session = `cs_test_s5_${Date.now()}_${n}`;
  const [p] = await admin<{ id: string }[]>`
    insert into app.purchase (organization_id, report_request_id, status, stripe_price_id,
      amount_cents, currency, stripe_checkout_session_id)
    values (${r!.organization_id}, ${r!.report_request_id}, 'pending', 'price_test_deep',
      7999, 'usd', ${session})
    returning id`;
  return {
    organizationId: r!.organization_id,
    reportRequestId: r!.report_request_id,
    purchaseId: p!.id,
    session,
  };
}

function paidEvent(p: Awaited<ReturnType<typeof pendingPurchase>>) {
  n += 1;
  return {
    id: `evt_s5_${Date.now()}_${n}`,
    type: "checkout.session.completed",
    data: {
      object: {
        id: p.session,
        object: "checkout.session",
        payment_status: "paid",
        amount_total: 7999,
        currency: "usd",
        payment_intent: `pi_test_${p.purchaseId.slice(0, 8)}`,
        metadata: {
          purchase_id: p.purchaseId,
          organization_id: p.organizationId,
          report_request_id: p.reportRequestId,
        },
      },
    },
  } as unknown as Stripe.Event;
}

async function paidPurchase() {
  const p = await pendingPurchase();
  const started: string[] = [];
  expect(
    await handleStripeEvent(paidEvent(p), {
      onPaid: (x) => started.push(x.purchaseId),
    }),
  ).toBe("applied");
  const [row] = await admin<{ deep_scan_run_id: string }[]>`
    select deep_scan_run_id from app.purchase where id = ${p.purchaseId}`;
  return { ...p, runId: row!.deep_scan_run_id, started };
}

const runStatus = async (id: string) =>
  (
    await admin<
      { status: string; attempts: number; error_code: string | null }[]
    >`
      select status, attempts, error_code from app.scan_run where id = ${id}`
  )[0]!;

describe("paid delivery (S5)", () => {
  it("starts the deep scan on the verified payment, once, and queues the confirmation email", async () => {
    const p = await pendingPurchase();
    const started: string[] = [];
    const event = paidEvent(p);
    expect(
      await handleStripeEvent(event, {
        onPaid: (x) => started.push(x.purchaseId),
      }),
    ).toBe("applied");
    // Stripe redelivers: nothing new starts.
    expect(
      await handleStripeEvent(event, {
        onPaid: (x) => started.push(x.purchaseId),
      }),
    ).toBe("duplicate_event");
    expect(started).toEqual([p.purchaseId]);

    const runs = await admin<
      { id: string; budget_usd: string; data_mode: string }[]
    >`
      select id, budget_usd, data_mode from app.scan_run
      where report_request_id = ${p.reportRequestId} and kind = 'deep'`;
    expect(runs).toHaveLength(1);
    expect(Number(runs[0]!.budget_usd)).toBe(15);
    const [base] = await admin<{ data_mode: string }[]>`
      select data_mode from app.scan_run
      where report_request_id = ${p.reportRequestId} and kind = 'baseline'`;
    expect(runs[0]!.data_mode).toBe(base!.data_mode);
    const emails = await admin<{ kind: string }[]>`
      select kind from app.integration_event
      where organization_id = ${p.organizationId} and kind = 'resend.email.deep_started'`;
    expect(emails).toHaveLength(1);
    // Started means claimable straight away (no manual step any more).
    expect(
      (await processDeepRuns(deepFixture, { ids: [runs[0]!.id] })).claimed,
    ).toBe(1);
  });

  it("restarts a paid deep scan that failed, keeping its answers", async () => {
    const p = await paidPurchase();
    await processDeepRuns(deepFixture, { ids: [p.runId] }); // plan step
    await admin`update app.scan_run set status = 'failed', attempts = 4,
      error_code = 'boom', locked_until = null where id = ${p.runId}`;
    const [before] = await admin<{ answers: number }[]>`
      select count(*)::int as answers from app.scan_answer where scan_run_id = ${p.runId}`;
    await captureLogs(() => runDeepWatchdog());
    expect(await runStatus(p.runId)).toMatchObject({
      status: "queued",
      attempts: 0,
      error_code: null,
    });
    const [afterRow] = await admin<{ after: number }[]>`
      select count(*)::int as after from app.scan_answer where scan_run_id = ${p.runId}`;
    expect(afterRow!.after).toBe(before!.answers);
  });

  it("refunds a paid report not delivered within 24 hours, exactly once", async () => {
    const p = await paidPurchase();
    await admin`update app.purchase set paid_at = now() - interval '25 hours'
      where id = ${p.purchaseId}`;
    const { output } = await captureLogs(async () => {
      await runDeepWatchdog();
      await runDeepWatchdog();
    });
    expect(output).toContain("delivery.refund_requested");
    expect(await runStatus(p.runId)).toMatchObject({
      status: "failed",
      error_code: "refunded",
    });
    const events = await admin<{ id: string; kind: string }[]>`
      select id, kind from app.integration_event
      where organization_id = ${p.organizationId}
        and kind in ('stripe.refund.create', 'resend.email.deep_refunded')`;
    expect(events.map((e) => e.kind).sort()).toEqual([
      "resend.email.deep_refunded",
      "stripe.refund.create",
    ]);
    // The scan stopped for the refund is never finished afterwards.
    expect(
      (await processDeepRuns(deepFixture, { ids: [p.runId] })).claimed,
    ).toBe(0);

    // The hourly check already tried once without Stripe set up in this test run; make the
    // events due again. The outbox asks Stripe once, with the payment's intent.
    await admin`update app.integration_event set status = 'pending', next_attempt_at = now()
      where id in ${admin(events.map((e) => e.id))}`;
    const calls: { paymentIntentId: string; purchaseId: string }[] = [];
    const stripe = {
      refundPayment: async (a: {
        paymentIntentId: string;
        purchaseId: string;
      }) => {
        calls.push(a);
        return {
          ok: true as const,
          refundId: `re_test_${p.purchaseId.slice(0, 8)}`,
        };
      },
    };
    const resend = {
      client: { send: async () => ({ ok: true as const }) },
      from: "LoopLeads <reports@example.test>",
    } as unknown as NonNullable<Parameters<typeof drainOutbox>[0]>["resend"];
    await captureLogs(() =>
      drainOutbox({
        ids: events.map((e) => e.id),
        stripe,
        resend,
        hubspot: null,
      }),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      paymentIntentId: `pi_test_${p.purchaseId.slice(0, 8)}`,
      purchaseId: p.purchaseId,
    });
    const [row] = await admin<{ stripe_refund_id: string; status: string }[]>`
      select stripe_refund_id, status from app.purchase where id = ${p.purchaseId}`;
    expect(row!.stripe_refund_id).toMatch(/^re_test_/);

    // Stripe's charge.refunded event then ends access, as before (S2).
    n += 1;
    expect(
      await handleStripeEvent({
        id: `evt_s5_refund_${n}_${Date.now()}`,
        type: "charge.refunded",
        data: {
          object: {
            id: `ch_${n}`,
            refunded: true,
            payment_intent: `pi_test_${p.purchaseId.slice(0, 8)}`,
            metadata: {
              purchase_id: p.purchaseId,
              organization_id: p.organizationId,
            },
          },
        },
      } as unknown as Stripe.Event),
    ).toBe("applied");
    const state = await loadDeepState(p.organizationId, p.reportRequestId);
    expect(state.state).toBe("refunded");
  });

  it("sends the paid ready email once the deep report's PDF is stored", async () => {
    const p = await paidPurchase();
    for (let i = 0; i < 40; i++) {
      const r = await processDeepRuns(deepFixture, { ids: [p.runId] });
      if (!r.more && r.claimed === 0) break;
    }
    expect((await runStatus(p.runId)).status).toBe("complete");
    const [file] = await admin<{ id: string }[]>`
      select f.id from app.report_file f
      join app.report_snapshot s on s.id = f.report_snapshot_id
      where s.scan_run_id = ${p.runId}`;
    await processReportFiles({ ids: [file!.id] }, fakePdfDeps().deps);
    const ready = await admin<{ kind: string }[]>`
      select kind from app.integration_event
      where organization_id = ${p.organizationId} and kind = 'resend.email.deep_ready'`;
    expect(ready).toHaveLength(1);
    // Delivered: the hourly check leaves it alone.
    const before = await admin<{ n: number }[]>`
      select count(*)::int as n from app.integration_event where organization_id = ${p.organizationId}`;
    await captureLogs(() => runDeepWatchdog());
    const after = await admin<{ n: number }[]>`
      select count(*)::int as n from app.integration_event where organization_id = ${p.organizationId}`;
    expect(after[0]!.n).toBe(before[0]!.n);
  });
});
