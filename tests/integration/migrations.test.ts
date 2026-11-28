import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  rollbackMigrations,
  runMigrations,
} from "../../src/server/db/migrations";
import { recreateDatabase } from "./admin";
import { adminUrl, MIGRATION_TEST_DB } from "./db-urls";

const url = () => adminUrl(MIGRATION_TEST_DB);
let sql: postgres.Sql;

async function appTableCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from information_schema.tables where table_schema = 'app'`;
  return row!.n;
}
async function appliedCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from drizzle.__drizzle_migrations`;
  return row!.n;
}
async function rlsEnabled(table: string) {
  const [row] = await sql<{ on: boolean }[]>`
    select relrowsecurity as on from pg_class where oid = ${`app.${table}`}::regclass`;
  return row!.on;
}

describe("migrations", () => {
  beforeAll(async () => {
    await recreateDatabase(MIGRATION_TEST_DB);
    sql = postgres(url(), { max: 1, onnotice: () => {} });
  });
  afterAll(async () => {
    await sql.end();
  });

  it("apply cleanly to a fresh database", async () => {
    await runMigrations(url());
    expect(await appTableCount()).toBe(17);
    expect(await appliedCount()).toBe(2);
    expect(await rlsEnabled("lead")).toBe(true);
  });

  it("are idempotent when re-run", async () => {
    await runMigrations(url());
    expect(await appliedCount()).toBe(2);
  });

  it("roll back one step (security layer) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 1)).toEqual(["0001_security"]);
    expect(await rlsEnabled("lead")).toBe(false);
    expect(await appliedCount()).toBe(1);
    await runMigrations(url());
    expect(await rlsEnabled("lead")).toBe(true);
    expect(await appliedCount()).toBe(2);
  });

  it("roll back completely and re-apply", async () => {
    expect(await rollbackMigrations(url(), "all")).toEqual([
      "0001_security",
      "0000_init",
    ]);
    expect(await appTableCount()).toBe(0);
    expect(await appliedCount()).toBe(0);
    await runMigrations(url());
    expect(await appTableCount()).toBe(17);
    expect(await appliedCount()).toBe(2);
  });
});
