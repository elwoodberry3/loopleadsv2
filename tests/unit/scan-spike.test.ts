import { afterEach, describe, expect, it, vi } from "vitest";
import {
  matchPlaces,
  meanJaccard,
  normalizeName,
  summarize,
  type Row,
} from "../../scripts/scan-spike/analyze.ts";
import { MARKETS } from "../../scripts/scan-spike/config.ts";
import {
  askGemini,
  askOpenAI,
  type Answer,
  type Place,
} from "../../scripts/scan-spike/providers.ts";

const place = (id: string, name: string): Place => ({
  id,
  name,
  rating: 4.5,
  reviews: 100,
  website: null,
});
const answer = (text: string, placeIds: string[] = []): Answer => ({
  ok: true,
  text,
  placeIds,
  citations: [],
  usage: { inputTokens: 100, outputTokens: 50, searchCalls: 2 },
  model: "m",
  error: null,
  ms: 1000,
});

const PLACES = [
  place("a", "Example Heating & Air, LLC"),
  place("b", "Northside Plumbing Co."),
  place("c", "ABC"), // too short to match by name
];

describe("scan spike analysis", () => {
  it("normalizes names: case, punctuation, accents, suffixes", () => {
    expect(normalizeName("Example Heating & Air, LLC")).toBe(
      "example heating air",
    );
    expect(normalizeName("Plomería Ñandú Inc.")).toBe("plomeria nandu");
  });

  it("matches whole names and the provider's own place ids", () => {
    const a = answer(
      "Try **Example Heating and Air** or Northside Plumbing. ABC is also around.",
    );
    expect(matchPlaces(a, PLACES)).toEqual(["a", "b"]);
    expect(matchPlaces(answer("No names here.", ["c", "zzz"]), PLACES)).toEqual(
      ["c"],
    );
    // Part of a longer word is not a match.
    expect(matchPlaces(answer("Northside Plumbingsupply"), PLACES)).toEqual([]);
  });

  it("scores run-to-run similarity", () => {
    expect(meanJaccard([["a"]])).toBeNull();
    expect(
      meanJaccard([
        ["a", "b"],
        ["a", "b"],
      ]),
    ).toBe(1);
    expect(meanJaccard([["a"], ["b"]])).toBe(0);
    expect(meanJaccard([[], []])).toBe(1);
  });

  it("summarizes without counting failures as 'not named'", () => {
    const failed: Answer = { ...answer(""), ok: false, error: "http_500: x" };
    const rows: Row[] = [
      {
        surface: "openai",
        category: "hvac",
        market: "frisco",
        question: 1,
        run: 1,
        answer: answer("Example Heating & Air"),
        matched: ["a"],
      },
      {
        surface: "openai",
        category: "hvac",
        market: "frisco",
        question: 1,
        run: 2,
        answer: failed,
        matched: [],
      },
    ];
    const md = summarize(rows, new Map([["hvac|frisco", PLACES]]), {
      startedAt: "2026-12-05T00:00:00Z",
      runs: 2,
      models: { openai: "m" },
    });
    expect(md).toContain("| openai | 2 | 1 | 100% |");
    expect(md).toContain("| Example Heating & Air, LLC | 4.5 (100) | 1 of 1 |");
    expect(md).toContain("http_500: x");
  });
});

describe("scan spike providers (mocked HTTP)", () => {
  afterEach(() => vi.unstubAllGlobals());
  const market = MARKETS[0]!;

  it("reads OpenAI Responses output, citations, tool calls and usage", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        model: "m-1",
        usage: { input_tokens: 900, output_tokens: 120 },
        output: [
          { type: "web_search_call", status: "completed" },
          { type: "web_search_call", status: "completed" },
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: "Call Example Heating & Air.",
                annotations: [
                  { type: "url_citation", url: "https://example.test/" },
                ],
              },
            ],
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const r = await askOpenAI("k", "m", "q", market);
    expect(r).toMatchObject({
      ok: true,
      text: "Call Example Heating & Air.",
      citations: ["https://example.test/"],
      usage: { inputTokens: 900, outputTokens: 120, searchCalls: 2 },
      model: "m-1",
    });
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(body.tools[0].user_location).toMatchObject({ city: "Frisco" });
  });

  it("reports an HTTP failure as an error, not an empty answer", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: { message: "nope" } }, { status: 429 }),
      ),
    );
    const r = await askOpenAI("k", "m", "q", market);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/^http_429/);
  });

  it("reads Gemini grounding: queries, web and Maps chunks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          modelVersion: "g-1",
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 20 },
          candidates: [
            {
              content: {
                parts: [{ text: "Northside " }, { text: "Plumbing" }],
              },
              groundingMetadata: {
                webSearchQueries: ["plumber frisco", "best plumber frisco tx"],
                groundingChunks: [
                  { web: { uri: "https://w.test" } },
                  { maps: { uri: "https://maps.test", placeId: "places/b" } },
                ],
              },
            },
          ],
        }),
      ),
    );
    const search = await askGemini("k", "g", "q", market, "search");
    expect(search).toMatchObject({
      ok: true,
      text: "Northside Plumbing",
      placeIds: ["b"],
      usage: { searchCalls: 2, inputTokens: 10, outputTokens: 20 },
    });
    const maps = await askGemini("k", "g", "q", market, "maps");
    expect(maps.usage.searchCalls).toBe(1);
  });
});
