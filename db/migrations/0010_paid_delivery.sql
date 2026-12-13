ALTER TABLE "app"."purchase" ADD COLUMN "refund_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."purchase" ADD COLUMN "stripe_refund_id" text;--> statement-breakpoint
ALTER TABLE "app"."purchase" ADD CONSTRAINT "purchase_stripe_refund_id_unique" UNIQUE("stripe_refund_id");--> statement-breakpoint
-- Hand-written: the hourly delivery check (S5). Down: down/0010_paid_delivery.down.sql
-- Paid purchases whose deep report is not delivered yet (delivered = deep snapshot with a
-- stored PDF, owner decision 2026-12-12), across organizations, oldest payment first.
CREATE FUNCTION app.undelivered_paid_reports(p_limit integer)
  RETURNS TABLE (
    purchase_id uuid, organization_id uuid, report_request_id uuid, paid_at timestamptz,
    scan_run_id uuid, run_status app.scan_run_status, locked_until timestamptz,
    has_snapshot boolean
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
BEGIN
  IF p_limit NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'invalid limit' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT p.id, p.organization_id, p.report_request_id, p.paid_at,
      r.id, r.status, r.locked_until,
      EXISTS (SELECT 1 FROM app.report_snapshot s WHERE s.scan_run_id = r.id)
    FROM app.purchase p
    LEFT JOIN app.scan_run r ON r.id = p.deep_scan_run_id
    WHERE p.status = 'paid'
      AND p.refund_requested_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM app.report_snapshot s
        JOIN app.report_file f ON f.report_snapshot_id = s.id AND f.status = 'stored'
        WHERE s.scan_run_id = p.deep_scan_run_id
      )
    ORDER BY p.paid_at
    LIMIT p_limit;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.undelivered_paid_reports(integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.undelivered_paid_reports(integer) TO loopleads_app;
