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
async function functionExists(name: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app' and p.proname = ${name}`;
  return row!.n > 0;
}
async function leadHasLocale() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from information_schema.columns
    where table_schema = 'app' and table_name = 'lead' and column_name = 'locale'`;
  return row!.n > 0;
}
async function columnExists(table: string, column: string) {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from information_schema.columns
    where table_schema = 'app' and table_name = ${table} and column_name = ${column}`;
  return row!.n > 0;
}
async function interimCategoryCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from app.category where source = 'interim'`;
  return row!.n;
}
async function googleCategoryCount() {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from app.category where source = 'gbp'`;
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
    expect(await appTableCount()).toBe(23);
    expect(await appliedCount()).toBe(16);
    expect(await rlsEnabled("lead")).toBe(true);
    expect(await rlsEnabled("purchase")).toBe(true);
    expect(await functionExists("hit_rate_limit")).toBe(true);
    expect(await functionExists("claim_scan_runs")).toBe(true);
    expect(await functionExists("record_stripe_event")).toBe(true);
    expect(await functionExists("ensure_account")).toBe(true);
    expect(await functionExists("recent_free_report")).toBe(true);
    expect(await functionExists("claim_report_files")).toBe(true);
    expect(await rlsEnabled("report_file")).toBe(true);
    expect(await functionExists("start_deep_scan")).toBe(true);
    expect(await functionExists("undelivered_paid_reports")).toBe(true);
    expect(await functionExists("set_account_locale")).toBe(true);
    expect(await functionExists("funnel_measures")).toBe(true);
    expect(await rlsEnabled("business_listing")).toBe(true);
    expect(await interimCategoryCount()).toBeGreaterThan(0);
  });

  it("are idempotent when re-run", async () => {
    await runMigrations(url());
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 1 step (Google categories) and re-apply", async () => {
    expect(await googleCategoryCount()).toBe(4032);
    expect(await rollbackMigrations(url(), 1)).toEqual(["0015_gbp_categories"]);
    expect(await googleCategoryCount()).toBe(0);
    expect(await interimCategoryCount()).toBe(34);
    await runMigrations(url());
    expect(await googleCategoryCount()).toBe(4032);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 2 steps (funnel measures) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 2)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
    ]);
    expect(await functionExists("funnel_measures")).toBe(false);
    expect(await functionExists("event_measures")).toBe(true);
    await runMigrations(url());
    expect(await functionExists("funnel_measures")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 3 steps (events and retention) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 3)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
    ]);
    expect(await functionExists("retention_sweep")).toBe(false);
    expect(await appTableCount()).toBe(22);
    await runMigrations(url());
    expect(await functionExists("retention_sweep")).toBe(true);
    expect(await rlsEnabled("app_event")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 4 steps (acquisition) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 4)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
    ]);
    expect(await columnExists("report_request", "acquisition_channel")).toBe(
      false,
    );
    await runMigrations(url());
    expect(await columnExists("report_request", "acquisition_channel")).toBe(
      true,
    );
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 5 steps (listings and settings) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 5)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
    ]);
    expect(await functionExists("set_account_locale")).toBe(false);
    expect(await appTableCount()).toBe(21);
    await runMigrations(url());
    expect(await functionExists("set_account_locale")).toBe(true);
    expect(await rlsEnabled("business_listing")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 6 steps (paid delivery) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 6)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
    ]);
    expect(await functionExists("undelivered_paid_reports")).toBe(false);
    expect(await appTableCount()).toBe(21);
    await runMigrations(url());
    expect(await functionExists("undelivered_paid_reports")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 7 steps (deep scan) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 7)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
    ]);
    expect(await functionExists("start_deep_scan")).toBe(false);
    expect(await appTableCount()).toBe(20);
    await runMigrations(url());
    expect(await functionExists("start_deep_scan")).toBe(true);
    expect(await rlsEnabled("scan_answer")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 8 steps (report files) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 8)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
    ]);
    expect(await functionExists("claim_report_files")).toBe(false);
    expect(await appTableCount()).toBe(19);
    await runMigrations(url());
    expect(await functionExists("claim_report_files")).toBe(true);
    expect(await rlsEnabled("report_file")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 9 steps (free limit) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 9)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
    ]);
    expect(await functionExists("recent_free_report")).toBe(false);
    await runMigrations(url());
    expect(await functionExists("recent_free_report")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 10 steps (accounts) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 10)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
      "0006_accounts",
    ]);
    expect(await functionExists("ensure_account")).toBe(false);
    await runMigrations(url());
    expect(await functionExists("ensure_account")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 11 steps (purchases) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 11)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
      "0006_accounts",
      "0005_purchases",
    ]);
    expect(await functionExists("record_stripe_event")).toBe(false);
    expect(await appTableCount()).toBe(17);
    await runMigrations(url());

    expect(await appliedCount()).toBe(16);
  });

  it("roll back 12 steps (scan jobs) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 12)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
      "0006_accounts",
      "0005_purchases",
      "0004_scan_jobs",
    ]);
    expect(await functionExists("claim_scan_runs")).toBe(false);
    await runMigrations(url());

    expect(await appliedCount()).toBe(16);
  });

  it("roll back 13 steps (lead locale) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 13)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
      "0006_accounts",
      "0005_purchases",
      "0004_scan_jobs",
      "0003_locale",
    ]);
    expect(await leadHasLocale()).toBe(false);
    await runMigrations(url());
    expect(await leadHasLocale()).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back 14 steps (intake functions and seed) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 14)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
      "0006_accounts",
      "0005_purchases",
      "0004_scan_jobs",
      "0003_locale",
      "0002_intake",
    ]);
    expect(await functionExists("hit_rate_limit")).toBe(false);
    expect(await interimCategoryCount()).toBe(0);
    await runMigrations(url());

    expect(await appliedCount()).toBe(16);
  });

  it("roll back 15 steps (security layer) and re-apply", async () => {
    expect(await rollbackMigrations(url(), 15)).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
      "0006_accounts",
      "0005_purchases",
      "0004_scan_jobs",
      "0003_locale",
      "0002_intake",
      "0001_security",
    ]);
    expect(await rlsEnabled("lead")).toBe(false);
    expect(await appliedCount()).toBe(1);
    await runMigrations(url());
    expect(await rlsEnabled("lead")).toBe(true);
    expect(await appliedCount()).toBe(16);
  });

  it("roll back completely and re-apply", async () => {
    expect(await rollbackMigrations(url(), "all")).toEqual([
      "0015_gbp_categories",
      "0014_funnel_measures",
      "0013_events_retention",
      "0012_acquisition",
      "0011_listings_settings",
      "0010_paid_delivery",
      "0009_deep_scan",
      "0008_report_files",
      "0007_free_limit",
      "0006_accounts",
      "0005_purchases",
      "0004_scan_jobs",
      "0003_locale",
      "0002_intake",
      "0001_security",
      "0000_init",
    ]);
    expect(await appTableCount()).toBe(0);
    expect(await appliedCount()).toBe(0);
    await runMigrations(url());
    expect(await appTableCount()).toBe(23);
    expect(await appliedCount()).toBe(16);
  });
});
