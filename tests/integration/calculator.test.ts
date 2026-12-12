import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getCalculatorView,
  saveCalculatorStep,
  submitCalculator,
} from "@/use-cases/intake/calculator";
import { sha256Hex } from "@/server/security/crypto";
import { drainOutbox } from "@/use-cases/outbox/drain";
import { adminUrl, TEST_DB } from "./db-urls";
import {
  captureLogs,
  fakeHubSpot,
  submit,
  uniqueEmail,
  uniqueZip,
} from "./support/funnel";

let admin: postgres.Sql;
beforeAll(() => {
  admin = postgres(adminUrl(TEST_DB), { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await admin.end();
});

/** A fresh lead with an intake session; returns the cookie token. */
async function startSession(category?: string) {
  const email = uniqueEmail("Calc");
  const result = await submit({ email, category });
  if (result.kind !== "accepted")
    throw new Error(`lead not accepted: ${result.kind}`);
  return { token: result.sessionToken, email };
}

const BUSINESS = {
  step: "business",
  intent: "next",
  businessName: "Example Heating & Air",
  website: "example-heating.test/",
};
// A fresh ZIP per use keeps each submission a distinct business (monthly free limit).
const location = () => ({
  step: "location",
  intent: "next",
  streetAddress: "",
  city: "Frisco",
  region: "TX",
  postalCode: uniqueZip(),
});
const SERVICE = {
  step: "service",
  intent: "next",
  category: "hvac",
  serviceArea: "Plano, McKinney; plano , 75070",
};

async function completeSteps(token: string) {
  for (const form of [BUSINESS, location(), SERVICE]) {
    const r = await saveCalculatorStep(token, form);
    expect(r.kind).toBe("go");
  }
}

describe("calculator", () => {
  it("starts at the business step with the landing category pre-filled", async () => {
    const { token, email } = await startSession("plumbing");
    const view = await getCalculatorView(token, undefined);
    expect(view).toMatchObject({
      state: "active",
      step: "business",
      email,
      values: { category: "plumbing" },
    });
  });

  it("validates a step on Next and keeps what was typed", async () => {
    const { token } = await startSession();
    const result = await saveCalculatorStep(token, {
      step: "location",
      intent: "next",
      city: "",
      region: "ZZ",
      postalCode: "7503",
    });
    expect(result).toMatchObject({
      kind: "invalid",
      fieldErrors: {
        city: "city_required",
        region: "region_required",
        postalCode: "postal_code_invalid",
      },
      values: { postalCode: "7503" },
    });
  });

  it("Back and Save keep unvalidated input without moving past it", async () => {
    const { token } = await startSession();
    expect(await saveCalculatorStep(token, BUSINESS)).toEqual({
      kind: "go",
      step: "location",
    });
    // Half-typed location, then Back: nothing is lost.
    expect(
      await saveCalculatorStep(token, {
        step: "location",
        intent: "back",
        city: "Fris",
      }),
    ).toEqual({ kind: "go", step: "business" });
    expect(
      await saveCalculatorStep(token, {
        step: "location",
        intent: "save",
        city: "Frisco",
        postalCode: "750",
      }),
    ).toMatchObject({ kind: "saved" });

    const view = await getCalculatorView(token, "location");
    expect(view).toMatchObject({
      state: "active",
      step: "location",
      values: { city: "Frisco", postalCode: "750" },
    });
  });

  it("never shows a step past the first incomplete one (no skipping to review)", async () => {
    const { token } = await startSession();
    await saveCalculatorStep(token, BUSINESS);
    expect(await getCalculatorView(token, "review")).toMatchObject({
      step: "location",
    });
    expect(await getCalculatorView(token, "nonsense")).toMatchObject({
      step: "location",
    });
  });

  it("resumes at the saved step on a later visit", async () => {
    const { token } = await startSession();
    await saveCalculatorStep(token, BUSINESS);
    await saveCalculatorStep(token, location());
    expect(await getCalculatorView(token, undefined)).toMatchObject({
      step: "service",
    });
  });

  it("creates exactly one report request, even when submitted twice at once", async () => {
    const { token } = await startSession("hvac");
    await completeSteps(token);
    const [a, b] = await Promise.all([
      submitCalculator(token),
      submitCalculator(token),
    ]);
    expect([a.kind, b.kind]).toEqual(["submitted", "submitted"]);
    // Only the call that created the request queues the HubSpot update.
    const queued = [a, b].filter(
      (r) => r.kind === "submitted" && r.outboxEventId,
    );
    expect(queued).toHaveLength(1);

    const again = await submitCalculator(token);
    expect(again).toEqual({
      kind: "submitted",
      outboxEventId: null,
      scanRunId: null,
    });
    // Exactly one baseline scan was queued with the request.
    const scans = [a, b].filter((r) => r.kind === "submitted" && r.scanRunId);
    expect(scans).toHaveLength(1);

    const rows = await admin<
      {
        requests: number;
        businesses: number;
        name: string;
        website: string | null;
        street: string | null;
        city: string;
        region: string;
        postal: string;
        area: string[];
        status: string;
        slug: string;
      }[]
    >`
      select
        (select count(*)::int from app.report_request r where r.organization_id = s.organization_id) as requests,
        (select count(*)::int from app.business b2 where b2.organization_id = s.organization_id) as businesses,
        b.name, b.website, l.street_address as street, l.city, l.region,
        l.postal_code as postal, l.service_area as area, s.status, c.slug
      from app.intake_session s
      join app.business b on b.organization_id = s.organization_id
      join app.location l on l.business_id = b.id
      join app.report_target t on t.business_id = b.id
      join app.category c on c.id = t.category_id
      where s.token_hash = ${sha256Hex(token)}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      requests: 1,
      businesses: 1,
      name: "Example Heating & Air",
      website: "https://example-heating.test",
      street: null,
      city: "Frisco",
      region: "TX",
      postal: expect.stringMatching(/^\d{5}$/),
      area: ["Plano", "McKinney", "75070"],
      status: "submitted",
      slug: "hvac",
    });

    // After submitting, the page shows the queued scan, not the form, and asks for a
    // worker because none holds the run yet.
    const view = await getCalculatorView(token, "business");
    expect(view).toMatchObject({
      state: "submitted",
      report: { state: "queued", steps: [], attempts: 0 },
    });
    expect(view.state === "submitted" && view.kickScanRunId).toBeTruthy();
    expect(await saveCalculatorStep(token, BUSINESS)).toEqual({
      kind: "gone",
      state: "submitted",
    });
  });

  it("sends business name, city and state to HubSpot from the database, not the payload", async () => {
    const { token, email } = await startSession("hvac");
    await completeSteps(token);
    const result = await submitCalculator(token);
    if (result.kind !== "submitted" || !result.outboxEventId)
      throw new Error("expected a queued event");

    const [event] = await admin<{ payload: Record<string, unknown> }[]>`
      select payload from app.integration_event where id = ${result.outboxEventId}`;
    expect(Object.keys(event!.payload).sort()).toEqual([
      "businessId",
      "leadId",
      "locationId",
    ]);

    const hubspot = fakeHubSpot({ ok: true, contactId: "1" });
    const summary = await drainOutbox({
      hubspot: hubspot.client,
      ids: [result.outboxEventId],
    });
    expect(summary).toMatchObject({ claimed: 1, done: 1 });
    expect(hubspot.upsertContactByEmail).toHaveBeenCalledWith(
      email,
      expect.objectContaining({
        ll_business_name: "Example Heating & Air",
        ll_city: "Frisco",
        ll_state: "TX",
      }),
    );
  });

  it("sends an incomplete submission back to the first step that needs input", async () => {
    const { token } = await startSession();
    await saveCalculatorStep(token, BUSINESS);
    expect(await submitCalculator(token)).toEqual({
      kind: "go",
      step: "location",
    });
  });

  it("treats unknown, expired and missing sessions as gone", async () => {
    expect(await getCalculatorView(undefined, undefined)).toEqual({
      state: "missing",
    });
    expect(await getCalculatorView("not-a-real-token", undefined)).toEqual({
      state: "missing",
    });
    const { token } = await startSession();
    const later = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    expect(await getCalculatorView(token, undefined, later)).toEqual({
      state: "expired",
    });
    expect(await submitCalculator(token, later)).toEqual({
      kind: "gone",
      state: "expired",
    });
  });

  it("keeps business details out of the logs", async () => {
    const { token } = await startSession("hvac");
    const { output } = await captureLogs(async () => {
      await completeSteps(token);
      await submitCalculator(token);
    });
    expect(output).toContain("calculator.submitted");
    expect(output).not.toContain("Example Heating");
    expect(output).not.toContain("Frisco");
    expect(output).not.toContain("@");
  });
});
