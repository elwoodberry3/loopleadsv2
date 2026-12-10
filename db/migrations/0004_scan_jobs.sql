-- Scan jobs (ADR-0009): scan_run doubles as the job queue for baseline (free) and deep
-- (paid) scans. Additive only. Down: db/migrations/down/0004_scan_jobs.down.sql
CREATE TYPE "app"."scan_kind" AS ENUM('baseline', 'deep');--> statement-breakpoint
ALTER TABLE "app"."scan_run" ADD COLUMN "kind" "app"."scan_kind" DEFAULT 'baseline' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."scan_run" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."scan_run" ADD COLUMN "locked_until" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "scan_run_due_idx" ON "app"."scan_run" USING btree ("status","locked_until");--> statement-breakpoint
-- Claim runnable scans across organizations with a lease (SKIP LOCKED, so two workers never
-- take the same run). A run is claimable when queued, or running with an expired lease
-- (the worker died). Increments attempts; runs at p_max_attempts are left for the
-- caller to mark failed. Optional p_ids narrows the claim (run right after submit).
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
