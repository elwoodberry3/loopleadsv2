-- Leadership measures as cohorts (S8 fix): each rate starts from the people or reports that
-- began a step in the window and counts how many of those reached the next step, at or after
-- the start. A rate can no longer exceed 100% because of earlier reports, or accounts made
-- outside the step that counts as "started".
CREATE FUNCTION app.funnel_measures(p_from timestamptz, p_to timestamptz)
  RETURNS TABLE (measure text, numerator bigint, denominator bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, app AS $$
  WITH defs (measure, start_name, start_kind, end_name, end_kind, by_org) AS (
    VALUES
      ('account_creation', 'account.registration.started', NULL::text,
        'account.authentication.completed', NULL::text, true),
      ('free_completion', 'report.free.requested', NULL, 'report.generation.completed', 'free', false),
      ('free_to_paid', 'report.generation.completed', 'free', 'payment.succeeded', NULL, false),
      ('payment_success', 'payment.checkout.started', NULL, 'payment.succeeded', NULL, false),
      ('paid_fulfilment', 'payment.succeeded', NULL, 'report.generation.completed', 'full', false),
      ('retrieval', 'report.generation.completed', NULL, 'report.viewed', NULL, false),
      ('pdf_download', 'report.generation.completed', NULL, 'report.downloaded', NULL, false)
  ),
  cohort AS (
    SELECT d.measure, d.end_name, d.end_kind, d.by_org,
      CASE WHEN d.by_org THEN e.organization_id ELSE e.report_request_id END AS subject,
      min(e.occurred_at) AS started_at
    FROM defs d
    JOIN app.app_event e ON e.name = d.start_name
      AND (d.start_kind IS NULL OR e.kind = d.start_kind)
    WHERE e.occurred_at >= p_from AND e.occurred_at < p_to
      AND (d.by_org OR e.report_request_id IS NOT NULL)
    GROUP BY 1, 2, 3, 4, 5
  ),
  reached AS (
    SELECT c.measure, EXISTS (
      SELECT 1 FROM app.app_event x
      WHERE x.name = c.end_name
        AND (c.end_kind IS NULL OR x.kind = c.end_kind)
        AND x.occurred_at >= c.started_at
        AND CASE WHEN c.by_org THEN x.organization_id = c.subject
                 ELSE x.report_request_id = c.subject END
    ) AS ok
    FROM cohort c
  )
  SELECT r.measure, count(*) FILTER (WHERE r.ok), count(*)
  FROM reached r GROUP BY r.measure
  UNION ALL
  SELECT 'notification_success',
    count(*) FILTER (WHERE e.name = 'report.notification.sent'), count(*)
  FROM app.app_event e
  WHERE e.name IN ('report.notification.sent', 'report.notification.failed')
    AND e.occurred_at >= p_from AND e.occurred_at < p_to
  HAVING count(*) > 0;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.funnel_measures(timestamptz, timestamptz) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.funnel_measures(timestamptz, timestamptz) TO loopleads_app;
