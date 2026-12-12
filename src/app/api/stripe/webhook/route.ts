import { after } from "next/server";
import {
  receiveStripeWebhook,
  startPaidDelivery,
} from "@/use-cases/checkout/checkout";

/**
 * Stripe webhook. The signature is checked against the raw body before anything is read;
 * only these verified events grant or remove access to the paid report. A new payment
 * starts its deep scan after the response (S5).
 */
export async function POST(request: Request): Promise<Response> {
  const { status, body, paid } = await receiveStripeWebhook(
    await request.text(),
    request.headers.get("stripe-signature"),
  );
  if (paid?.length) after(() => startPaidDelivery(paid));
  return Response.json(body, { status });
}
