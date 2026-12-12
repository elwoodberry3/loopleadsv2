-- Reverses 0005_purchases.sql. DESTRUCTIVE: drops purchase records and the Stripe event
-- log. Stripe keeps its own copy of every payment; export purchases before running this
-- anywhere with real data.
DROP FUNCTION IF EXISTS app.record_stripe_event(text, text);
--> statement-breakpoint
DROP TABLE IF EXISTS app.stripe_event;
--> statement-breakpoint
DROP TABLE IF EXISTS app.purchase;
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."purchase_status";
