import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { deepReportSchema } from "@/contracts/deep-report";
import { processScanRuns } from "@/use-cases/scan/baseline";
import { processDeepRuns } from "@/use-cases/scan/deep";
import { fixtureDeepProviders } from "@/use-cases/scan/deep-providers";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { loadDeepState } from "@/server/scan/deep-store";
import { adminUrl, TEST_DB } from "./db-urls";
import { submittedSession } from "./support/calculator";
import { captureLogs } from "./support/funnel";

let admin: postgres.Sql;
const deepFixture = (t: { businessName: string }) =>
  fixtureDeepProviders(t.businessName);

beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

/** A finished free report (fixture), optionally with a paid purchase. */
async function report(opts: { paid: boolean }) {
  const s = await submittedSession();
  await processScanRuns((t) => fixtureProviders(t.businessName), {
    ids: [s.scanRunId],
  });
  const [r] = await admin<
    { organization_id: string; report_request_id: string }[]
  >`
    select organization_id, report_request_id from app.scan_run where id = ${s.scanRunId}`;
  if (opts.paid)
    await admin`
      insert into app.purchase (organization_id, report_request_id, status, stripe_price_id,
        amount_cents, currency, paid_at)
      values (${r!.organization_id}, ${r!.report_request_id}, 'paid', 'price_test_deep',
        7999, 'usd', now())`;
  return {
    organizationId: r!.organization_id,
    reportRequestId: r!.report_request_id,
  };
}

async function start(reportRequestId: string, budget = 15): Promise<string> {
  const [row] = await admin<{ id: string }[]>`
    select app.start_deep_scan(${reportRequestId}::uuid, ${budget}) as id`;
  return row!.id;
}

/** Runs claims until the run finishes (the job route would chain these itself). */
async function runToEnd(runId: string, max = 40) {
  for (let i = 0; i < max; i++) {
    await processDeepRuns(deepFixture, { ids: [runId] });
    const [row] = await admin<{ status: string }[]>`
      select status from app.scan_run where id = ${runId}`;
    if (row!.status !== "queued" && row!.status !== "running")
      return row!.status;
  }
  throw new Error("deep run did not finish");
}

describe("deep scan engine (S4)", () => {
  it("refuses to start without a paid purchase", async () => {
    const r = await report({ paid: false });
    await expect(start(r.reportRequestId)).rejects.toThrow(/no paid purchase/);
  });

  it("does not run a paid deep scan until it is started", async () => {
    const r = await report({ paid: true });
    const [run] = await admin<{ id: string }[]>`
      insert into app.scan_run (organization_id, report_request_id, provider, data_mode, kind)
      values (${r.organizationId}, ${r.reportRequestId}, 'deep', 'fixture', 'deep')
      returning id`;
    expect(await processDeepRuns(deepFixture, { ids: [run!.id] })).toEqual({
      claimed: 0,
      more: false,
    });
    // The free worker never claims a deep run either.
    await processScanRuns((t) => fixtureProviders(t.businessName), {
      ids: [run!.id],
    });
    const [row] = await admin<{ status: string }[]>`
      select status from app.scan_run where id = ${run!.id}`;
    expect(row!.status).toBe("queued");
  });

  it("plans, answers in short claims and stores an immutable deep snapshot under the ceiling", async () => {
    const r = await report({ paid: true });
    const runId = await start(r.reportRequestId);
    // Starting twice is harmless and returns the same run.
    expect(await start(r.reportRequestId)).toBe(runId);
    const { output } = await captureLogs(async () => {
      expect(await runToEnd(runId)).toBe("complete");
    });
    expect(output).toContain("deep.planned");
    expect(output).toContain("deep.completed");

    const [run] = await admin<{ cost_usd: string; budget_usd: string }[]>`
      select cost_usd, budget_usd from app.scan_run where id = ${runId}`;
    expect(Number(run!.cost_usd)).toBeLessThan(15);
    const [answered] = await admin<{ n: number }[]>`
      select count(*)::int as n from app.scan_answer
      where scan_run_id = ${runId} and status = 'ok'`;
    const n = answered!.n;
    expect(n).toBeGreaterThanOrEqual(100);

    const [snap] = await admin<{ payload: unknown; schema_version: number }[]>`
      select payload, schema_version from app.report_snapshot where scan_run_id = ${runId}`;
    const deep = deepReportSchema.parse(snap!.payload);
    expect(snap!.schema_version).toBe(1);
    // The deep report takes the free report's data mode.
    expect(deep.dataMode).toBe(deep.baseline.dataMode);
    expect(deep.surfaces).toHaveLength(3);
    expect(deep.overall.answered).toBe(n);
    expect(deep.competitors[0]?.name).toMatch(/^Example Competitor/);
    expect(deep.appendix.length).toBeGreaterThanOrEqual(38);
    expect(deep.actions.length).toBeLessThanOrEqual(8);
    expect(deep.budget.stoppedEarly).toBe(false);
    // The answer text itself is never stored.
    const cols = await admin<{ column_name: string }[]>`
      select column_name from information_schema.columns
      where table_schema = 'app' and table_name = 'scan_answer'`;
    expect(cols.map((c) => c.column_name)).not.toContain("text");

    // The snapshot cannot be changed, and a PDF is queued for it.
    await expect(
      admin`update app.report_snapshot set payload = '{}' where scan_run_id = ${runId}`,
    ).rejects.toThrow();
    const [pdfs] = await admin<{ files: number }[]>`
      select count(*)::int as files from app.report_file f
      join app.report_snapshot s on s.id = f.report_snapshot_id
      where s.scan_run_id = ${runId}`;
    expect(pdfs!.files).toBe(1);

    const state = await loadDeepState(r.organizationId, r.reportRequestId);
    expect(state.state).toBe("ready");
  });

  it("finishes a whole deep scan inside one call, without calling itself", async () => {
    const r = await report({ paid: true });
    const runId = await start(r.reportRequestId);
    const result = await processDeepRuns(deepFixture, {
      ids: [runId],
      untilMs: Date.now() + 10 * 60_000,
    });
    expect(result.more).toBe(false);
    expect(result.claimed).toBeGreaterThan(2);
    const [row] = await admin<{ status: string }[]>`
      select status from app.scan_run where id = ${runId}`;
    expect(row!.status).toBe("complete");
  });

  it("stops at the ceiling and marks the rest not measured", async () => {
    const r = await report({ paid: true });
    const runId = await start(r.reportRequestId, 1);
    const { output } = await captureLogs(async () => {
      expect(await runToEnd(runId)).toBe("partial");
    });
    expect(output).toContain("deep.budget_reached");
    const [run] = await admin<{ cost_usd: string }[]>`
      select cost_usd from app.scan_run where id = ${runId}`;
    expect(Number(run!.cost_usd)).toBeLessThanOrEqual(1);
    const [skips] = await admin<{ skipped: number }[]>`
      select count(*)::int as skipped from app.scan_answer
      where scan_run_id = ${runId} and status = 'skipped' and error_code = 'budget_reached'`;
    const skipped = skips!.skipped;
    expect(skipped).toBeGreaterThan(0);
    const [snap] = await admin<{ payload: unknown }[]>`
      select payload from app.report_snapshot where scan_run_id = ${runId}`;
    const deep = deepReportSchema.parse(snap!.payload);
    expect(deep.budget.stoppedEarly).toBe(true);
    expect(deep.surfaces.reduce((t, s) => t + s.skipped, 0)).toBe(skipped);
  });

  it("keeps deep answers inside their organization", async () => {
    const mine = await report({ paid: true });
    const theirs = await report({ paid: true });
    const runId = await start(mine.reportRequestId, 1);
    await runToEnd(runId);
    const other = await loadDeepState(
      theirs.organizationId,
      mine.reportRequestId,
    );
    expect(other.state).toBe("none");
  });
});
