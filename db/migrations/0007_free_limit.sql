ALTER TABLE "app"."report_request" ADD COLUMN "business_key" text;--> statement-breakpoint
CREATE INDEX "report_request_business_key_idx" ON "app"."report_request" USING btree ("business_key","created_at");--> statement-breakpoint
-- Hand-written: the monthly free-report limit across all organizations (DEC-008, ADR-0010).
-- Returns the most recent free report for this business key inside the window, if any. The
-- caller sees only an organization id and request id: no names or emails cross over.
CREATE FUNCTION app.recent_free_report(p_key text, p_days integer)
  RETURNS TABLE (organization_id uuid, report_request_id uuid)
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
BEGIN
  IF p_key IS NULL OR p_key !~ '^business:[0-9a-f]{64}$' OR p_days NOT BETWEEN 1 AND 366 THEN
    RAISE EXCEPTION 'invalid free report lookup' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
    SELECT r.organization_id, r.id
    FROM app.report_request r
    WHERE r.business_key = p_key
      AND r.status <> 'failed'
      AND r.created_at > now() - make_interval(days => p_days)
    ORDER BY r.created_at DESC
    LIMIT 1;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.recent_free_report(text, integer) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.recent_free_report(text, integer) TO loopleads_app;
