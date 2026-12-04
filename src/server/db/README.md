# src/server/db

Postgres access (Drizzle + postgres.js). See `docs/decisions/ADR-0002-database.md`.

- `schema/` — table definitions; `pnpm db:generate` turns changes into `db/migrations/*.sql`.
- `scoped.ts` — `withOrg(orgId, fn)`: the only way to query organization-owned rows.
  It sets `app.org_id` for one transaction; Postgres RLS does the rest.
- `unscoped.ts` — named SECURITY DEFINER entry points that run before an organization is
  known (currently only `upsertLead`). Add one only with a test and a review.
- `client.ts` — runtime connection (RLS-bound role). Internal; do not import elsewhere.
- `migrations.ts` — apply / roll back migrations (used by `pnpm db:migrate`, `pnpm db:rollback`).

Only `src/server/**` may import this folder or a database driver (lint-enforced).
