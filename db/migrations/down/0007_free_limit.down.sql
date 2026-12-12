-- Reverses 0007_free_limit.sql.
DROP FUNCTION IF EXISTS app.recent_free_report(text, integer);
--> statement-breakpoint
DROP INDEX IF EXISTS "app"."report_request_business_key_idx";
--> statement-breakpoint
ALTER TABLE "app"."report_request" DROP COLUMN IF EXISTS "business_key";
