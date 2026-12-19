# Re-run a stuck or failed report

Find the report id from the alert or the customer's report URL (`/account/reports/<id>`).

## Free report
1. In Supabase SQL (production), check its scan:
   `select status, attempts, error_code from app.scan_run where report_request_id = '<id>' and kind = 'baseline';`
2. If `failed` and the cause is fixed (provider back, model changed), let the customer start a new
   report: the free limit allows one per business per month, so for a failed one reset the run:
   `update app.scan_run set status = 'queued', attempts = 0, error_code = null, locked_until = null where report_request_id = '<id>' and kind = 'baseline';`
   then open the report page (it starts a worker) or wait for the outbox cron.
3. If the report is ready but has no PDF, the hourly check and the outbox cron re-request PDF jobs.

## Full (paid) report
1. The hourly check restarts stalled or failed paid scans automatically, keeping answers already
   collected (the $15 ceiling covers all tries). To start it now, run the GitHub workflow
   **Deep scan (staging)** for staging, or in production call `app.start_deep_scan('<id>', 15)`
   in Supabase SQL and open the report page.
2. Never start a deep scan for an unpaid report: the database function refuses it.
3. If it can't be delivered within 24 hours of payment, the refund goes out automatically.
