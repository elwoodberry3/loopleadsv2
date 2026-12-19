CREATE TABLE "app"."app_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" text NOT NULL,
	"report_request_id" uuid,
	"kind" text,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."app_event" ADD CONSTRAINT "app_event_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "app_event_name_time_idx" ON "app"."app_event" USING btree ("name","occurred_at");--> statement-breakpoint
CREATE INDEX "app_event_report_idx" ON "app"."app_event" USING btree ("report_request_id");--> statement-breakpoint
-- Hand-written security and functions (S8). Down: down/0013_events_retention.down.sql
ALTER TABLE app.app_event ADD CONSTRAINT app_event_name_check CHECK (name IN (
  'account.registration.started', 'account.registration.completed',
  'account.authentication.completed', 'report.free.requested', 'report.upgrade.selected',
  'payment.checkout.started', 'payment.succeeded', 'payment.failed',
  'report.generation.queued', 'report.generation.started', 'report.generation.completed',
  'report.generation.failed', 'report.notification.sent', 'report.notification.failed',
  'report.viewed', 'report.downloaded'));
--> statement-breakpoint
ALTER TABLE app.app_event ADD CONSTRAINT app_event_kind_check
  CHECK (kind IS NULL OR kind IN ('free', 'full'));
--> statement-breakpoint
ALTER TABLE app.app_event ADD CONSTRAINT app_event_data_check
  CHECK (jsonb_typeof(data) = 'object' AND pg_column_size(data) <= 2048);
--> statement-breakpoint
GRANT SELECT, INSERT ON app.app_event TO loopleads_app;
--> statement-breakpoint
ALTER TABLE app.app_event ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY org_isolation ON app.app_event FOR ALL TO loopleads_app
  USING (organization_id = app.current_org_id())
  WITH CHECK (organization_id = app.current_org_id());
--> statement-breakpoint
-- Counts per event for the owner's Measures page: no rows, ids or personal data leave.
CREATE FUNCTION app.event_measures(p_from timestamptz, p_to timestamptz)
  RETURNS TABLE (name text, kind text, events bigint, reports bigint, organizations bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT e.name, e.kind, count(*), count(DISTINCT e.report_request_id),
    count(DISTINCT e.organization_id)
  FROM app.app_event e
  WHERE e.occurred_at >= p_from AND e.occurred_at < p_to
  GROUP BY e.name, e.kind;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.event_measures(timestamptz, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.event_measures(timestamptz, timestamptz) TO loopleads_app;
--> statement-breakpoint
-- Time from "queued" to "completed" per report and kind (§17.2 generation latency).
CREATE FUNCTION app.generation_latency(p_from timestamptz, p_to timestamptz)
  RETURNS TABLE (kind text, reports bigint, p50_seconds double precision, p90_seconds double precision)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  WITH spans AS (
    SELECT q.kind, extract(epoch FROM min(c.occurred_at) - min(q.occurred_at)) AS seconds
    FROM app.app_event q
    JOIN app.app_event c ON c.report_request_id = q.report_request_id
      AND c.kind = q.kind AND c.name = 'report.generation.completed'
    WHERE q.name = 'report.generation.queued'
      AND q.occurred_at >= p_from AND q.occurred_at < p_to
    GROUP BY q.report_request_id, q.kind
  )
  SELECT s.kind, count(*),
    percentile_cont(0.5) WITHIN GROUP (ORDER BY s.seconds),
    percentile_cont(0.9) WITHIN GROUP (ORDER BY s.seconds)
  FROM spans s GROUP BY s.kind;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.generation_latency(timestamptz, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.generation_latency(timestamptz, timestamptz) TO loopleads_app;
--> statement-breakpoint
-- Reports past the delivery targets (DEC-011): free not Ready after p_free_minutes, full
-- not delivered p_full_minutes after payment. Looks back one day for free, two for full.
CREATE FUNCTION app.late_reports(p_free_minutes integer, p_full_minutes integer)
  RETURNS TABLE (report_request_id uuid, organization_id uuid, kind text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT r.id, r.organization_id, 'free'
  FROM app.report_request r
  WHERE r.status <> 'failed'
    AND r.created_at < now() - make_interval(mins => p_free_minutes)
    AND r.created_at > now() - interval '1 day'
    AND NOT EXISTS (
      SELECT 1 FROM app.report_file f JOIN app.report_snapshot s ON s.id = f.report_snapshot_id
      JOIN app.scan_run sr ON sr.id = s.scan_run_id
      WHERE f.report_request_id = r.id AND f.status = 'stored' AND sr.kind = 'baseline')
  UNION ALL
  SELECT p.report_request_id, p.organization_id, 'full'
  FROM app.purchase p
  WHERE p.status = 'paid' AND p.refund_requested_at IS NULL
    AND p.paid_at < now() - make_interval(mins => p_full_minutes)
    AND p.paid_at > now() - interval '2 days'
    AND NOT EXISTS (
      SELECT 1 FROM app.report_file f JOIN app.report_snapshot s ON s.id = f.report_snapshot_id
      JOIN app.scan_run sr ON sr.id = s.scan_run_id
      WHERE f.report_request_id = p.report_request_id AND f.status = 'stored' AND sr.kind = 'deep');
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.late_reports(integer, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.late_reports(integer, integer) TO loopleads_app;
--> statement-breakpoint
-- Retention (DEC-009, ADR-0003 periods). p_apply = false only counts. Leads with no purchase
-- after 24 months are counted, never deleted here: deleting an organization also needs
-- HubSpot told first, which the application does (S8 runbook).
CREATE FUNCTION app.retention_sweep(p_apply boolean)
  RETURNS TABLE (item text, rows bigint)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM app.intake_session WHERE expires_at < now() - interval '30 days';
  IF p_apply THEN DELETE FROM app.intake_session WHERE expires_at < now() - interval '30 days'; END IF;
  item := 'intake_session'; rows := n; RETURN NEXT;

  SELECT count(*) INTO n FROM app.rate_limit_bucket WHERE window_start < now() - interval '24 hours';
  IF p_apply THEN DELETE FROM app.rate_limit_bucket WHERE window_start < now() - interval '24 hours'; END IF;
  item := 'rate_limit_bucket'; rows := n; RETURN NEXT;

  SELECT count(*) INTO n FROM app.integration_event
    WHERE status = 'done' AND processed_at < now() - interval '30 days';
  IF p_apply THEN DELETE FROM app.integration_event
    WHERE status = 'done' AND processed_at < now() - interval '30 days'; END IF;
  item := 'integration_event_done'; rows := n; RETURN NEXT;

  SELECT count(*) INTO n FROM app.integration_event
    WHERE status = 'dead' AND updated_at < now() - interval '90 days';
  IF p_apply THEN DELETE FROM app.integration_event
    WHERE status = 'dead' AND updated_at < now() - interval '90 days'; END IF;
  item := 'integration_event_dead'; rows := n; RETURN NEXT;

  SELECT count(*) INTO n FROM app.attribution WHERE captured_at < now() - interval '24 months';
  IF p_apply THEN DELETE FROM app.attribution WHERE captured_at < now() - interval '24 months'; END IF;
  item := 'attribution'; rows := n; RETURN NEXT;

  SELECT count(*) INTO n FROM app.lead l
    WHERE l.updated_at < now() - interval '24 months'
      AND NOT EXISTS (SELECT 1 FROM app.purchase p
        WHERE p.organization_id = l.organization_id AND p.status IN ('paid', 'refunded'));
  item := 'stale_lead_review'; rows := n; RETURN NEXT;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.retention_sweep(boolean) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.retention_sweep(boolean) TO loopleads_app;
