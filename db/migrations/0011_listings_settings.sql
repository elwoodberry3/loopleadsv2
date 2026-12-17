CREATE TYPE "app"."listing_site" AS ENUM('bing', 'apple', 'facebook', 'bbb', 'angi');--> statement-breakpoint
CREATE TYPE "app"."listing_status" AS ENUM('listed', 'not_listed', 'unsure');--> statement-breakpoint
CREATE TABLE "app"."business_listing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"business_key" text NOT NULL,
	"site" "app"."listing_site" NOT NULL,
	"status" "app"."listing_status" NOT NULL,
	"url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_listing_site_key" UNIQUE("organization_id","business_key","site")
);
--> statement-breakpoint
ALTER TABLE "app"."app_user" ADD COLUMN "locale_chosen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."business_listing" ADD CONSTRAINT "business_listing_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Hand-written security for the signed-in app (S6). Down: down/0011_listings_settings.down.sql
ALTER TABLE app.business_listing ADD CONSTRAINT business_listing_url_check
  CHECK (url IS NULL OR (length(url) <= 300 AND url ~ '^https://'));
--> statement-breakpoint
ALTER TABLE app.business_listing ADD CONSTRAINT business_listing_key_check
  CHECK (length(business_key) BETWEEN 1 AND 200);
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON app.business_listing TO loopleads_app;
--> statement-breakpoint
ALTER TABLE app.business_listing ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY org_isolation ON app.business_listing FOR ALL TO loopleads_app
  USING (organization_id = app.current_org_id())
  WITH CHECK (organization_id = app.current_org_id());
--> statement-breakpoint
CREATE TRIGGER business_listing_set_updated_at BEFORE UPDATE ON app.business_listing
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();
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
  -- A language chosen in Settings (S6) outlives later sign-ins.
  UPDATE app.app_user u SET last_sign_in_at = now(),
    locale = CASE WHEN u.locale_chosen_at IS NULL THEN p_locale ELSE u.locale END
    WHERE u.id = v_user.id;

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
-- The email language chosen in Settings. Only the user's own row; the caller passes the
-- user id it resolved from a verified sign-in.
CREATE FUNCTION app.set_account_locale(p_user uuid, p_locale app.locale)
  RETURNS void
  LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  UPDATE app.app_user SET locale = p_locale, locale_chosen_at = now() WHERE id = p_user;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.set_account_locale(uuid, app.locale) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.set_account_locale(uuid, app.locale) TO loopleads_app;
