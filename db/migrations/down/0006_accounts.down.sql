-- Reverses 0006_accounts.sql. Keeps app_user rows; drops only the new columns and functions.
DROP FUNCTION IF EXISTS app.resolve_account(text);
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.ensure_account(text, text, app.locale, jsonb);
--> statement-breakpoint
ALTER TABLE "app"."app_user" DROP COLUMN IF EXISTS "last_sign_in_at";
--> statement-breakpoint
ALTER TABLE "app"."app_user" DROP COLUMN IF EXISTS "locale";
