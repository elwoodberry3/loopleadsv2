-- Reverses 0008_report_files.sql. Drops the file records only: the PDFs stay in the private
-- "reports" storage bucket until removed there (they hold no personal data in their paths).
DROP FUNCTION IF EXISTS app.claim_report_files(integer, integer, integer, uuid[]);
--> statement-breakpoint
DROP TABLE IF EXISTS app.report_file;
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."report_file_status";
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."report_file_kind";
