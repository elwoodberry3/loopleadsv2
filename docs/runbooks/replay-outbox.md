# Replay a failed email or HubSpot sync

Outbox events that used up their retries are `dead` in `app.integration_event` (kept 90 days).

1. Find it: `select id, provider, kind, attempts, last_error_code from app.integration_event where status = 'dead' order by updated_at desc limit 20;`
2. Fix the cause first (an expired key, a Resend domain problem, a HubSpot property).
3. Put it back in the queue:
   `update app.integration_event set status = 'pending', attempts = 0, next_attempt_at = now(), locked_until = null where id = '<event id>';`
4. The next drain sends it (on the next customer action, or call the outbox cron with
   `Authorization: Bearer $CRON_SECRET`). Emails use idempotency keys, so a replay never sends twice
   if the first try actually went out.
