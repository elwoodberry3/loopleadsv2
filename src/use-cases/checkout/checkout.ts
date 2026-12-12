import "server-only";
import type Stripe from "stripe";
import {
  chargeSchema,
  checkoutSessionSchema,
  createStripeClient,
  type StripeCheckoutClient,
} from "@/integrations/stripe/client";
import {
  applyFailed,
  applyPaid,
  applyRefund,
  attachCheckoutSession,
  createPendingPurchase,
  loadCheckoutContext,
  recordIgnoredEvent,
  type ApplyResult,
  type PurchaseState,
} from "@/server/checkout/store";
import { stripeConfig } from "@/server/config";
import { log } from "@/server/log";
import { resolveSubmittedSession } from "@/use-cases/intake/calculator";

export function checkoutClient(): StripeCheckoutClient | null {
  const cfg = stripeConfig();
  return cfg
    ? createStripeClient({
        secretKey: cfg.secretKey,
        webhookSecret: cfg.webhookSecret,
      })
    : null;
}

/** Whether the results page offers checkout, and the state of any purchase. */
export async function getPurchaseState(
  token: string | undefined,
): Promise<{ enabled: boolean; purchase: PurchaseState }> {
  const enabled = stripeConfig() !== null;
  const ref = await resolveSubmittedSession(token);
  if (!ref) return { enabled, purchase: "none" };
  const ctx = await loadCheckoutContext(ref.organizationId, ref.sessionId);
  return { enabled, purchase: ctx?.purchase ?? "none" };
}

export type StartCheckoutResult =
  | { kind: "redirect"; url: string }
  | { kind: "already_paid" | "not_ready" | "unavailable" | "error" };

/**
 * Creates a pending purchase and a Stripe Checkout session for it. Runs inside the
 * visitor's request because the redirect needs the session URL (the one third-party call
 * not routed through the outbox; nothing is granted here).
 */
export async function startCheckout(
  token: string | undefined,
  urls: { success: string; cancel: string },
  locale: "en" | "es",
  client: StripeCheckoutClient | null = checkoutClient(),
): Promise<StartCheckoutResult> {
  const cfg = stripeConfig();
  if (!client || !cfg) return { kind: "unavailable" };
  const ref = await resolveSubmittedSession(token);
  if (!ref) return { kind: "not_ready" };
  const ctx = await loadCheckoutContext(ref.organizationId, ref.sessionId);
  if (!ctx || !ctx.baselineReady) return { kind: "not_ready" };
  if (ctx.purchase === "paid") return { kind: "already_paid" };
  try {
    const price = await client.getPrice(cfg.priceId);
    const purchaseId = await createPendingPurchase({
      organizationId: ref.organizationId,
      reportRequestId: ctx.reportRequestId,
      priceId: price.id,
      amountCents: price.amountCents,
      currency: price.currency,
    });
    const session = await client.createCheckoutSession({
      purchaseId,
      organizationId: ref.organizationId,
      reportRequestId: ctx.reportRequestId,
      priceId: price.id,
      customerEmail: ctx.email,
      locale,
      successUrl: urls.success,
      cancelUrl: urls.cancel,
    });
    await attachCheckoutSession(ref.organizationId, purchaseId, session.id);
    log.info("checkout.started", { purchaseId });
    return { kind: "redirect", url: session.url };
  } catch (error) {
    log.error("checkout.start_failed", { error: stripeErrorSummary(error) });
    return { kind: "error" };
  }
}

/** Stripe error type and code only (messages can echo request values). */
function stripeErrorSummary(error: unknown) {
  const e = error as {
    type?: string;
    code?: string;
    statusCode?: number;
    name?: string;
  };
  return { type: e.type ?? e.name, code: e.code, status: e.statusCode };
}

export const HANDLED_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "charge.refunded",
] as const;

/**
 * Applies one verified Stripe event. Throws only on unexpected failures, so the webhook
 * answers 500 and Stripe retries; anything else is recorded once and acknowledged.
 */
export async function handleStripeEvent(
  event: Stripe.Event,
): Promise<ApplyResult> {
  const ref = { eventId: event.id, eventType: event.type };
  let result: ApplyResult;
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.async_payment_failed": {
      const parsed = checkoutSessionSchema.safeParse(event.data.object);
      if (!parsed.success) {
        result = (await recordIgnoredEvent(event.id, event.type))
          ? "ignored"
          : "duplicate_event";
        break;
      }
      const s = parsed.data;
      const common = {
        ...ref,
        organizationId: s.metadata.organization_id,
        purchaseId: s.metadata.purchase_id,
        checkoutSessionId: s.id,
      };
      if (event.type === "checkout.session.async_payment_failed")
        result = await applyFailed(common);
      else if (s.payment_status === "paid")
        result = await applyPaid({
          ...common,
          paymentIntentId: s.payment_intent,
          amountCents: s.amount_total,
          currency: s.currency,
        });
      // Completed but not yet paid (delayed methods): wait for async_payment_succeeded.
      else
        result = (await recordIgnoredEvent(event.id, event.type))
          ? "ignored"
          : "duplicate_event";
      break;
    }
    case "charge.refunded": {
      const parsed = chargeSchema.safeParse(event.data.object);
      const c = parsed.success ? parsed.data : null;
      if (
        c?.refunded &&
        c.payment_intent &&
        c.metadata?.organization_id &&
        c.metadata.purchase_id
      )
        result = await applyRefund({
          ...ref,
          organizationId: c.metadata.organization_id,
          purchaseId: c.metadata.purchase_id,
          paymentIntentId: c.payment_intent,
        });
      // Partial refunds keep access; the owner decides those by hand.
      else
        result = (await recordIgnoredEvent(event.id, event.type))
          ? "ignored"
          : "duplicate_event";
      break;
    }
    default:
      result = (await recordIgnoredEvent(event.id, event.type))
        ? "ignored"
        : "duplicate_event";
  }
  const level =
    result === "amount_mismatch" || result === "unknown_purchase"
      ? "error"
      : "info";
  log[level]("stripe.event", { eventId: event.id, type: event.type, result });
  return result;
}

/** The webhook endpoint: verify the signature on the raw body, then apply the event. */
export async function receiveStripeWebhook(
  rawBody: string,
  signature: string | null,
  client: StripeCheckoutClient | null = checkoutClient(),
): Promise<{ status: number; body: unknown }> {
  if (!client)
    return { status: 503, body: { error: "checkout_not_configured" } };
  let event: Stripe.Event;
  try {
    event = client.verifyEvent(rawBody, signature);
  } catch {
    log.warn("stripe.signature_rejected");
    return { status: 400, body: { error: "invalid_signature" } };
  }
  try {
    return {
      status: 200,
      body: { received: true, result: await handleStripeEvent(event) },
    };
  } catch (error) {
    log.error("stripe.event_failed", {
      eventId: event.id,
      type: event.type,
      error,
    });
    return { status: 500, body: { error: "event_failed" } };
  }
}
