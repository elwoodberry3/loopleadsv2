-- Customer language (ADR-0005, LL-CR-2026-001 F1). Additive only.
-- Down: db/migrations/down/0003_locale.down.sql
CREATE TYPE "app"."locale" AS ENUM('en', 'es');--> statement-breakpoint
ALTER TABLE "app"."lead" ADD COLUMN "locale" "app"."locale" DEFAULT 'en' NOT NULL;
