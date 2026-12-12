CREATE TYPE "app"."report_file_kind" AS ENUM('pdf');--> statement-breakpoint
CREATE TYPE "app"."report_file_status" AS ENUM('queued', 'rendering', 'stored', 'failed');--> statement-breakpoint
CREATE TABLE "app"."report_file" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"report_request_id" uuid NOT NULL,
	"report_snapshot_id" uuid NOT NULL,
	"kind" "app"."report_file_kind" DEFAULT 'pdf' NOT NULL,
	"locale" "app"."locale" DEFAULT 'en' NOT NULL,
	"status" "app"."report_file_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"template_version" integer NOT NULL,
	"storage_path" text,
	"byte_size" integer,
	"sha256" text,
	"error_code" text,
	"stored_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "report_file_snapshot_key" UNIQUE("report_snapshot_id","kind","locale"),
	CONSTRAINT "report_file_org_id_key" UNIQUE("organization_id","id")
);
--> statement-breakpoint
ALTER TABLE "app"."report_file" ADD CONSTRAINT "report_file_request_fk" FOREIGN KEY ("organization_id","report_request_id") REFERENCES "app"."report_request"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."report_file" ADD CONSTRAINT "report_file_snapshot_fk" FOREIGN KEY ("organization_id","report_snapshot_id") REFERENCES "app"."report_snapshot"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "report_file_due_idx" ON "app"."report_file" USING btree ("status","locked_until");--> statement-breakpoint
CREATE INDEX "report_file_request_idx" ON "app"."report_file" USING btree ("report_request_id");-- Hand-written security for report files (ADR-0002, ADR-0010). Down: down/0008_report_files.down.sql
ALTER TABLE app.report_file ADD CONSTRAINT report_file_stored_check CHECK (
  status <> 'stored'
  OR (storage_path IS NOT NULL AND byte_size > 0 AND sha256 ~ '^[0-9a-f]{64}$' AND stored_at IS NOT NULL)
);
--> statement-breakpoint
-- Storage paths hold ids only (never a name or email).
ALTER TABLE app.report_file ADD CONSTRAINT report_file_path_check CHECK (
  storage_path IS NULL OR storage_path ~ '^org/[0-9a-f-]{36}/[0-9a-f-]{36}/[a-z]{2}-v[0-9]+\.pdf$'
);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON app.report_file TO loopleads_app;
--> statement-breakpoint
ALTER TABLE app.report_file ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY org_isolation ON app.report_file FOR ALL TO loopleads_app
  USING (organization_id = app.current_org_id())
  WITH CHECK (organization_id = app.current_org_id());
--> statement-breakpoint
CREATE TRIGGER report_file_set_updated_at BEFORE UPDATE ON app.report_file
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
--> statement-breakpoint
-- Claim renderable files across organizations with a lease (SKIP LOCKED), like
-- app.claim_scan_runs. Claimable: queued, or rendering with an expired lease. Files at
-- p_max_attempts are left for the caller to mark failed. Optional p_ids narrows the claim.
CREATE FUNCTION app.claim_report_files(p_limit integer, p_lease_seconds integer, p_max_attempts integer, p_ids uuid[] DEFAULT NULL)
  RETURNS TABLE (
    id uuid, organization_id uuid, report_request_id uuid, report_snapshot_id uuid,
    locale app.locale, template_version integer, attempts integer
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF p_limit NOT BETWEEN 1 AND 20 OR p_lease_seconds NOT BETWEEN 30 AND 900
     OR p_max_attempts NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'invalid claim arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    WITH due AS (
      SELECT f.id FROM app.report_file f
      WHERE (p_ids IS NULL OR f.id = ANY (p_ids))
        AND f.attempts < p_max_attempts
        AND (
          f.status = 'queued'
          OR (f.status = 'rendering' AND f.locked_until < now())
        )
      ORDER BY f.created_at
      LIMIT p_limit
      FOR UPDATE SKIP LOCKED
    )
    UPDATE app.report_file f
      SET status = 'rendering',
          locked_until = now() + make_interval(secs => p_lease_seconds),
          attempts = f.attempts + 1,
          updated_at = now()
      FROM due WHERE f.id = due.id
      RETURNING f.id, f.organization_id, f.report_request_id, f.report_snapshot_id,
        f.locale, f.template_version, f.attempts;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.claim_report_files(integer, integer, integer, uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.claim_report_files(integer, integer, integer, uuid[]) TO loopleads_app;
--> statement-breakpoint
-- Reports made before S3 get a PDF too: one queued file per existing baseline snapshot,
-- in the language of the lead's latest form post.
INSERT INTO app.report_file (organization_id, report_request_id, report_snapshot_id, locale, template_version)
SELECT s.organization_id, s.report_request_id, s.id, coalesce(l.locale, 'en'), 1
FROM app.report_snapshot s
JOIN app.scan_run r ON r.id = s.scan_run_id AND r.kind = 'baseline'
LEFT JOIN app.lead l ON l.organization_id = s.organization_id
ON CONFLICT DO NOTHING;
