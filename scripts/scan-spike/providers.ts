// Thin HTTP clients for the spike. Each call returns what was observed or an error;
// a failed call is never treated as "not mentioned".
import type { Market } from "./config.ts";

export type Answer = {
  ok: boolean;
  text: string;
  /** Places ids the provider attached itself (Gemini Maps grounding). */
  placeIds: string[];
  citations: string[];
  usage: {
    inputTokens: number | null;
    outputTokens: number | null;
    /** OpenAI web_search tool calls, or Gemini grounding queries. */
    searchCalls: number;
  };
  model: string | null;
  error: string | null;
  ms: number;
};

const TIMEOUT_MS = 90_000;

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<{ status: number; json: unknown }> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  let json: unknown = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  return { status: res.status, json };
}

const failed = (error: string, ms: number): Answer => ({
  ok: false,
  text: "",
  placeIds: [],
  citations: [],
  usage: { inputTokens: null, outputTokens: null, searchCalls: 0 },
  model: null,
  error,
  ms,
});

type Json = Record<string, unknown>;
const obj = (v: unknown): Json =>
  v && typeof v === "object" ? (v as Json) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number | null => (typeof v === "number" ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const errorText = (status: number, json: unknown) =>
  `http_${status}: ${JSON.stringify(obj(json).error ?? json).slice(0, 800)}`;

/** OpenAI Responses API with the web_search tool and an approximate user location. */
export async function askOpenAI(
  key: string,
  model: string,
  question: string,
  market: Market,
): Promise<Answer> {
  const started = Date.now();
  try {
    const { status, json } = await postJson(
      "https://api.openai.com/v1/responses",
      { authorization: `Bearer ${key}` },
      {
        model,
        input: question,
        max_tool_calls: 3,
        tools: [
          {
            type: "web_search",
            user_location: {
              type: "approximate",
              country: market.country,
              region: market.regionName,
              city: market.city,
            },
          },
        ],
      },
    );
    const ms = Date.now() - started;
    if (status !== 200) return failed(errorText(status, json), ms);
    const body = obj(json);
    let text = "";
    const citations: string[] = [];
    let searchCalls = 0;
    for (const item of arr(body.output)) {
      const it = obj(item);
      if (it.type === "web_search_call") searchCalls += 1;
      if (it.type === "message")
        for (const part of arr(it.content)) {
          const p = obj(part);
          if (p.type === "output_text") {
            text += str(p.text) ?? "";
            for (const a of arr(p.annotations)) {
              const url = str(obj(a).url);
              if (url) citations.push(url);
            }
          }
        }
    }
    const usage = obj(body.usage);
    return {
      ok: text.length > 0,
      text,
      placeIds: [],
      citations,
      usage: {
        inputTokens: num(usage.input_tokens),
        outputTokens: num(usage.output_tokens),
        searchCalls,
      },
      model: str(body.model),
      error: text ? null : "empty_answer",
      ms,
    };
  } catch (e) {
    return failed(`exception: ${(e as Error).message}`, Date.now() - started);
  }
}

/** Gemini generateContent with Google Search grounding, or Google Maps grounding. */
export async function askGemini(
  key: string,
  model: string,
  question: string,
  market: Market,
  mode: "search" | "maps",
): Promise<Answer> {
  const started = Date.now();
  const body: Json = {
    contents: [{ role: "user", parts: [{ text: question }] }],
    tools: mode === "search" ? [{ google_search: {} }] : [{ googleMaps: {} }],
  };
  if (mode === "maps")
    body.toolConfig = {
      retrievalConfig: {
        latLng: { latitude: market.lat, longitude: market.lng },
      },
    };
  try {
    const { status, json } = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { "x-goog-api-key": key },
      body,
    );
    const ms = Date.now() - started;
    if (status !== 200) return failed(errorText(status, json), ms);
    const res = obj(json);
    const candidate = obj(arr(res.candidates)[0]);
    const text = arr(obj(candidate.content).parts)
      .map((p) => str(obj(p).text) ?? "")
      .join("");
    const grounding = obj(candidate.groundingMetadata);
    const placeIds: string[] = [];
    const citations: string[] = [];
    for (const chunk of arr(grounding.groundingChunks)) {
      const c = obj(chunk);
      const web = str(obj(c.web).uri);
      const maps = obj(c.maps);
      if (web) citations.push(web);
      const placeId = str(maps.placeId);
      if (placeId) placeIds.push(placeId.replace(/^places\//, ""));
      const mapsUri = str(maps.uri);
      if (mapsUri) citations.push(mapsUri);
    }
    const usage = obj(res.usageMetadata);
    // Search grounding bills per query; Maps grounding: count one per grounded prompt.
    const queries = arr(grounding.webSearchQueries).length;
    const searchCalls =
      mode === "search" ? queries : Object.keys(grounding).length > 0 ? 1 : 0;
    return {
      ok: text.length > 0,
      text,
      placeIds,
      citations,
      usage: {
        inputTokens: num(usage.promptTokenCount),
        // Thinking tokens are billed as output on Gemini 3.x.
        outputTokens:
          num(usage.candidatesTokenCount) === null
            ? null
            : (num(usage.candidatesTokenCount) ?? 0) +
              (num(usage.thoughtsTokenCount) ?? 0),
        searchCalls,
      },
      model: str(res.modelVersion) ?? model,
      error: text
        ? null
        : `empty_answer:${str(candidate.finishReason) ?? "unknown"}`,
      ms,
    };
  } catch (e) {
    return failed(`exception: ${(e as Error).message}`, Date.now() - started);
  }
}

export type Place = {
  id: string;
  name: string;
  rating: number | null;
  reviews: number | null;
  website: string | null;
};

/** Places API (New) Text Search: the local businesses we match answers against. */
export async function searchPlaces(
  key: string,
  query: string,
): Promise<{ places: Place[]; error: string | null }> {
  try {
    const res = await fetch(
      "https://places.googleapis.com/v1/places:searchText",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": key,
          "x-goog-fieldmask":
            "places.id,places.displayName,places.rating,places.userRatingCount,places.websiteUri",
        },
        body: JSON.stringify({ textQuery: query, pageSize: 20 }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    const json = obj(await res.json().catch(() => ({})));
    if (res.status !== 200)
      return { places: [], error: errorText(res.status, json) };
    const places = arr(json.places).map((p) => {
      const o = obj(p);
      return {
        id: str(o.id) ?? "",
        name: str(obj(o.displayName).text) ?? "",
        rating: num(o.rating),
        reviews: num(o.userRatingCount),
        website: str(o.websiteUri),
      };
    });
    return { places: places.filter((p) => p.id && p.name), error: null };
  } catch (e) {
    return { places: [], error: `exception: ${(e as Error).message}` };
  }
}
