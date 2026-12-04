-- Reverses 0003_locale.sql. Drops each lead's stored language (it falls back to English).
ALTER TABLE "app"."lead" DROP COLUMN IF EXISTS "locale";
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."locale";
