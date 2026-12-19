# Restore the database

Supabase keeps daily backups, and point-in-time recovery (PITR) on paid plans. Turn on PITR for
the production project before launch.

1. Stop writes: in Vercel, set `LAUNCH_APPROVED` to empty and redeploy production (the site shows
   the holding page; webhooks still arrive and Stripe retries them for up to 3 days).
2. Supabase → Project → Database → Backups: restore to a point just before the problem (PITR) or
   the last daily backup. Restoring replaces the database.
3. Run `pnpm db:migrate` against it if the backup predates the latest migration.
4. Re-enable `LAUNCH_APPROVED=true`, redeploy, and replay Stripe events received during the gap
   (Stripe → Webhooks → endpoint → Event deliveries → Resend): the app ignores duplicates.
5. Check the release checklist's smoke tests.

Report PDFs live in Supabase Storage (bucket `reports`) and are not restored with the database;
a missing PDF is re-printed from its snapshot by re-queuing its `report_file` row.
