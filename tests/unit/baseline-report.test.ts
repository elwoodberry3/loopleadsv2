import { describe, expect, it, vi } from "vitest";
import {
  BASELINE_CHECK_IDS,
  baselineCheckSchema,
  type StepState,
} from "@/contracts/baseline-report";
import {
  answerNamesBusiness,
  buildBaselineReport,
  normalizeName,
} from "@/domain/baseline/build";
import {
  createGeminiClient,
  createOpenAiClient,
} from "@/integrations/ai-surfaces/clients";
import { createPlacesClient } from "@/integrations/places/client";
import {
  assertPublicUrl,
  hasLocalBusinessMarkup,
  inspectWebsite,
  isDefiniteFailure,
  robotsAllows,
  visibleText,
} from "@/integrations/website/inspect";
import {
  BASELINE_CEILING_USD,
  BASELINE_COST_CAP_USD,
  matchPlace,
  runBaselineScan,
  serviceTerm,
  type BaselineProviders,
} from "@/use-cases/scan/baseline";
import { fixtureProviders } from "@/use-cases/scan/providers";

const at = new Date("2026-12-10T15:00:00Z");
const business = {
  name: "Acme Heating & Air LLC",
  city: "Plano",
  region: "TX",
  categorySlug: "hvac",
  website: "https://www.acmeheat.example/",
};
const found = {
  status: "found" as const,
  place: {
    name: "Acme Heating & Air",
    rating: 4.4,
    reviews: 9,
    phone: "(972) 555-0142",
    website: "https://acmeheat.example/",
    hasHours: true,
  },
};
const okSite = {
  status: "ok" as const,
  text: "Acme serves Plano and Allen. Call 972-555-0142 today.",
  hasLocalBusinessMarkup: false,
  allowsAiCrawlers: true,
  sitemap: null,
};
const question = "Who are the best HVAC companies in Plano, TX?";

describe("baseline report (ADR-0009)", () => {
  it("builds all eleven checks with pass, needs_work and honest unknowns", () => {
    const r = buildBaselineReport({
      business,
      places: found,
      website: okSite,
      ai: [
        {
          surface: "chatgpt_api_web_search",
          question,
          model: "m",
          ok: true,
          text: "Bob's HVAC",
          citations: [],
        },
      ],
      dataMode: "live",
      observedAt: at,
    });
    expect(r.checks.map((c) => c.id)).toEqual([...BASELINE_CHECK_IDS]);
    const by = Object.fromEntries(r.checks.map((c) => [c.id, c]));
    expect(by.google_rating).toMatchObject({ status: "pass", value: 4.4 });
    expect(by.google_review_count).toMatchObject({
      status: "needs_work",
      value: 9,
    });
    expect(by.website_phone_matches_google!.status).toBe("pass");
    expect(by.website_mentions_city!.status).toBe("pass");
    expect(by.website_local_business_markup!.status).toBe("needs_work");
    // Unknown is null with a reason, never 0 or false.
    expect(by.website_sitemap).toMatchObject({
      status: "not_checked",
      value: null,
      evidence: "UNAVAILABLE",
      unavailableReason: "file_unreadable",
    });
  });

  it("never turns a provider failure into a negative result", () => {
    const r = buildBaselineReport({
      business,
      places: { status: "error", reason: "quota_exceeded" },
      website: { status: "unreachable", definite: false },
      ai: [
        {
          surface: "gemini_api_google_search",
          question,
          model: null,
          ok: false,
          reason: "quota_exceeded",
        },
      ],
      dataMode: "live",
      observedAt: at,
    });
    const google = r.checks.filter((c) => c.source === "google_places");
    expect(google.every((c) => c.status === "not_checked")).toBe(true);
    expect(google.every((c) => c.unavailableReason === "quota_exceeded")).toBe(
      true,
    );
    expect(r.ai[0]).toMatchObject({ named: null, evidence: "UNAVAILABLE" });
    // Blocked or timed out is about our access, not the site: not a "needs work".
    expect(r.checks.find((c) => c.id === "website_reachable")).toMatchObject({
      status: "not_checked",
      unavailableReason: "website_blocked",
    });
    // A domain that does not exist is a real finding about the site.
    const gone = buildBaselineReport({
      business,
      places: found,
      website: { status: "unreachable", definite: true },
      ai: [
        {
          surface: "gemini_api_google_search",
          question,
          model: null,
          ok: false,
          reason: "provider_error",
        },
      ],
      dataMode: "live",
      observedAt: at,
    }).checks.find((c) => c.id === "website_reachable");
    expect(gone).toMatchObject({ status: "needs_work", value: false });
  });

  it("rejects a check that hides an unknown as a value", () => {
    expect(
      baselineCheckSchema.safeParse({
        id: "google_rating",
        status: "needs_work",
        value: 0,
        evidence: "UNAVAILABLE",
        unavailableReason: "provider_error",
        source: "google_places",
        observedAt: at.toISOString(),
      }).success,
    ).toBe(false);
  });

  it("matches the business in an AI answer by name or website", () => {
    const b = { name: business.name, website: business.website };
    expect(
      answerNamesBusiness(
        { text: "1. **Acme Heating and Air** — great reviews", citations: [] },
        b,
      ),
    ).toBe(true);
    expect(
      answerNamesBusiness(
        { text: "Try Bob's HVAC.", citations: ["https://acmeheat.example/x"] },
        b,
      ),
    ).toBe(true);
    expect(
      answerNamesBusiness({ text: "Try Bob's HVAC.", citations: [] }, b),
    ).toBe(false);
    // A short one-word name alone is too likely to be a common word.
    expect(
      answerNamesBusiness(
        { text: "Pro tips for any home.", citations: [] },
        { name: "Pro", website: null },
      ),
    ).toBe(false);
    expect(normalizeName("The Acme Co., Inc.")).toBe("acme");
  });
});

describe("Places matching", () => {
  const place = (name: string, website: string | null) => ({
    id: name,
    name,
    address: null,
    rating: 4,
    reviews: 3,
    website,
    phone: null,
    hasHours: false,
  });
  it("prefers the website host, then the name; otherwise not found", () => {
    const r = {
      ok: true as const,
      places: [
        place("Other Air", null),
        place("Acme HVAC Plano", "https://acmeheat.example"),
      ],
    };
    expect(matchPlace(r, business)).toMatchObject({
      status: "found",
      place: { name: "Acme HVAC Plano" },
    });
    expect(
      matchPlace(
        { ok: true, places: [place("Acme Heating and Air", null)] },
        { name: business.name, website: null },
      ).status,
    ).toBe("found");
    expect(
      matchPlace(
        { ok: true, places: [place("Other Air", null)] },
        { name: business.name, website: null },
      ),
    ).toEqual({ status: "not_found" });
    expect(matchPlace({ ok: false, code: "quota" }, business)).toEqual({
      status: "error",
      reason: "quota_exceeded",
    });
  });
});

describe("website inspector safety", () => {
  const publicDns = async () => ["93.184.216.34"];
  it.each([
    ["ftp://acme.example/", "scheme"],
    ["https://user:pw@acme.example/", "credentials"],
    ["https://acme.example:8080/", "port"],
    ["http://127.0.0.1/", "ip_literal"],
    ["http://[::1]/", "ip_literal"],
    ["http://localhost/", "host"],
  ])("refuses %s", async (url, code) => {
    await expect(assertPublicUrl(url, publicDns)).rejects.toThrow(code);
  });

  it.each([
    "10.0.0.5",
    "169.254.169.254",
    "192.168.1.1",
    "172.20.0.1",
    "::ffff:127.0.0.1",
    "fd00::1",
  ])("refuses a host that resolves to %s", async (ip) => {
    await expect(
      assertPublicUrl("https://acme.example/", async () => [ip]),
    ).rejects.toThrow("private_address");
  });

  it("checks every redirect hop", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://internal.example/" },
        }),
    );
    const r = await inspectWebsite("https://acme.example/", {
      fetch: fetchMock as unknown as typeof fetch,
      resolve: async (host) =>
        host === "internal.example" ? ["10.1.2.3"] : ["93.184.216.34"],
    });
    expect(r).toEqual({ status: "unreachable", code: "private_address" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads the home page, robots.txt and sitemap", async () => {
    const pages: Record<string, Response> = {
      "https://acme.example/": new Response(
        `<html><script type="application/ld+json">{"@type":"HVACBusiness"}</script><script>var x=1</script><p>Plano&nbsp;HVAC</p></html>`,
      ),
      "https://acme.example/robots.txt": new Response(
        "User-agent: *\nDisallow: /admin\nSitemap: https://acme.example/s.xml",
      ),
    };
    const r = await inspectWebsite("https://acme.example/", {
      fetch: (async (u: URL) =>
        pages[u.toString()] ??
        new Response("", { status: 404 })) as unknown as typeof fetch,
      resolve: publicDns,
    });
    expect(r).toMatchObject({
      status: "ok",
      hasLocalBusinessMarkup: true,
      allowsAiCrawlers: true,
      sitemap: true,
    });
    expect(r.status === "ok" && r.text).toBe("Plano HVAC");
  });

  it("parses robots.txt groups", () => {
    expect(robotsAllows("User-agent: *\nDisallow: /")).toBe(false);
    expect(
      robotsAllows(
        "User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /",
      ),
    ).toBe(true);
    expect(robotsAllows("User-agent: OAI-SearchBot\nDisallow: /")).toBe(false);
    expect(hasLocalBusinessMarkup("<p>none</p>")).toBe(false);
    expect(visibleText("<style>a{}</style>Hi &amp; bye")).toBe("Hi & bye");
  });
});

describe("provider clients", () => {
  const json = (status: number, body: unknown) =>
    (async () =>
      new Response(JSON.stringify(body), {
        status,
      })) as unknown as typeof fetch;

  it("reads OpenAI output text and citations; 429 is quota", async () => {
    const ok = createOpenAiClient({
      apiKey: "k",
      model: "m",
      fetch: json(200, {
        model: "gpt-5-mini",
        output: [
          { type: "web_search_call" },
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: "Acme",
                annotations: [{ url: "https://a.example" }],
              },
            ],
          },
        ],
      }),
    });
    expect(await ok.ask("q", { city: "Plano", regionName: "Texas" })).toEqual({
      ok: true,
      text: "Acme",
      citations: ["https://a.example"],
      model: "gpt-5-mini",
      // One web search call; the stub reports no token counts.
      usage: { inputTokens: null, outputTokens: null, searchCalls: 1 },
    });
    const denied = createOpenAiClient({
      apiKey: "k",
      model: "m",
      fetch: json(401, {
        error: {
          type: "invalid_request_error",
          code: "invalid_api_key",
          message: "Bad key",
        },
      }),
    });
    expect(
      await denied.ask("q", { city: "Plano", regionName: "Texas" }),
    ).toEqual({
      ok: false,
      code: "http_error",
      status: 401,
      detail: "invalid_api_key | invalid_request_error | Bad key",
    });
    const busy = createOpenAiClient({
      apiKey: "k",
      model: "m",
      fetch: json(429, {}),
    });
    expect(
      await busy.ask("q", { city: "Plano", regionName: "Texas" }),
    ).toMatchObject({
      ok: false,
      code: "quota",
    });
  });

  it("reads Gemini grounded text; an empty answer is an error", async () => {
    const ok = createGeminiClient({
      apiKey: "k",
      model: "g",
      fetch: json(200, {
        candidates: [
          {
            content: { parts: [{ text: "Acme" }] },
            groundingMetadata: {
              groundingChunks: [{ web: { uri: "https://g.example" } }],
            },
          },
        ],
      }),
    });
    expect(await ok.ask("q")).toMatchObject({
      ok: true,
      citations: ["https://g.example"],
    });
    const empty = createGeminiClient({
      apiKey: "k",
      model: "g",
      fetch: json(200, { candidates: [] }),
    });
    expect(await empty.ask("q")).toEqual({ ok: false, code: "empty" });
  });

  it("maps Places results and rejects a malformed response", async () => {
    const ok = createPlacesClient({
      apiKey: "k",
      fetch: json(200, {
        places: [
          {
            id: "p1",
            displayName: { text: "Acme" },
            rating: 4.5,
            userRatingCount: 30,
            regularOpeningHours: { weekdayDescriptions: ["Mon 8-5"] },
          },
        ],
      }),
    });
    expect(await ok.searchText("Acme")).toMatchObject({
      ok: true,
      places: [
        {
          name: "Acme",
          rating: 4.5,
          reviews: 30,
          hasHours: true,
          website: null,
        },
      ],
    });
    const bad = createPlacesClient({
      apiKey: "k",
      fetch: json(200, { places: [{ rating: 9 }] }),
    });
    expect(await bad.searchText("Acme")).toEqual({
      ok: false,
      code: "invalid_response",
    });
  });
});

describe("runBaselineScan", () => {
  const target = {
    businessName: business.name,
    website: business.website,
    city: "Plano",
    region: "TX",
    postalCode: "75024",
    categorySlug: "hvac",
    dataMode: "live" as const,
    serviceArea: [] as string[],
  };

  it("keeps the worst-case free scan cost under the $1 ceiling (D11)", () => {
    const total = Object.values(BASELINE_COST_CAP_USD).reduce(
      (a, b) => a + b,
      0,
    );
    expect(total).toBeLessThan(BASELINE_CEILING_USD);
  });

  it("asks one question per surface and records honest progress", async () => {
    const ask = vi.fn(async () => ({
      ok: true as const,
      text: "Top picks: Acme Heating and Air, Bob's HVAC.",
      citations: [],
      model: "m",
    }));
    const providers: BaselineProviders = {
      searchPlaces: async () => ({ ok: true, places: [] }),
      inspectWebsite: async () => ({
        status: "unreachable",
        code: "http_500",
      }),
      ai: { chatgpt_api_web_search: ask },
    };
    const progress: StepState[][] = [];
    const { report, partial } = await runBaselineScan(
      target,
      providers,
      async (s) => void progress.push(s),
      () => at,
    );
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0]).toEqual([
      "Who are the best HVAC companies in Plano, TX? Please name specific local businesses.",
      { city: "Plano", regionName: "Texas" },
    ]);
    expect(
      report.ai.map((a) => [a.surface, a.named, a.unavailableReason]),
    ).toEqual([
      ["chatgpt_api_web_search", true, undefined],
      ["gemini_api_google_search", null, "not_configured"],
    ]);
    expect(partial).toBe(true);
    expect(progress.at(-1)!.map((s) => [s.step, s.state])).toEqual([
      ["google", "done"],
      ["website", "partial"],
      ["ai", "partial"],
      ["report", "done"],
    ]);
  });

  it("labels fixture runs as example data", async () => {
    const { report } = await runBaselineScan(
      { ...target, dataMode: "fixture" },
      fixtureProviders(target.businessName),
      async () => {},
      () => at,
    );
    expect(report.dataMode).toBe("fixture");
    expect(serviceTerm("plumbing")).toBe("plumbing");
    expect(serviceTerm("hvac")).toBe("HVAC");
  });
});

describe("website failures", () => {
  it("separates a missing site from a blocked check", async () => {
    const dnsFail = Object.assign(new Error("getaddrinfo ENOTFOUND"), {
      code: "ENOTFOUND",
    });
    expect(
      await inspectWebsite("https://nope.example/", {
        resolve: async () => {
          throw dnsFail;
        },
      }),
    ).toEqual({ status: "unreachable", code: "dns_not_found" });
    expect(
      await inspectWebsite("https://acme.example/", {
        resolve: async () => ["93.184.216.34"],
        fetch: (async () =>
          new Response("Forbidden", {
            status: 403,
          })) as unknown as typeof fetch,
      }),
    ).toEqual({ status: "unreachable", code: "http_403" });
    expect(isDefiniteFailure("dns_not_found")).toBe(true);
    expect(isDefiniteFailure("http_403")).toBe(false);
    expect(isDefiniteFailure("timeout")).toBe(false);
  });
});

describe("report times", () => {
  it("has a time zone for every state code", async () => {
    const { US_STATES } = await import("@/contracts/us-states");
    const { STATE_TIME_ZONES, stateTimeZone } =
      await import("@/contracts/us-time-zones");
    for (const s of US_STATES) expect(STATE_TIME_ZONES[s.code]).toBeTruthy();
    const at = new Date("2026-12-11T21:27:00Z");
    const show = (code: string) =>
      new Intl.DateTimeFormat("en-US", {
        timeStyle: "short",
        timeZone: stateTimeZone(code),
      }).format(at);
    expect(show("TX")).toBe("3:27 PM");
    expect(show("MI")).toBe("4:27 PM");
  });
});
