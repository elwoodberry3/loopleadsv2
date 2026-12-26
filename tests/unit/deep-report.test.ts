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
import { isGenericName } from "@/domain/report/generic-name";
import { tradeNoun } from "@/domain/report/trade";
import { reportTimeFormat } from "@/contracts/us-time-zones";
import { geminiWebSource } from "@/integrations/ai-surfaces/clients";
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

describe("trade words in questions (deep-2026-12-v2)", () => {
  it("asks about electricians, not electrical companies", () => {
    const qs = buildDeepQuestions({
      categorySlug: "electrical",
      service: "electrical",
      city: "Columbus",
      region: "OH",
      serviceCities: [],
    });
    const text = qs.map((q) => q.text).join(" ");
    expect(text).not.toMatch(/electrical compan/i);
    expect(text).toContain("Who is the best electrician in Columbus, OH?");
    expect(text).toContain("Which electricians serve Columbus, OH?");
  });

  it("falls back to '<service> companies' without a trade word", () => {
    expect(tradeNoun("septic", "septic services")).toEqual({
      one: "septic services company",
      many: "septic services companies",
    });
    expect(tradeNoun("plumbing", "plumbing").many).toBe("plumbers");
  });
});

describe("generic business names", () => {
  it("treats service-plus-place names as generic, real brands as names", () => {
    expect(
      isGenericName("water heater repair brooklyn nyc", ["Brooklyn", "NY"]),
    ).toBe(true);
    expect(isGenericName("columbus electric solutions", ["Columbus"])).toBe(
      true,
    );
    expect(isGenericName("electrical repair")).toBe(true);
    expect(isGenericName("quality electric", ["Columbus"])).toBe(false);
    expect(isGenericName("safe electric and plumbing")).toBe(false);
    expect(isGenericName("bradley electric", ["Columbus"])).toBe(false);
  });

  it("counts a generic name only when the answer carries its website", () => {
    const generic: Candidate = {
      placeId: "g1",
      name: "Frisco AC Repair",
      rating: 4.5,
      reviews: 10,
      website: "https://friscoacrepair.example",
      rank: 3,
    };
    const places = ["Frisco", "TX"];
    expect(
      namedCandidates(
        { text: "Search for Frisco AC repair near you.", citations: [] },
        [generic],
        self,
        places,
      ),
    ).toEqual([]);
    expect(
      namedCandidates(
        {
          text: "Frisco AC Repair is well reviewed.",
          citations: ["https://friscoacrepair.example/about"],
        },
        [generic],
        self,
        places,
      ),
    ).toEqual(["g1"]);
  });
});

describe("same-name Google listings", () => {
  const twins: Candidate[] = [
    {
      placeId: "b1",
      name: "Buckeye Electric",
      rating: 4.6,
      reviews: 338,
      website: "https://buckeye-ua.example",
      rank: 3,
      area: "1 Main St, Upper Arlington",
    },
    {
      placeId: "b2",
      name: "Buckeye Electric",
      rating: 4.3,
      reviews: 41,
      website: "https://buckeye-hilliard.example",
      rank: 4,
      area: "9 Elm St, Hilliard",
    },
  ];

  it("credits the listing whose website the answer cites, else the higher-ranked one", () => {
    expect(
      namedCandidates(
        {
          text: "Buckeye Electric is a good pick.",
          citations: ["https://buckeye-hilliard.example/"],
        },
        twins,
        self,
      ),
    ).toEqual(["b2"]);
    expect(
      namedCandidates(
        { text: "Buckeye Electric is a good pick.", citations: [] },
        twins,
        self,
      ),
    ).toEqual(["b1"]);
  });
});

describe("Gemini sources and report times", () => {
  it("shows the real site instead of Google's redirect", () => {
    expect(
      geminiWebSource({
        uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc",
        title: "angi.com",
      }),
    ).toBe("https://angi.com");
    expect(
      geminiWebSource({
        uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc",
        title: "Best electricians in Columbus",
      }),
    ).toBe(
      "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc",
    );
    expect(geminiWebSource({ uri: "https://bbb.org/x", title: "x.com" })).toBe(
      "https://bbb.org/x",
    );
  });

  it("names the business's time zone", () => {
    const text = new Intl.DateTimeFormat(
      "en-US",
      reportTimeFormat("OH"),
    ).format(new Date("2026-12-13T00:18:00Z"));
    expect(text).toBe("December 12, 2026 at 7:18 PM EST");
  });
});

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

  it("shows what the customer told us about listings and asks them to claim missing ones", () => {
    const r = buildDeepReport(
      input({
        listings: [
          { site: "bing", status: "not_listed", url: null },
          { site: "facebook", status: "listed", url: "https://facebook.com/x" },
          { site: "angi", status: "not_listed", url: null },
        ],
      }),
    );
    expect(r.listings.others).toEqual([
      { site: "bing", status: "not_listed", url: null },
      { site: "apple", status: "not_provided", url: null },
      { site: "facebook", status: "listed", url: "https://facebook.com/x" },
      { site: "bbb", status: "not_provided", url: null },
      { site: "angi", status: "not_listed", url: null },
    ]);
    expect(r.actions.find((a) => a.id === "claim_listings")).toEqual({
      id: "claim_listings",
      basis: "listings",
      detail: ["bing", "angi"],
    });
    expect(
      buildDeepReport(input()).actions.some((a) => a.id === "claim_listings"),
    ).toBe(false);
  });

  it("still reads reports saved with older question sets (snapshots never change)", () => {
    const r = buildDeepReport(input());
    expect(r.questionVersion).toBe("deep-2026-12-v3");
    for (const questionVersion of ["deep-2026-12-v1", "deep-2026-12-v2"]) {
      const old = {
        ...r,
        questionVersion,
        competitors: r.competitors.map((c) => ({ ...c, area: undefined })),
      };
      expect(deepReportSchema.safeParse(old).success).toBe(true);
    }
  });

  it("marks trade-only checks not applicable outside the tuned trades (LL-CR-2026-1226-001)", () => {
    const checks = categoryChecks(
      input({ tradeChecks: false, expectedServices: ["funeral home"] }),
    );
    for (const id of ["emergency_service_named", "license_shown"])
      expect(checks.find((c) => c.id === id)).toMatchObject({
        status: "not_checked",
        unavailableReason: "not_applicable",
      });
    expect(checks).toHaveLength(4);
    const offline = categoryChecks(
      input({
        tradeChecks: false,
        site: { status: "unavailable", reason: "no_website" },
      }),
    );
    expect(
      offline.find((c) => c.id === "license_shown")?.unavailableReason,
    ).toBe("not_applicable");
    expect(
      offline.find((c) => c.id === "core_services_named")?.unavailableReason,
    ).toBe("no_website");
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
      ["AC repair", "furnace repair", "AC installation", "duct cleaning"],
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
