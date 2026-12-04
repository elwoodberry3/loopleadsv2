-- Security layer (hand-written; see docs/decisions/ADR-0002-database.md).
-- Runtime role, grants, row level security, the one unscoped entry point
-- (app.upsert_lead) and integrity triggers. Down: db/migrations/down/0001_security.down.sql

-- Runtime role. NOLOGIN group role; each environment creates its own LOGIN user
-- that is a member of it (credentials never live in migrations). No BYPASSRLS.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'loopleads_app') THEN
    CREATE ROLE loopleads_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;
--> statement-breakpoint

-- The schema is private by default. Supabase's Data API roles get nothing.
REVOKE ALL ON SCHEMA app FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM %I', r);
    END IF;
  END LOOP;
END
$$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO loopleads_app;
--> statement-breakpoint

-- Table grants. No DELETE anywhere; consent and snapshots are insert-only.
GRANT SELECT, UPDATE ON app.organization TO loopleads_app;
--> statement-breakpoint
GRANT SELECT ON app.app_user, app.membership, app.category TO loopleads_app;
--> statement-breakpoint
GRANT SELECT, UPDATE ON app.lead TO loopleads_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON app.attribution, app.consent, app.report_snapshot TO loopleads_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON
  app.intake_session, app.business, app.location, app.report_target, app.report_request,
  app.scan_run, app.delivery, app.integration_event
TO loopleads_app;
--> statement-breakpoint

-- The organization the current transaction is scoped to. NULL when unset, which
-- makes every org policy evaluate to false: unscoped queries see nothing.
CREATE FUNCTION app.current_org_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.current_org_id() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_org_id() TO loopleads_app;
--> statement-breakpoint

-- Row level security on every table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organization', 'app_user', 'membership', 'lead', 'attribution', 'consent',
    'intake_session', 'category', 'business', 'location', 'report_target',
    'report_request', 'scan_run', 'report_snapshot', 'delivery', 'integration_event',
    'rate_limit_bucket'
  ] LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END
$$;
--> statement-breakpoint

-- Tenant isolation for every organization-owned table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'membership', 'lead', 'attribution', 'consent', 'intake_session', 'business',
    'location', 'report_target', 'report_request', 'scan_run', 'report_snapshot',
    'delivery', 'integration_event'
  ] LOOP
    EXECUTE format(
      'CREATE POLICY org_isolation ON app.%I FOR ALL TO loopleads_app '
      'USING (organization_id = app.current_org_id()) '
      'WITH CHECK (organization_id = app.current_org_id())',
      t
    );
  END LOOP;
END
$$;
--> statement-breakpoint
CREATE POLICY org_isolation ON app.organization FOR ALL TO loopleads_app
  USING (id = app.current_org_id())
  WITH CHECK (id = app.current_org_id());
--> statement-breakpoint
CREATE POLICY member_of_current_org ON app.app_user FOR SELECT TO loopleads_app
  USING (EXISTS (
    SELECT 1 FROM app.membership m
    WHERE m.user_id = app_user.id AND m.organization_id = app.current_org_id()
  ));
--> statement-breakpoint
CREATE POLICY readable_by_app ON app.category FOR SELECT TO loopleads_app USING (true);
--> statement-breakpoint
-- rate_limit_bucket: RLS on, no policy, no grant. Accessed only through a
-- SECURITY DEFINER function (added with rate limiting in Slice A).

-- The single unscoped entry point: find or create the lead (and its prospect
-- organization) for a normalized email. Returns ids only.
CREATE FUNCTION app.upsert_lead(p_email text, p_email_normalized text)
  RETURNS TABLE (lead_id uuid, organization_id uuid, created boolean)
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_org uuid;
  v_lead uuid;
BEGIN
  IF p_email_normalized IS NULL
     OR p_email_normalized <> lower(btrim(p_email_normalized))
     OR length(p_email_normalized) > 320
     OR position('@' IN p_email_normalized) < 2
     OR p_email IS NULL
     OR lower(btrim(p_email)) <> p_email_normalized THEN
    RAISE EXCEPTION 'invalid email for upsert_lead' USING ERRCODE = '22023';
  END IF;

  SELECT l.id, l.organization_id INTO v_lead, v_org
    FROM app.lead l WHERE l.email_normalized = p_email_normalized;
  IF FOUND THEN
    UPDATE app.lead SET email = btrim(p_email), updated_at = now() WHERE id = v_lead;
    RETURN QUERY SELECT v_lead, v_org, false;
    RETURN;
  END IF;

  INSERT INTO app.organization (kind) VALUES ('prospect') RETURNING id INTO v_org;
  INSERT INTO app.lead (organization_id, email, email_normalized)
    VALUES (v_org, btrim(p_email), p_email_normalized)
    ON CONFLICT (email_normalized) DO NOTHING
    RETURNING id INTO v_lead;

  IF v_lead IS NULL THEN
    -- Lost a race with a concurrent insert of the same email: discard our org.
    DELETE FROM app.organization WHERE id = v_org;
    SELECT l.id, l.organization_id INTO v_lead, v_org
      FROM app.lead l WHERE l.email_normalized = p_email_normalized;
    RETURN QUERY SELECT v_lead, v_org, false;
    RETURN;
  END IF;

  RETURN QUERY SELECT v_lead, v_org, true;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.upsert_lead(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.upsert_lead(text, text) TO loopleads_app;
--> statement-breakpoint

-- Integrity triggers.
CREATE FUNCTION app.reject_mutation() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable (% rejected)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = '55000';
END
$$;
--> statement-breakpoint
CREATE TRIGGER report_snapshot_immutable BEFORE UPDATE OR DELETE ON app.report_snapshot
  FOR EACH ROW EXECUTE FUNCTION app.reject_mutation();
--> statement-breakpoint
CREATE TRIGGER consent_append_only BEFORE UPDATE OR DELETE ON app.consent
  FOR EACH ROW EXECUTE FUNCTION app.reject_mutation();
--> statement-breakpoint

CREATE FUNCTION app.set_updated_at() RETURNS trigger
  LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END
$$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'organization', 'app_user', 'membership', 'lead', 'intake_session', 'category',
    'business', 'location', 'report_request', 'scan_run', 'delivery', 'integration_event'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER set_updated_at BEFORE UPDATE ON app.%I '
      'FOR EACH ROW EXECUTE FUNCTION app.set_updated_at()',
      t
    );
  END LOOP;
END
$$;
