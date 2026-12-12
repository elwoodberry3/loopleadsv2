-- Reverses 0010_paid_delivery.sql. Refund request times and Stripe refund ids are dropped
-- (Stripe keeps its own record of every refund).
DROP FUNCTION IF EXISTS app.undelivered_paid_reports(integer);
--> statement-breakpoint
ALTER TABLE "app"."purchase" DROP CONSTRAINT IF EXISTS "purchase_stripe_refund_id_unique";
--> statement-breakpoint
ALTER TABLE "app"."purchase" DROP COLUMN IF EXISTS "stripe_refund_id";
--> statement-breakpoint
ALTER TABLE "app"."purchase" DROP COLUMN IF EXISTS "refund_requested_at";
