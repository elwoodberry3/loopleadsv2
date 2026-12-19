-- Reverses 0013_events_retention.sql. Recorded events are dropped (measures restart empty).
DROP FUNCTION IF EXISTS app.retention_sweep(boolean);
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.late_reports(integer, integer);
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.generation_latency(timestamptz, timestamptz);
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.event_measures(timestamptz, timestamptz);
--> statement-breakpoint
DROP TABLE IF EXISTS app.app_event;
