-- Reverses 0002_intake.sql.
DROP FUNCTION IF EXISTS app.claim_integration_events(integer, integer, uuid[]);
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.find_intake_session(text);
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.hit_rate_limit(text, integer, integer);
--> statement-breakpoint
DELETE FROM app.rate_limit_bucket;
--> statement-breakpoint
-- Fails (FK) if a business already references an interim category; that is intended.
DELETE FROM app.category WHERE source = 'interim';
