import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { recordStripeEvent, tables, withOrg } from "@/server/db";

type Tx = Parameters<Parameters<typeof withOrg>[1]>[0];

export type PurchaseState = "none" | "pending" | "paid" | "failed" | "refunded";

export type CheckoutContext = {
  reportRequestId: string;
  email: string;
  baselineReady: boolean;
  /** Latest purchase attempt that reached Stripe (has a Checkout session). */
  purchase: PurchaseState;
};

/** What the results page and the checkout start need, inside the organization. */
export async function loadCheckoutContext(
  organizationId: string,
  sessionId: string,
): Promise<CheckoutContext | null> {
  return withOrg(organizationId, async (tx) => {
    const [request] = await tx
      .select({
        id: tables.reportRequest.id,
        status: tables.reportRequest.status,
      })
      .from(tables.reportRequest)
      .where(eq(tables.reportRequest.idempotencyKey, `intake:${sessionId}`));
    const [lead] = await tx
      .select({ email: tables.lead.email })
      .from(tables.lead);
    if (!request || !lead) return null;
    return {
      reportRequestId: request.id,
      email: lead.email,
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
    const [scan] = await tx
      .insert(tables.scanRun)
      .values({
        organizationId: args.organizationId,
        reportRequestId: p.reportRequestId,
        provider: "deep",
        dataMode: "live",
        kind: "deep",
      })
      .returning({ id: tables.scanRun.id });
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
      .returning({ id: tables.purchase.id });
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
