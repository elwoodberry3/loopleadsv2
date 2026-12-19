# Roll back a migration

Every migration has a hand-written rollback in `db/migrations/down/`. Rollbacks can drop data
(each file says what); take a backup first ([restore-database.md](restore-database.md)).

1. Decide how many steps: the newest migration is the last entry in `db/migrations/meta/_journal.json`.
2. Deploy the previous app version first if the new code depends on the new columns (Vercel →
   Deployments → the previous production deployment → **Promote**).
3. Run `pnpm db:rollback 1` with `DATABASE_MIGRATION_URL` set to the target database (staging
   first, always). For staging, the **DB migrate (staging)** workflow applies forward only.
4. Check: `select hash, created_at from drizzle.__drizzle_migrations order by created_at desc limit 3;` and
   open the site.

Rehearsed on a fresh database by `tests/integration/migrations.test.ts` for every step.
