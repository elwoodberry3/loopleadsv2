import "server-only";
import Stripe from "stripe";
import { z } from "zod";

/**
 * Stripe Checkout for the paid deep report (ADR-0009). Card details stay on Stripe's
 * hosted page. Only what the app reads is validated; everything else is ignored.
 */
export type StripeCheckoutClient = ReturnType<typeof createStripeClient>;

const priceSchema = z.object({
  id: z.string(),
  active: z.boolean(),
  type: z.literal("one_time"),
  currency: z.string().length(3),
  unit_amount: z.number().int().positive(),
});

export type CheckoutPrice = {
  id: string;
  amountCents: number;
  currency: string;
};

export function createStripeClient(opts: {
  secretKey: string;
  webhookSecret: string;
}) {
  const stripe = new Stripe(opts.secretKey, {
    maxNetworkRetries: 2,
    timeout: 20_000,
    appInfo: { name: "LoopLeads" },
  });
  return {
    /** The price the server charges; the browser never sends a price. */
    async getPrice(priceId: string): Promise<CheckoutPrice> {
      const p = priceSchema.parse(await stripe.prices.retrieve(priceId));
      if (!p.active) throw new Error("price_inactive");
      return { id: p.id, amountCents: p.unit_amount, currency: p.currency };
    },

    async createCheckoutSession(args: {
      purchaseId: string;
      organizationId: string;
      reportRequestId: string;
      priceId: string;
      customerEmail: string;
      locale: "en" | "es";
      successUrl: string;
      cancelUrl: string;
    }): Promise<{ id: string; url: string }> {
      const metadata = {
        purchase_id: args.purchaseId,
        organization_id: args.organizationId,
        report_request_id: args.reportRequestId,
      };
      const session = await stripe.checkout.sessions.create(
        {
          mode: "payment",
          line_items: [{ price: args.priceId, quantity: 1 }],
          customer_email: args.customerEmail,
          client_reference_id: args.purchaseId,
          metadata,
          payment_intent_data: { metadata },
          locale: args.locale,
          success_url: args.successUrl,
          cancel_url: args.cancelUrl,
        },
        { idempotencyKey: `checkout:${args.purchaseId}` },
      );
      if (!session.url) throw new Error("checkout_url_missing");
      return { id: session.id, url: session.url };
    },

    /**
     * Full refund of a paid report (S5: not delivered within 24 hours). The idempotency
     * key makes a retried call return the same refund instead of refunding twice.
     */
    async refundPayment(args: {
      paymentIntentId: string;
      purchaseId: string;
      organizationId: string;
      reportRequestId: string;
    }): Promise<
      | { ok: true; refundId: string }
      | { ok: false; retryable: boolean; code: string }
    > {
      try {
        const refund = await stripe.refunds.create(
          {
            payment_intent: args.paymentIntentId,
            reason: "requested_by_customer",
            metadata: {
              purchase_id: args.purchaseId,
              organization_id: args.organizationId,
              report_request_id: args.reportRequestId,
              cause: "not_delivered_24h",
            },
          },
          { idempotencyKey: `refund:${args.purchaseId}` },
        );
        return { ok: true, refundId: z.string().parse(refund.id) };
      } catch (error) {
        const e = error as {
          statusCode?: number;
          code?: string;
          type?: string;
        };
        const status = e.statusCode ?? 0;
        return {
          ok: false,
          retryable: status === 0 || status === 429 || status >= 500,
          code: (e.code ?? e.type ?? `stripe_${status}`).slice(0, 60),
        };
      }
    },

    /** Throws unless the body was signed by Stripe with our endpoint secret. */
    verifyEvent(rawBody: string, signature: string | null): Stripe.Event {
      if (!signature) throw new Error("signature_missing");
      return stripe.webhooks.constructEvent(
        rawBody,
        signature,
        opts.webhookSecret,
      );
    },
  };
}

const metadataSchema = z.object({
  purchase_id: z.uuid(),
  organization_id: z.uuid(),
  report_request_id: z.uuid(),
});
export type PurchaseMetadata = z.infer<typeof metadataSchema>;

const idOf = z
  .union([z.string(), z.object({ id: z.string() })])
  .nullable()
  .optional()
  .transform((v) => (v == null ? null : typeof v === "string" ? v : v.id));

export const checkoutSessionSchema = z.object({
  id: z.string().startsWith("cs_"),
  payment_status: z.enum(["paid", "unpaid", "no_payment_required"]),
  amount_total: z.number().int().nullable(),
  currency: z.string().nullable(),
  payment_intent: idOf,
  metadata: metadataSchema,
});

export const chargeSchema = z.object({
  id: z.string(),
  payment_intent: idOf,
  refunded: z.boolean(),
  metadata: metadataSchema.partial().optional(),
});
