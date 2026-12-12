CREATE TYPE "app"."scan_answer_status" AS ENUM('pending', 'ok', 'failed', 'skipped');--> statement-breakpoint
CREATE TABLE "app"."scan_answer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"scan_run_id" uuid NOT NULL,
	"question_id" text NOT NULL,
	"style" text NOT NULL,
	"question" text NOT NULL,
	"surface" text NOT NULL,
	"run" integer NOT NULL,
	"status" "app"."scan_answer_status" DEFAULT 'pending' NOT NULL,
	"named_self" boolean,
	"named" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"citations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"model" text,
	"ms" integer,
	"cost_usd" numeric(10, 4),
	"error_code" text,
	"answered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scan_answer_slot_key" UNIQUE("scan_run_id","question_id","surface","run"),
	CONSTRAINT "scan_answer_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "app"."scan_run" ADD COLUMN "cost_usd" numeric(10, 4) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."scan_run" ADD COLUMN "budget_usd" numeric(6, 2);--> statement-breakpoint
ALTER TABLE "app"."scan_run" ADD COLUMN "plan" jsonb;--> statement-breakpoint
ALTER TABLE "app"."scan_answer" ADD CONSTRAINT "scan_answer_run_fk" FOREIGN KEY ("organization_id","scan_run_id") REFERENCES "app"."scan_run"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scan_answer_run_status_idx" ON "app"."scan_answer" USING btree ("scan_run_id","status");--> statement-breakpoint
-- Hand-written security and functions for the deep scan (S4, ADR-0009). Down: down/0009_deep_scan.down.sql
ALTER TABLE app.scan_answer ADD CONSTRAINT scan_answer_run_check CHECK (run BETWEEN 1 AND 10);
--> statement-breakpoint
ALTER TABLE app.scan_run ADD CONSTRAINT scan_run_cost_check CHECK (cost_usd >= 0 AND (budget_usd IS NULL OR budget_usd > 0));
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON app.scan_answer TO loopleads_app;
--> statement-breakpoint
ALTER TABLE app.scan_answer ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY org_isolation ON app.scan_answer FOR ALL TO loopleads_app
  USING (organization_id = app.current_org_id())
  WITH CHECK (organization_id = app.current_org_id());
--> statement-breakpoint
CREATE TRIGGER scan_answer_set_updated_at BEFORE UPDATE ON app.scan_answer
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
-- The free and deep workers claim only their own kind. A deep run is claimable only once a
-- ceiling is set (started), so a paid purchase alone does not start spending (S4: manual start).
DROP FUNCTION app.claim_scan_runs(integer, integer, integer, uuid[]);
--> statement-breakpoint
CREATE FUNCTION app.claim_scan_runs(p_limit integer, p_lease_seconds integer, p_max_attempts integer, p_ids uuid[] DEFAULT NULL, p_kind app.scan_kind DEFAULT 'baseline')
  RETURNS TABLE (
    id uuid, organization_id uuid, report_request_id uuid, kind app.scan_kind, attempts integer
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF p_limit NOT BETWEEN 1 AND 50 OR p_lease_seconds NOT BETWEEN 30 AND 3600
     OR p_max_attempts NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'invalid claim arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    WITH due AS (
      SELECT r.id FROM app.scan_run r
      WHERE (p_ids IS NULL OR r.id = ANY (p_ids))
        AND r.kind = p_kind
        AND (r.kind = 'baseline' OR r.budget_usd IS NOT NULL)
        AND r.attempts < p_max_attempts
        AND (
          r.status = 'queued'
          OR (r.status = 'running' AND r.locked_until < now())
        )
      ORDER BY r.created_at
      LIMIT p_limit
      FOR UPDATE SKIP LOCKED
    )
    UPDATE app.scan_run r
      SET status = 'running',
          locked_until = now() + make_interval(secs => p_lease_seconds),
          attempts = r.attempts + 1,
          started_at = coalesce(r.started_at, now()),
          updated_at = now()
      FROM due WHERE r.id = due.id
      RETURNING r.id, r.organization_id, r.report_request_id, r.kind, r.attempts;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.claim_scan_runs(integer, integer, integer, uuid[], app.scan_kind) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.claim_scan_runs(integer, integer, integer, uuid[], app.scan_kind) TO loopleads_app;
--> statement-breakpoint
-- Starts (or restarts) the deep scan of a report with a PAID purchase: sets the ceiling,
-- takes the free report's data mode, and resets a failed run. Refuses anything unpaid, so
-- only a verified Stripe webhook can ever lead to a deep report. Returns the run id.
CREATE FUNCTION app.start_deep_scan(p_report_request_id uuid, p_budget_usd numeric DEFAULT 15)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
DECLARE
  v_purchase app.purchase%ROWTYPE;
  v_mode app.data_mode;
  v_run uuid;
BEGIN
  IF p_budget_usd IS NULL OR p_budget_usd <= 0 OR p_budget_usd > 15 THEN
    RAISE EXCEPTION 'budget must be above 0 and at most 15' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_purchase FROM app.purchase
    WHERE report_request_id = p_report_request_id AND status = 'paid'
    ORDER BY paid_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no paid purchase for this report' USING ERRCODE = 'P0002';
  END IF;
  SELECT data_mode INTO v_mode FROM app.scan_run
    WHERE report_request_id = p_report_request_id AND kind = 'baseline'
    ORDER BY created_at LIMIT 1;
  v_run := v_purchase.deep_scan_run_id;
  IF v_run IS NULL THEN
    INSERT INTO app.scan_run (organization_id, report_request_id, provider, data_mode, kind)
      VALUES (v_purchase.organization_id, p_report_request_id, 'deep', coalesce(v_mode, 'live'), 'deep')
      RETURNING id INTO v_run;
    UPDATE app.purchase SET deep_scan_run_id = v_run, updated_at = now() WHERE id = v_purchase.id;
  END IF;
  -- A finished deep report is never redone; anything else starts again from its plan.
  UPDATE app.scan_run
    SET budget_usd = p_budget_usd,
        data_mode = coalesce(v_mode, data_mode),
        status = CASE WHEN status IN ('complete', 'partial') THEN status ELSE 'queued' END,
        attempts = CASE WHEN status IN ('complete', 'partial') THEN attempts ELSE 0 END,
        error_code = CASE WHEN status IN ('complete', 'partial') THEN error_code ELSE NULL END,
        locked_until = CASE WHEN status IN ('complete', 'partial') THEN locked_until ELSE NULL END,
        updated_at = now()
    WHERE id = v_run;
  RETURN v_run;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.start_deep_scan(uuid, numeric) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.start_deep_scan(uuid, numeric) TO loopleads_app;
