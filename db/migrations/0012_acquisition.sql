ALTER TABLE "app"."intake_session" ADD COLUMN "channel" text DEFAULT 'campaign_landing' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."report_request" ADD COLUMN "acquisition_channel" text;--> statement-breakpoint
ALTER TABLE "app"."report_request" ADD COLUMN "acquisition" jsonb;--> statement-breakpoint
-- Hand-written checks (S7). Down: down/0012_acquisition.down.sql
ALTER TABLE app.intake_session ADD CONSTRAINT intake_session_channel_check
  CHECK (channel IN ('campaign_landing', 'website', 'account'));
--> statement-breakpoint
ALTER TABLE app.report_request ADD CONSTRAINT report_request_acquisition_channel_check
  CHECK (acquisition_channel IS NULL
    OR acquisition_channel IN ('campaign_landing', 'website', 'account'));
--> statement-breakpoint
ALTER TABLE app.report_request ADD CONSTRAINT report_request_acquisition_check
  CHECK (acquisition IS NULL
    OR (jsonb_typeof(acquisition) = 'object' AND pg_column_size(acquisition) <= 4096));
