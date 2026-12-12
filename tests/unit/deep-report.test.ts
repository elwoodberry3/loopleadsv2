import { describe, expect, it } from "vitest";
import {
  QUESTION_STYLES,
  deepReportSchema,
  type DeepSurface,
} from "@/contracts/deep-report";
import { buildBaselineReport } from "@/domain/baseline/build";
import {
  buildDeepReport,
  categoryChecks,
  namedCandidates,
  type AnswerRow,
  type Candidate,
  type DeepBuildInput,
} from "@/domain/deep/build";
import {
  answerCost,
  fitsBudget,
  WORST_CASE_PER_ANSWER,
} from "@/domain/deep/cost";
import { buildDeepQuestions, coreServices } from "@/domain/deep/questions";
import { watchdogAction } from "@/use-cases/scan/deep-watchdog";

const NOW = new Date("2026-12-12T18:00:00Z");

describe("deep question library", () => {
  const qs = buildDeepQuestions({
    categorySlug: "hvac",
    service: "HVAC",
    city: "Frisco",
    region: "TX",
    serviceCities: ["Plano", "McKinney", "75034", "Frisco"],
  });

  it("asks about 40 questions across all 7 styles, with unique ids", () => {
    expect(qs.length).toBeGreaterThanOrEqual(38);
    expect(qs.length).toBeLessThanOrEqual(40);
    expect(new Set(qs.map((q) => q.style))).toEqual(new Set(QUESTION_STYLES));
    expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
  });

  it("uses the service cities, never the business's own name", () => {
    expect(qs.some((q) => q.text.includes("Plano, TX"))).toBe(true);
    expect(qs.every((q) => q.text.length <= 300)).toBe(true);
    // Questions are customer questions: they never name the business being measured.
    const generic = buildDeepQuestions({
      categorySlug: "unknown-trade",
      service: "widget repair",
      city: "Austin",
      region: "TX",
      serviceCities: [],
    });
    expect(generic.length).toBeGreaterThanOrEqual(38);
    expect(coreServices("unknown-trade", "widget repair")[0]).toBe(
      "widget repair repair",
    );
  });
});

describe("deep cost estimate", () => {
  it("prices answers from measured usage and falls back to the worst case", () => {
    const chat = answerCost("chatgpt_api_web_search", {
      inputTokens: 9164,
      outputTokens: 552,
      searchCalls: 1,
    });
    expect(chat).toBeCloseTo(0.0194, 3);
    expect(answerCost("gemini_api_google_search", undefined)).toBe(
      WORST_CASE_PER_ANSWER.gemini_api_google_search,
    );
  });

  it("sets aside the next call's worst case before spending it", () => {
    expect(fitsBudget(14.95, 0, "chatgpt_api_web_search", 15)).toBe(false);
    expect(fitsBudget(14.9, 0.05, "gemini_api_google_maps", 15)).toBe(false);
    expect(fitsBudget(10, 0.5, "gemini_api_google_maps", 15)).toBe(true);
  });
});

const candidates: Candidate[] = [
  {
    placeId: "p1",
    name: "Legend Air Conditioning & Heating",
    rating: 5,
    reviews: 1118,
    website: null,
    rank: 1,
  },
  {
    placeId: "p1b",
    name: "Legend Air Conditioning and Heating",
    rating: 4.9,
    reviews: 1445,
    website: null,
    rank: 2,
  },
  {
    placeId: "p2",
    name: "Air Repair Pros",
    rating: 4.9,
    reviews: 5606,
    website: "https://airrepairpros.example",
    rank: 3,
  },
  {
    placeId: "self",
    name: "Acme Heating & Air",
    rating: 4.2,
    reviews: 12,
    website: null,
    rank: 4,
  },
];
const self = { name: "Acme Heating & Air", website: "https://acme.example" };

describe("matching named businesses", () => {
  it("counts each business once and never counts the business itself as a competitor", () => {
    const ids = namedCandidates(
      {
        text: "Try Legend Air Conditioning & Heating, Acme Heating & Air, or see airrepairpros.example.",
        citations: [],
      },
      candidates,
      self,
    );
    expect(ids).toEqual(["p1", "p2"]);
  });
});

function baseline() {
  return buildBaselineReport({
    business: {
      name: self.name,
      city: "Frisco",
      region: "TX",
      categorySlug: "hvac",
      website: self.website,
    },
    places: {
      status: "found",
      place: {
        name: self.name,
        rating: 4.2,
        reviews: 12,
        phone: "(555) 010-0100",
        website: self.website,
        hasHours: true,
      },
    },
    website: {
      status: "ok",
      text: "Acme in Frisco. Call (555) 010-0100.",
      hasLocalBusinessMarkup: false,
      allowsAiCrawlers: true,
      sitemap: true,
    },
    ai: [
      {
        surface: "chatgpt_api_web_search",
        question: "Who is the best HVAC company in Frisco, TX?",
        model: null,
        ok: false,
        reason: "not_configured",
      },
    ],
    dataMode: "live",
    observedAt: NOW,
  });
}

function answers(namedEvery: number): AnswerRow[] {
  const surfaces: DeepSurface[] = [
    "chatgpt_api_web_search",
    "gemini_api_google_search",
    "gemini_api_google_maps",
  ];
  const rows: AnswerRow[] = [];
  let i = 0;
  for (const style of QUESTION_STYLES)
    for (const surface of surfaces)
      for (let run = 1; run <= 2; run++) {
        i += 1;
        rows.push({
          questionId: `${style}-1`,
          style,
          question: `Who is the best HVAC company (${style})?`,
          surface,
          run,
          status: "ok",
          namedSelf: i % namedEvery === 0,
          named: ["p2"],
          citations: ["https://www.example.com/list?utm=1"],
          model: "m",
          errorCode: null,
        });
      }
  rows.push({
    ...rows[0]!,
    run: 3,
    status: "failed",
    namedSelf: null,
    named: [],
    errorCode: "quota",
  });
  rows.push({
    ...rows[0]!,
    run: 4,
    status: "skipped",
    namedSelf: null,
    named: [],
    errorCode: "budget_reached",
  });
  return rows;
}

function input(over: Partial<DeepBuildInput> = {}): DeepBuildInput {
  return {
    business: {
      name: self.name,
      city: "Frisco",
      region: "TX",
      categorySlug: "hvac",
    },
    dataMode: "live",
    observedAt: NOW,
    budget: { ceilingUsd: 15, spentUsd: 9.876, stoppedEarly: false },
    baseline: baseline(),
    candidates,
    standing: {
      status: "ok",
      query: "HVAC in Frisco, TX",
      self: { found: true, rating: 4.2, reviews: 12, rank: 4 },
    },
    site: {
      status: "ok",
      text: "Acme does AC repair and furnace repair in Frisco. 24/7 emergency service.",
    },
    expectedServices: coreServices("hvac", "HVAC"),
    serviceCities: ["Plano"],
    emergencyCategory: true,
    answers: answers(20),
    ...over,
  };
}

describe("deep report assembly", () => {
  it("builds a valid report: X of N per assistant and style, failures left out of N", () => {
    const r = buildDeepReport(input());
    expect(deepReportSchema.parse(r)).toEqual(r);
    const chat = r.surfaces.find(
      (s) => s.surface === "chatgpt_api_web_search",
    )!;
    expect(chat).toMatchObject({
      answered: 14,
      failed: 1,
      skipped: 1,
      planned: 16,
    });
    expect(r.overall.answered).toBe(42);
    expect(r.budget.spentUsd).toBe(9.88);
    expect(r.competitors[0]).toMatchObject({
      placeId: "p2",
      named: 42,
      answered: 42,
    });
    expect(
      r.appendix[0]!.answers.find((a) => a.status === "failed"),
    ).toMatchObject({
      namedSelf: null,
      unavailableReason: "quota_exceeded",
    });
    expect(
      r.appendix[0]!.answers.find((a) => a.status === "skipped")
        ?.unavailableReason,
    ).toBe("budget_reached");
  });

  it("checks the category on the home page, or marks it not checked with the reason", () => {
    const checks = categoryChecks(input());
    expect(checks.find((c) => c.id === "core_services_named")).toMatchObject({
      status: "pass",
      found: ["AC repair", "furnace repair"],
    });
    expect(checks.find((c) => c.id === "service_cities_named")).toMatchObject({
      status: "needs_work",
      found: ["Frisco"],
    });
    expect(checks.find((c) => c.id === "emergency_service_named")?.status).toBe(
      "pass",
    );
    const none = categoryChecks(
      input({ site: { status: "unavailable", reason: "no_website" } }),
    );
    expect(
      none.every(
        (c) =>
          c.status === "not_checked" && c.unavailableReason === "no_website",
      ),
    ).toBe(true);
  });

  it("writes at most 8 rule-based steps, each tied to a finding", () => {
    const r = buildDeepReport(
      input({ site: { status: "ok", text: "Nothing useful here." } }),
    );
    const ids = r.actions.map((a) => a.id);
    expect(ids.length).toBeLessThanOrEqual(8);
    expect(ids[0]).toBe("build_ai_visibility");
    expect(ids).toContain("get_more_reviews");
    expect(ids).toContain("add_emergency_page");
    expect(r.actions.find((a) => a.id === "add_service_pages")?.detail).toEqual(
      ["AC repair", "furnace repair", "AC installation"],
    );
    expect(r.actions.every((a) => a.basis.length > 0)).toBe(true);
  });
});

describe("hourly paid-delivery check (S5)", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const base = {
    purchaseId: "p",
    organizationId: "o",
    reportRequestId: "r",
    scanRunId: "s",
    hasSnapshot: false,
  };
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  it("refunds at 24 hours, restarts what nothing holds, waits for a live worker", () => {
    expect(
      watchdogAction(
        {
          ...base,
          paidAt: hoursAgo(24),
          runStatus: "running",
          lockedUntil: now,
        },
        now,
      ),
    ).toBe("refund");
    expect(
      watchdogAction(
        {
          ...base,
          paidAt: hoursAgo(2),
          runStatus: "failed",
          lockedUntil: null,
        },
        now,
      ),
    ).toBe("restart");
    expect(
      watchdogAction(
        {
          ...base,
          paidAt: hoursAgo(2),
          runStatus: "running",
          lockedUntil: hoursAgo(1),
        },
        now,
      ),
    ).toBe("restart");
    expect(
      watchdogAction(
        {
          ...base,
          paidAt: hoursAgo(2),
          runStatus: "running",
          lockedUntil: new Date(now.getTime() + 60_000),
        },
        now,
      ),
    ).toBe("wait");
    expect(
      watchdogAction(
        {
          ...base,
          paidAt: hoursAgo(2),
          runStatus: "complete",
          lockedUntil: null,
          hasSnapshot: true,
        },
        now,
      ),
    ).toBe("pdf");
    expect(
      watchdogAction(
        {
          ...base,
          paidAt: hoursAgo(1),
          runStatus: null,
          scanRunId: null,
          lockedUntil: null,
        },
        now,
      ),
    ).toBe("restart");
  });
});
