CREATE TYPE "app"."purchase_status" AS ENUM('pending', 'paid', 'failed', 'refunded');--> statement-breakpoint
CREATE TABLE "app"."purchase" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"report_request_id" uuid NOT NULL,
	"status" "app"."purchase_status" DEFAULT 'pending' NOT NULL,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"stripe_price_id" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"currency" text NOT NULL,
	"deep_scan_run_id" uuid,
	"paid_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_stripe_checkout_session_id_unique" UNIQUE("stripe_checkout_session_id"),
	CONSTRAINT "purchase_stripe_payment_intent_id_unique" UNIQUE("stripe_payment_intent_id"),
	CONSTRAINT "purchase_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
CREATE TABLE "app"."stripe_event" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."purchase" ADD CONSTRAINT "purchase_request_fk" FOREIGN KEY ("organization_id","report_request_id") REFERENCES "app"."report_request"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."purchase" ADD CONSTRAINT "purchase_deep_scan_fk" FOREIGN KEY ("organization_id","deep_scan_run_id") REFERENCES "app"."scan_run"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "purchase_request_idx" ON "app"."purchase" USING btree ("report_request_id");--> statement-breakpoint
-- Hand-written security for purchases (ADR-0002, ADR-0009). Down: down/0005_purchases.down.sql
GRANT SELECT, INSERT, UPDATE ON app.purchase TO loopleads_app;
--> statement-breakpoint
ALTER TABLE app.purchase ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY org_isolation ON app.purchase FOR ALL TO loopleads_app
  USING (organization_id = app.current_org_id())
  WITH CHECK (organization_id = app.current_org_id());
--> statement-breakpoint
CREATE TRIGGER purchase_set_updated_at BEFORE UPDATE ON app.purchase
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
-- The app role has no grant on stripe_event; it records events only through this function.
ALTER TABLE app.stripe_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE FUNCTION app.record_stripe_event(p_id text, p_type text) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
BEGIN
  IF p_id IS NULL OR p_id !~ '^evt_[A-Za-z0-9_]{1,250}$' THEN
    RAISE EXCEPTION 'invalid stripe event id';
  END IF;
  IF p_type IS NULL OR length(p_type) > 100 THEN
    RAISE EXCEPTION 'invalid stripe event type';
  END IF;
  INSERT INTO app.stripe_event (id, type) VALUES (p_id, p_type) ON CONFLICT (id) DO NOTHING;
  RETURN FOUND;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.record_stripe_event(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.record_stripe_event(text, text) TO loopleads_app;
