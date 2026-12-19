-- Reverses 0012_acquisition.sql. Per-report acquisition data is dropped; the lead's own
-- attribution rows are untouched.
ALTER TABLE "app"."report_request" DROP COLUMN IF EXISTS "acquisition";
--> statement-breakpoint
ALTER TABLE "app"."report_request" DROP COLUMN IF EXISTS "acquisition_channel";
--> statement-breakpoint
ALTER TABLE "app"."intake_session" DROP COLUMN IF EXISTS "channel";
