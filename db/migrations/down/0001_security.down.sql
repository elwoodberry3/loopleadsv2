-- Reverses 0001_security.sql. Statements separated like the up migration.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organization', 'app_user', 'membership', 'lead', 'intake_session', 'category',
    'business', 'location', 'report_request', 'scan_run', 'delivery', 'integration_event'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at ON app.%I', t);
  END LOOP;
END
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.set_updated_at();
--> statement-breakpoint
DROP TRIGGER IF EXISTS consent_append_only ON app.consent;
--> statement-breakpoint
DROP TRIGGER IF EXISTS report_snapshot_immutable ON app.report_snapshot;
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.reject_mutation();
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.upsert_lead(text, text);
--> statement-breakpoint
DROP POLICY IF EXISTS readable_by_app ON app.category;
--> statement-breakpoint
DROP POLICY IF EXISTS member_of_current_org ON app.app_user;
--> statement-breakpoint
DROP POLICY IF EXISTS org_isolation ON app.organization;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'membership', 'lead', 'attribution', 'consent', 'intake_session', 'business',
    'location', 'report_target', 'report_request', 'scan_run', 'report_snapshot',
    'delivery', 'integration_event'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON app.%I', t);
  END LOOP;
END
$$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organization', 'app_user', 'membership', 'lead', 'attribution', 'consent',
    'intake_session', 'category', 'business', 'location', 'report_target',
    'report_request', 'scan_run', 'report_snapshot', 'delivery', 'integration_event',
    'rate_limit_bucket'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END
$$;
--> statement-breakpoint
DROP FUNCTION IF EXISTS app.current_org_id();
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'loopleads_app') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA app FROM loopleads_app;
    REVOKE ALL ON SCHEMA app FROM loopleads_app;
    BEGIN
      DROP ROLE loopleads_app;
    EXCEPTION WHEN dependent_objects_still_exist THEN
      -- Roles are cluster-wide; another database on this server still uses it.
      RAISE NOTICE 'role loopleads_app is still used elsewhere and was kept';
    END;
  END IF;
END
$$;
