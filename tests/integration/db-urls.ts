/**
 * Integration tests run against a disposable Postgres server (Docker locally, a service
 * container in CI). TEST_DATABASE_ADMIN_URL must point at a superuser on that server;
 * these tests create and drop their own databases and a test-only login role.
 */
export const TEST_DB = "loopleads_test";
export const MIGRATION_TEST_DB = "loopleads_migration_test";
// Test-only credentials for a throwaway local/CI server. Not a secret.
export const TEST_APP_LOGIN = "loopleads_app_test";
export const TEST_APP_PASSWORD = "loopleads_app_test";

export function adminUrl(database = "postgres"): string {
  const raw = process.env.TEST_DATABASE_ADMIN_URL;
  if (!raw) {
    throw new Error(
      "TEST_DATABASE_ADMIN_URL is not set. Start a disposable Postgres with `pnpm db:test:up` " +
        "and export TEST_DATABASE_ADMIN_URL=postgres://postgres:postgres@localhost:54329/postgres",
    );
  }
  const url = new URL(raw);
  url.pathname = `/${database}`;
  return url.toString();
}

export function appUrl(database = TEST_DB): string {
  const url = new URL(adminUrl(database));
  url.username = TEST_APP_LOGIN;
  url.password = TEST_APP_PASSWORD;
  return url.toString();
}
