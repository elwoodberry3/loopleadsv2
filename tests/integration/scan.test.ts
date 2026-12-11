import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { baselineReportSchema } from "@/contracts/baseline-report";
import { claimScanRuns } from "@/server/scan/store";
import {
  getCalculatorView,
  saveCalculatorStep,
  submitCalculator,
} from "@/use-cases/intake/calculator";
import {
  processScanRuns,
  SCAN_QUEUE,
  type BaselineProviders,
} from "@/use-cases/scan/baseline";
import { fixtureProviders } from "@/use-cases/scan/providers";
import { adminUrl, TEST_DB } from "./db-urls";
import { captureLogs, submit, uniqueEmail } from "./support/funnel";

let admin: postgres.Sql;
beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

/** A submitted calculator session; returns its cookie token and queued scan id. */
async function submittedSession() {
  const lead = await submit({ email: uniqueEmail("Scan"), category: "hvac" });
  if (lead.kind !== "accepted") throw new Error(lead.kind);
  const token = lead.sessionToken;
  for (const form of [
    {
      step: "business",
      intent: "next",
      businessName: "Scan Test Heating & Air",
      website: "",
    },
    {
      step: "location",
      intent: "next",
      streetAddress: "",
      city: "Frisco",
      region: "TX",
      postalCode: "75034",
    },
    { step: "service", intent: "next", category: "hvac", serviceArea: "" },
  ])
    expect((await saveCalculatorStep(token, form)).kind).toBe("go");
  const r = await submitCalculator(token);
  if (r.kind !== "submitted" || !r.scanRunId) throw new Error("not submitted");
  return { token, scanRunId: r.scanRunId };
}

const fixture = (t: { businessName: string }) =>
  fixtureProviders(t.businessName);

describe("baseline scan worker", () => {
  it("runs a queued scan once and stores an immutable snapshot", async () => {
    const { token, scanRunId } = await submittedSession();
    const first = await processScanRuns(fixture, { ids: [scanRunId] });
    expect(first).toEqual({ claimed: 1, completed: 1, retry: 0, failed: 0 });
    // Finished runs are never claimed again.
    expect(await processScanRuns(fixture, { ids: [scanRunId] })).toMatchObject({
      claimed: 0,
    });

    const view = await getCalculatorView(token, undefined);
    expect(view.state).toBe("submitted");
    if (view.state !== "submitted" || view.report.state !== "ready")
      throw new Error("report not ready");
    expect(view.kickScanRunId).toBeNull();
    const report = baselineReportSchema.parse(view.report.report);
    expect(report.business).toEqual({
      name: "Scan Test Heating & Air",
      city: "Frisco",
      region: "TX",
      categorySlug: "hvac",
    });
    expect(report.checks).toHaveLength(11);

    const [row] = await admin<
      { status: string; request: string; snapshots: number }[]
    >`
      select s.status, r.status as request,
        (select count(*)::int from app.report_snapshot x where x.scan_run_id = s.id) as snapshots
      from app.scan_run s join app.report_request r on r.id = s.report_request_id
      where s.id = ${scanRunId}`;
    // The fixture Gemini answer is "unavailable", so the run is partial, not complete.
    expect(row).toEqual({ status: "partial", request: "ready", snapshots: 1 });
    await expect(
      admin`update app.report_snapshot set payload = '{}' where scan_run_id = ${scanRunId}`,
    ).rejects.toThrow();
  });

  it("leases a run to one worker at a time", async () => {
    const { scanRunId } = await submittedSession();
    const a = await claimScanRuns(1, 60, 3, [scanRunId]);
    const b = await claimScanRuns(1, 60, 3, [scanRunId]);
    expect(a.map((j) => j.id)).toEqual([scanRunId]);
    expect(b).toEqual([]);
    // An expired lease can be claimed again (the worker died).
    await admin`update app.scan_run set locked_until = now() - interval '1 second' where id = ${scanRunId}`;
    const c = await claimScanRuns(1, 60, 3, [scanRunId]);
    expect(c).toMatchObject([{ id: scanRunId, attempts: 2 }]);
  });

  it("retries a failing scan, then fails it for good and says so", async () => {
    const { token, scanRunId } = await submittedSession();
    const broken = (): BaselineProviders => {
      throw new Error("provider_setup_failed");
    };
    const { output } = await captureLogs(async () => {
      for (let i = 1; i < SCAN_QUEUE.maxAttempts; i++) {
        expect(await processScanRuns(broken, { ids: [scanRunId] })).toEqual({
          claimed: 1,
          completed: 0,
          retry: 1,
          failed: 0,
        });
        // Back in the queue with no lease: the status page restarts it.
        expect(await getCalculatorView(token, undefined)).toMatchObject({
          state: "submitted",
          report: { state: "queued" },
          kickScanRunId: scanRunId,
        });
      }
      expect(await processScanRuns(broken, { ids: [scanRunId] })).toMatchObject(
        {
          failed: 1,
        },
      );
    });
    const view = await getCalculatorView(token, undefined);
    expect(view).toMatchObject({
      state: "submitted",
      report: { state: "failed" },
      kickScanRunId: null,
    });
    const [row] = await admin<
      { status: string; request: string; error: string }[]
    >`
      select s.status, r.status as request, s.error_code as error
      from app.scan_run s join app.report_request r on r.id = s.report_request_id
      where s.id = ${scanRunId}`;
    expect(row).toEqual({
      status: "failed",
      request: "failed",
      error: "provider_setup_failed",
    });
    // Logs carry ids, never the business name.
    expect(output).toContain("scan.failed");
    expect(output).not.toContain("Scan Test Heating");
  });
});
