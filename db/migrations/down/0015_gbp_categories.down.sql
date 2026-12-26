-- Reverses 0015_gbp_categories.sql: removes Google categories no business or report uses.
-- Categories in use stay (deleting them would break existing rows).
DELETE FROM app.category c
WHERE c.source = 'gbp'
  AND NOT EXISTS (SELECT 1 FROM app.business b WHERE b.category_id = c.id)
  AND NOT EXISTS (SELECT 1 FROM app.report_target t WHERE t.category_id = c.id);
