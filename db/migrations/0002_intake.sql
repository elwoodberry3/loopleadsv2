-- Intake support (Slice A). Down: db/migrations/down/0002_intake.down.sql

-- Interim category list (D6 OPEN). Must match src/contracts/categories.ts.
INSERT INTO app.category (slug, label, source) VALUES
  ('hvac', 'HVAC (heating and air conditioning)', 'interim'),
  ('plumbing', 'Plumbing', 'interim'),
  ('electrical', 'Electrical', 'interim'),
  ('roofing', 'Roofing', 'interim'),
  ('general-contracting', 'General contracting', 'interim'),
  ('home-remodeling', 'Home remodeling', 'interim'),
  ('kitchen-bath-remodeling', 'Kitchen and bath remodeling', 'interim'),
  ('landscaping', 'Landscaping', 'interim'),
  ('lawn-care', 'Lawn care', 'interim'),
  ('tree-service', 'Tree service', 'interim'),
  ('pest-control', 'Pest control', 'interim'),
  ('house-cleaning', 'House cleaning', 'interim'),
  ('carpet-cleaning', 'Carpet cleaning', 'interim'),
  ('painting', 'Painting', 'interim'),
  ('flooring', 'Flooring', 'interim'),
  ('garage-door', 'Garage door services', 'interim'),
  ('handyman', 'Handyman', 'interim'),
  ('pool-spa', 'Pool and spa service', 'interim'),
  ('fencing', 'Fencing', 'interim'),
  ('concrete-masonry', 'Concrete and masonry', 'interim'),
  ('foundation-repair', 'Foundation repair', 'interim'),
  ('water-damage-restoration', 'Water damage restoration', 'interim'),
  ('mold-remediation', 'Mold remediation', 'interim'),
  ('septic', 'Septic services', 'interim'),
  ('water-heater', 'Water heater services', 'interim'),
  ('solar', 'Solar installation', 'interim'),
  ('windows-doors', 'Windows and doors', 'interim'),
  ('gutters', 'Gutter services', 'interim'),
  ('siding', 'Siding', 'interim'),
  ('insulation', 'Insulation', 'interim'),
  ('appliance-repair', 'Appliance repair', 'interim'),
  ('locksmith', 'Locksmith', 'interim'),
  ('moving', 'Moving services', 'interim'),
  ('junk-removal', 'Junk removal', 'interim')
ON CONFLICT (slug) DO UPDATE SET label = EXCLUDED.label, source = EXCLUDED.source, active = true;
--> statement-breakpoint

-- Fixed-window rate limiting. Keys are '<scope>:<64 hex HMAC>', never raw IPs or emails.
-- Returns true while the caller is within the limit.
CREATE FUNCTION app.hit_rate_limit(p_key_hash text, p_window_seconds integer, p_max integer)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
DECLARE
  v_window timestamptz;
  v_count integer;
BEGIN
  IF p_key_hash IS NULL OR p_key_hash !~ '^[a-z]+:[0-9a-f]{64}$'
     OR p_window_seconds NOT BETWEEN 1 AND 86400
     OR p_max NOT BETWEEN 1 AND 10000 THEN
    RAISE EXCEPTION 'invalid rate limit arguments' USING ERRCODE = '22023';
  END IF;
  v_window := to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds);

  INSERT INTO app.rate_limit_bucket AS b (key_hash, window_start, count)
    VALUES (p_key_hash, v_window, 1)
    ON CONFLICT (key_hash, window_start) DO UPDATE SET count = b.count + 1
    RETURNING b.count INTO v_count;

  DELETE FROM app.rate_limit_bucket
    WHERE key_hash = p_key_hash AND window_start < v_window - interval '1 day';

  RETURN v_count <= p_max;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.hit_rate_limit(text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.hit_rate_limit(text, integer, integer) TO loopleads_app;
--> statement-breakpoint

-- Resolve an intake session from the SHA-256 of its cookie token (before the org is known).
CREATE FUNCTION app.find_intake_session(p_token_hash text)
  RETURNS TABLE (
    session_id uuid, organization_id uuid, lead_id uuid,
    status app.intake_status, step text, expires_at timestamptz
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF p_token_hash IS NULL OR p_token_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'invalid token hash' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT s.id, s.organization_id, s.lead_id, s.status, s.step, s.expires_at
    FROM app.intake_session s WHERE s.token_hash = p_token_hash;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.find_intake_session(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.find_intake_session(text) TO loopleads_app;
--> statement-breakpoint

-- Claim due outbox events across organizations with a lease (SKIP LOCKED, so concurrent
-- drains never take the same event). Increments attempts. Optional p_ids narrows the claim.
CREATE FUNCTION app.claim_integration_events(p_limit integer, p_lease_seconds integer, p_ids uuid[] DEFAULT NULL)
  RETURNS TABLE (
    id uuid, organization_id uuid, provider text, kind text, payload jsonb, attempts integer
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path = app, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  IF p_limit NOT BETWEEN 1 AND 100 OR p_lease_seconds NOT BETWEEN 10 AND 3600 THEN
    RAISE EXCEPTION 'invalid claim arguments' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    WITH due AS (
      SELECT e.id FROM app.integration_event e
      WHERE (p_ids IS NULL OR e.id = ANY (p_ids))
        AND (
          (e.status = 'pending' AND e.next_attempt_at <= now())
          OR (e.status = 'processing' AND e.locked_until < now())
        )
      ORDER BY e.next_attempt_at
      LIMIT p_limit
      FOR UPDATE SKIP LOCKED
    )
    UPDATE app.integration_event e
      SET status = 'processing',
          locked_until = now() + make_interval(secs => p_lease_seconds),
          attempts = e.attempts + 1
      FROM due WHERE e.id = due.id
      RETURNING e.id, e.organization_id, e.provider, e.kind, e.payload, e.attempts;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.claim_integration_events(integer, integer, uuid[]) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.claim_integration_events(integer, integer, uuid[]) TO loopleads_app;
