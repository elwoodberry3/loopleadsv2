-- Reverses 0011_listings_settings.sql. Listing answers and chosen email languages are dropped
-- (the customer can enter them again).
DROP FUNCTION IF EXISTS app.set_account_locale(uuid, app.locale);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app.ensure_account(p_subject text, p_email text, p_locale app.locale, p_welcome jsonb)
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
DROP TABLE IF EXISTS app.business_listing;
--> statement-breakpoint
ALTER TABLE "app"."app_user" DROP COLUMN IF EXISTS "locale_chosen_at";
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."listing_status";
--> statement-breakpoint
DROP TYPE IF EXISTS "app"."listing_site";
