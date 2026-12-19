import "server-only";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { recordStripeEvent, tables, withOrg } from "@/server/db";
import { recordEvent } from "@/server/events/store";

type Tx = Parameters<Parameters<typeof withOrg>[1]>[0];

export type PurchaseState = "none" | "pending" | "paid" | "failed" | "refunded";

export type CheckoutContext = {
  reportRequestId: string;
  baselineReady: boolean;
  /** Latest purchase attempt that reached Stripe (has a Checkout session). */
  purchase: PurchaseState;
};

/**
 * One report's checkout state, inside the organization: another organization's report
 * reads as null (row-level security).
 */
export async function loadCheckoutContext(
  organizationId: string,
  reportRequestId: string,
): Promise<CheckoutContext | null> {
  return withOrg(organizationId, async (tx) => {
    const [request] = await tx
      .select({
        id: tables.reportRequest.id,
        status: tables.reportRequest.status,
      })
      .from(tables.reportRequest)
      .where(eq(tables.reportRequest.id, reportRequestId));
    if (!request) return null;
    return {
      reportRequestId: request.id,
      baselineReady: request.status === "ready",
      purchase: await purchaseStateTx(tx, request.id),
    };
  });
}

async function purchaseStateTx(
  tx: Tx,
  reportRequestId: string,
): Promise<PurchaseState> {
  const rows = await tx
    .select({ status: tables.purchase.status })
    .from(tables.purchase)
    .where(
      and(
        eq(tables.purchase.reportRequestId, reportRequestId),
        sql`${tables.purchase.stripeCheckoutSessionId} is not null`,
      ),
    )
    .orderBy(desc(tables.purchase.createdAt));
  // A paid purchase wins over later abandoned attempts; a refund ends access.
  if (rows.some((r) => r.status === "paid")) return "paid";
  return rows[0]?.status ?? "none";
}

export async function createPendingPurchase(args: {
  organizationId: string;
  reportRequestId: string;
  priceId: string;
  amountCents: number;
  currency: string;
}): Promise<string> {
  const [row] = await withOrg(args.organizationId, (tx) =>
    tx
      .insert(tables.purchase)
      .values({
        organizationId: args.organizationId,
        reportRequestId: args.reportRequestId,
        stripePriceId: args.priceId,
        amountCents: args.amountCents,
        currency: args.currency,
      })
      .returning({ id: tables.purchase.id }),
  );
  return row!.id;
}

export async function attachCheckoutSession(
  organizationId: string,
  purchaseId: string,
  checkoutSessionId: string,
): Promise<void> {
  await withOrg(organizationId, (tx) =>
    tx
      .update(tables.purchase)
      .set({ stripeCheckoutSessionId: checkoutSessionId })
      .where(eq(tables.purchase.id, purchaseId)),
  );
}

/** Records a Stripe event id; false when it was already recorded (a redelivery). */
async function recordEventTx(
  tx: Tx,
  eventId: string,
  type: string,
): Promise<boolean> {
  const rows = await tx.execute(
    sql`select app.record_stripe_event(${eventId}, ${type}) as fresh`,
  );
  return (rows[0] as { fresh: boolean }).fresh === true;
}

/** For events the app does not act on (no LoopLeads metadata): dedupe only. */
export const recordIgnoredEvent = recordStripeEvent;

export type EventRef = { eventId: string; eventType: string };

export type ApplyResult =
  | "applied"
  | "duplicate_event"
  | "unknown_purchase"
  | "already_paid"
  | "amount_mismatch"
  | "ignored";

/**
 * Verified payment: marks the purchase paid and queues the deep scan, in one transaction
 * with the event record, so a failure leaves nothing half-done and Stripe retries.
 */
export async function applyPaid(
  args: EventRef & {
    organizationId: string;
    purchaseId: string;
    checkoutSessionId: string;
    paymentIntentId: string | null;
    amountCents: number | null;
    currency: string | null;
    /** Site origin for the email's link to the report page. */
    origin: string;
  },
): Promise<ApplyResult> {
  return withOrg(args.organizationId, async (tx) => {
    if (!(await recordEventTx(tx, args.eventId, args.eventType)))
      return "duplicate_event";
    const [p] = await tx
      .select()
      .from(tables.purchase)
      .where(
        and(
          eq(tables.purchase.id, args.purchaseId),
          eq(tables.purchase.stripeCheckoutSessionId, args.checkoutSessionId),
        ),
      );
    if (!p) return "unknown_purchase";
    if (p.status === "paid" || p.status === "refunded") return "already_paid";
    if (
      args.amountCents !== p.amountCents ||
      args.currency?.toLowerCase() !== p.currency.toLowerCase()
    )
      return "amount_mismatch";
    // The deep scan starts now (S5): it takes the free report's data mode and the $15
    // ceiling (D11), so the deep worker may claim it at once.
    const [baseline] = await tx
      .select({ dataMode: tables.scanRun.dataMode })
      .from(tables.scanRun)
      .where(
        and(
          eq(tables.scanRun.reportRequestId, p.reportRequestId),
          eq(tables.scanRun.kind, "baseline"),
        ),
      )
      .limit(1);
    const [scan] = await tx
      .insert(tables.scanRun)
      .values({
        organizationId: args.organizationId,
        reportRequestId: p.reportRequestId,
        provider: "deep",
        dataMode: baseline?.dataMode ?? "live",
        kind: "deep",
        budgetUsd: DEEP_CEILING_USD,
      })
      .returning({ id: tables.scanRun.id });
    await tx
      .insert(tables.integrationEvent)
      .values({
        organizationId: args.organizationId,
        provider: "resend",
        kind: "resend.email.deep_started",
        dedupeKey: `resend.deep_started:${p.id}`,
        payload: { reportRequestId: p.reportRequestId, origin: args.origin },
      })
      .onConflictDoNothing({ target: tables.integrationEvent.dedupeKey });
    const now = new Date();
    await tx
      .update(tables.purchase)
      .set({
        status: "paid",
        paidAt: now,
        stripePaymentIntentId: args.paymentIntentId,
        deepScanRunId: scan!.id,
      })
      .where(eq(tables.purchase.id, p.id));
    const tracked = {
      reportRequestId: p.reportRequestId,
      kind: "full" as const,
    };
    await recordEvent(tx, args.organizationId, "payment.succeeded", {
      ...tracked,
      data: { purchaseId: p.id },
    });
    await recordEvent(
      tx,
      args.organizationId,
      "report.generation.queued",
      tracked,
    );
    return "applied";
  });
}

/** An asynchronous payment method (e.g. bank debit) failed after checkout. */
export async function applyFailed(
  args: EventRef & {
    organizationId: string;
    purchaseId: string;
    checkoutSessionId: string;
  },
): Promise<ApplyResult> {
  return withOrg(args.organizationId, async (tx) => {
    if (!(await recordEventTx(tx, args.eventId, args.eventType)))
      return "duplicate_event";
    const updated = await tx
      .update(tables.purchase)
      .set({ status: "failed" })
      .where(
        and(
          eq(tables.purchase.id, args.purchaseId),
          eq(tables.purchase.stripeCheckoutSessionId, args.checkoutSessionId),
          eq(tables.purchase.status, "pending"),
        ),
      )
      .returning({
        id: tables.purchase.id,
        reportRequestId: tables.purchase.reportRequestId,
      });
    if (updated[0])
      await recordEvent(tx, args.organizationId, "payment.failed", {
        reportRequestId: updated[0].reportRequestId,
        kind: "full",
        data: { purchaseId: updated[0].id },
      });
    return updated.length ? "applied" : "ignored";
  });
}

/** A full refund in Stripe ends access to the paid report. */
export async function applyRefund(
  args: EventRef & {
    organizationId: string;
    purchaseId: string;
    paymentIntentId: string;
  },
): Promise<ApplyResult> {
  return withOrg(args.organizationId, async (tx) => {
    if (!(await recordEventTx(tx, args.eventId, args.eventType)))
      return "duplicate_event";
    const updated = await tx
      .update(tables.purchase)
      .set({ status: "refunded", refundedAt: new Date() })
      .where(
        and(
          eq(tables.purchase.id, args.purchaseId),
          eq(tables.purchase.stripePaymentIntentId, args.paymentIntentId),
          eq(tables.purchase.status, "paid"),
        ),
      )
      .returning({ id: tables.purchase.id });
    return updated.length ? "applied" : "unknown_purchase";
  });
}

/** Paid deep report ceiling (D11, APPROVED 2026-12-10). */
export const DEEP_CEILING_USD = 15;

/** The deep run of a paid purchase, for starting the job right after the webhook. */
export async function paidDeepRun(
  organizationId: string,
  purchaseId: string,
): Promise<string | null> {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({ run: tables.purchase.deepScanRunId })
      .from(tables.purchase)
      .where(
        and(
          eq(tables.purchase.id, purchaseId),
          eq(tables.purchase.status, "paid"),
        ),
      ),
  );
  return rows[0]?.run ?? null;
}

/**
 * The 24-hour promise was missed (S5): marks the refund requested once, stops the deep
 * scan, and queues the Stripe refund and the customer email through the outbox. Returns
 * the outbox event ids to deliver now, or [] if a refund was already requested.
 */
export async function requestDeliveryRefund(args: {
  organizationId: string;
  purchaseId: string;
  reportRequestId: string;
  origin: string;
}): Promise<string[]> {
  return withOrg(args.organizationId, async (tx) => {
    const now = new Date();
    const [p] = await tx
      .update(tables.purchase)
      .set({ refundRequestedAt: now, updatedAt: now })
      .where(
        and(
          eq(tables.purchase.id, args.purchaseId),
          eq(tables.purchase.status, "paid"),
          isNull(tables.purchase.refundRequestedAt),
        ),
      )
      .returning({ run: tables.purchase.deepScanRunId });
    if (!p) return [];
    if (p.run)
      await tx
        .update(tables.scanRun)
        .set({
          status: "failed",
          errorCode: "refunded",
          lockedUntil: null,
          finishedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(tables.scanRun.id, p.run),
            inArray(tables.scanRun.status, ["queued", "running", "failed"]),
          ),
        );
    const events = await tx
      .insert(tables.integrationEvent)
      .values([
        {
          organizationId: args.organizationId,
          provider: "stripe",
          kind: "stripe.refund.create",
          dedupeKey: `stripe.refund:${args.purchaseId}`,
          payload: { purchaseId: args.purchaseId },
        },
        {
          organizationId: args.organizationId,
          provider: "resend",
          kind: "resend.email.deep_refunded",
          dedupeKey: `resend.deep_refunded:${args.purchaseId}`,
          payload: {
            reportRequestId: args.reportRequestId,
            origin: args.origin,
          },
        },
      ])
      .onConflictDoNothing({ target: tables.integrationEvent.dedupeKey })
      .returning({ id: tables.integrationEvent.id });
    return events.map((e) => e.id);
  });
}

/** What the refund call needs, read at send time. */
export async function loadPurchaseForRefund(
  organizationId: string,
  purchaseId: string,
) {
  const rows = await withOrg(organizationId, (tx) =>
    tx
      .select({
        id: tables.purchase.id,
        status: tables.purchase.status,
        reportRequestId: tables.purchase.reportRequestId,
        paymentIntentId: tables.purchase.stripePaymentIntentId,
        refundRequestedAt: tables.purchase.refundRequestedAt,
        stripeRefundId: tables.purchase.stripeRefundId,
      })
      .from(tables.purchase)
      .where(eq(tables.purchase.id, purchaseId)),
  );
  return rows[0] ?? null;
}

export async function saveStripeRefundId(
  organizationId: string,
  purchaseId: string,
  refundId: string,
): Promise<void> {
  await withOrg(organizationId, (tx) =>
    tx
      .update(tables.purchase)
      .set({ stripeRefundId: refundId, updatedAt: new Date() })
      .where(eq(tables.purchase.id, purchaseId)),
  );
}
