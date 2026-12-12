ALTER TABLE "app"."app_user" ADD COLUMN "locale" "app"."locale" DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."app_user" ADD COLUMN "last_sign_in_at" timestamp with time zone;--> statement-breakpoint
-- Hand-written security for accounts (ADR-0010). Down: down/0006_accounts.down.sql
-- Called after Supabase Auth has verified the sign-in code: links the verified identity to
-- one app_user, gives the user an organization (their lead's organization when this verified
-- email made a lead, otherwise a new one), and queues the welcome email once.
CREATE FUNCTION app.ensure_account(p_subject text, p_email text, p_locale app.locale, p_welcome jsonb)
  RETURNS TABLE (user_id uuid, organization_id uuid, created boolean, welcome_event_id uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
DECLARE
  v_norm text := lower(btrim(p_email));
  v_user app.app_user%ROWTYPE;
  v_org uuid;
  v_created boolean := false;
  v_event uuid;
BEGIN
  IF p_subject IS NULL OR p_subject !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' THEN
    RAISE EXCEPTION 'invalid auth subject';
  END IF;
  IF v_norm IS NULL OR length(v_norm) NOT BETWEEN 3 AND 320 OR position('@' IN v_norm) < 2 THEN
    RAISE EXCEPTION 'invalid email';
  END IF;
  IF p_welcome IS NULL OR jsonb_typeof(p_welcome) <> 'object' OR length(p_welcome::text) > 1000 THEN
    RAISE EXCEPTION 'invalid welcome payload';
  END IF;

  SELECT * INTO v_user FROM app.app_user u WHERE u.auth_subject = p_subject FOR UPDATE;
  IF NOT FOUND THEN
    SELECT * INTO v_user FROM app.app_user u WHERE u.email_normalized = v_norm FOR UPDATE;
    IF FOUND THEN
      IF v_user.auth_subject IS NOT NULL AND v_user.auth_subject <> p_subject THEN
        RAISE EXCEPTION 'email linked to another sign-in' USING ERRCODE = '23505';
      END IF;
      UPDATE app.app_user u SET auth_subject = p_subject WHERE u.id = v_user.id;
    ELSE
      INSERT INTO app.app_user (auth_subject, email, email_normalized, locale)
        VALUES (p_subject, btrim(p_email), v_norm, p_locale)
        RETURNING * INTO v_user;
      v_created := true;
    END IF;
  END IF;
  UPDATE app.app_user u SET last_sign_in_at = now(), locale = p_locale WHERE u.id = v_user.id;

  SELECT m.organization_id INTO v_org FROM app.membership m
    WHERE m.user_id = v_user.id ORDER BY m.created_at LIMIT 1;
  IF v_org IS NULL THEN
    -- The code proved control of this email, which is what the lead is keyed on.
    SELECT l.organization_id INTO v_org FROM app.lead l WHERE l.email_normalized = v_norm;
    IF v_org IS NULL THEN
      INSERT INTO app.organization (kind) VALUES ('prospect') RETURNING id INTO v_org;
    END IF;
    INSERT INTO app.membership (organization_id, user_id, role)
      VALUES (v_org, v_user.id, 'owner') ON CONFLICT DO NOTHING;
  END IF;

  IF v_created THEN
    INSERT INTO app.integration_event (organization_id, provider, kind, dedupe_key, payload)
      VALUES (v_org, 'resend', 'resend.email.welcome', 'resend.welcome:' || v_user.id,
              p_welcome || jsonb_build_object('userId', v_user.id))
      ON CONFLICT (dedupe_key) DO NOTHING
      RETURNING id INTO v_event;
  END IF;

  RETURN QUERY SELECT v_user.id, v_org, v_created, v_event;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.ensure_account(text, text, app.locale, jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.ensure_account(text, text, app.locale, jsonb) TO loopleads_app;
--> statement-breakpoint
-- The account behind a verified sign-in, for each signed-in request (no org context yet).
CREATE FUNCTION app.resolve_account(p_subject text)
  RETURNS TABLE (user_id uuid, organization_id uuid, email text, locale app.locale)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  SELECT u.id, m.organization_id, u.email, u.locale
  FROM app.app_user u
  JOIN app.membership m ON m.user_id = u.id
  WHERE u.auth_subject = p_subject
  ORDER BY m.created_at
  LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.resolve_account(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.resolve_account(text) TO loopleads_app;
