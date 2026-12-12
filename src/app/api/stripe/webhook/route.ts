import { receiveStripeWebhook } from "@/use-cases/checkout/checkout";

/**
 * Stripe webhook. The signature is checked against the raw body before anything is read;
 * only these verified events grant or remove access to the paid report.
 */
export async function POST(request: Request): Promise<Response> {
  const { status, body } = await receiveStripeWebhook(
    await request.text(),
    request.headers.get("stripe-signature"),
  );
  return Response.json(body, { status });
}
