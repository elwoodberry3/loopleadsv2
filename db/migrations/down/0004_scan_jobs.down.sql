-- Reverses 0004_scan_jobs.sql. Drops the scan job columns (queue state only; no report data).
DROP FUNCTION IF EXISTS app.claim_scan_runs(integer, integer, integer, uuid[]);
--> statement-breakpoint
DROP INDEX IF EXISTS app.scan_run_due_idx;
--> statement-breakpoint
ALTER TABLE "app"."scan_run" DROP COLUMN IF EXISTS "locked_until";
--> statement-breakpoint
ALTER TABLE "app"."scan_run" DROP COLUMN IF EXISTS "attempts";
--> statement-breakpoint
ALTER TABLE "app"."scan_run" DROP COLUMN IF EXISTS "kind";
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."scan_kind";
