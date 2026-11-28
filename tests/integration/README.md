# tests/integration

Tests against a real, disposable Postgres 17 (the Supabase major version).

```bash
pnpm db:test:up    # docker: postgres:17 on localhost:54329
export TEST_DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:54329/postgres
pnpm test:integration
pnpm db:test:down
```

Global setup recreates the `loopleads_test` database, applies every migration as the owner,
and creates a test-only LOGIN user in the `loopleads_app` role. Tests then connect exactly
like production: as the RLS-bound role. Never point `TEST_DATABASE_ADMIN_URL` at a shared
or hosted database; the tests drop and create databases.
