# ADR-0002: Database, migrations and tenant isolation

Date: 2026-11-28. Status: APPROVED (D3 Drizzle; prospect organization per lead).

## Context

Supabase Postgres is the approved host. CLAUDE.md requires every customer-owned row to
carry `organization_id` and every protected query to be scoped, deny by default. The app
talks to Postgres from server code only; browsers never query the database.

## Decision

1. **Drizzle ORM 0.45 + drizzle-kit 0.31 + postgres.js 3.4.** Table shapes live in
   `src/server/db/schema`; `pnpm db:generate` writes SQL migrations to `db/migrations`.
   postgres.js stays on 3.x, the line drizzle tests against (4.0 shipped 2026-10).
2. **Private `app` schema.** Not exposed by Supabase's Data API. `anon` and
   `authenticated` get no privileges on it.
3. **Two roles.** Migrations run as the owner (`DATABASE_MIGRATION_URL`). The app runs as a
   LOGIN user that is a member of `loopleads_app` (`DATABASE_URL`): no BYPASSRLS, no DELETE,
   no DDL, insert-only on `consent`, `attribution` and `report_snapshot`.
4. **Row level security on every table, keyed on a transaction setting.**
   `withOrg(orgId, fn)` runs `set_config('app.org_id', orgId, true)` inside a transaction;
   policies compare `organization_id` with `app.current_org_id()`. With no scope the setting
   is NULL, so queries return nothing and writes fail. Transaction-local settings work with
   Supabase's transaction pooler (connections use `prepare: false`).
   We do not use Supabase's `auth.uid()` policies: our server is the only client.
5. **Same-tenant foreign keys.** Child tables reference parents through
   `(organization_id, id)`, so a row cannot point at another tenant's row even by id.
6. **One unscoped entry point.** `app.upsert_lead(email, email_normalized)` is SECURITY
   DEFINER with a fixed search_path. It finds or creates the lead and its **prospect
   organization** (one per lead) and returns ids only. Any new unscoped function needs a
   test and review.
7. **Integrity in the database.** Triggers reject UPDATE/DELETE on `report_snapshot`
   (immutable) and `consent` (append-only), even for the owner.
8. **Down migrations by hand.** drizzle-kit has none, so each migration has
   `db/migrations/down/<tag>.down.sql`. `pnpm db:rollback [n|all]` runs them and removes the
   bookkeeping row. CI applies, rolls back and re-applies on a fresh Postgres 17, and fails
   if `schema.ts` and the committed migrations drift.

## Environments

- Supabase projects: one for staging/preview, one for production (separate). Each creates
  its own LOGIN user in `loopleads_app`; credentials live only in Vercel env settings.
- Production migrations run only with the owner's explicit approval (CLAUDE.md).

## Consequences

- Business code must go through `withOrg` or a named unscoped function; lint stops other
  layers from importing the db layer or a driver.
- Roles are cluster-wide: rolling back the security migration keeps `loopleads_app` if
  another database on the same server still uses it.
- Supabase Auth (if chosen, D20) will link `app_user.auth_subject` to `auth.users.id`; it
  does not change the RLS model above.
