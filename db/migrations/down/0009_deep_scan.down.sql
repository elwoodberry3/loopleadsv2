-- Reverses 0009_deep_scan.sql. Deletes all deep-scan answers; deep snapshots already stored stay.
DROP FUNCTION IF EXISTS app.start_deep_scan(uuid, numeric);
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.claim_scan_runs(integer, integer, integer, uuid[], app.scan_kind);
--> statement-breakpoint
CREATE FUNCTION app.claim_scan_runs(p_limit integer, p_lease_seconds integer, p_max_attempts integer, p_ids uuid[] DEFAULT NULL)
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
REVOKE ALL ON FUNCTION app.claim_scan_runs(integer, integer, integer, uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.claim_scan_runs(integer, integer, integer, uuid[]) TO loopleads_app;
--> statement-breakpoint
DROP TABLE IF EXISTS app.scan_answer;
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."scan_answer_status";
--> statement-breakpoint
ALTER TABLE app.scan_run DROP CONSTRAINT IF EXISTS scan_run_cost_check;
--> statement-breakpoint
ALTER TABLE app.scan_run DROP COLUMN IF EXISTS plan;
--> statement-breakpoint
ALTER TABLE app.scan_run DROP COLUMN IF EXISTS budget_usd;
--> statement-breakpoint
ALTER TABLE app.scan_run DROP COLUMN IF EXISTS cost_usd;
