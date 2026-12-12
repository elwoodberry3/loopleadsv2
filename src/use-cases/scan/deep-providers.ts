import "server-only";
import {
  createGeminiClient,
  createOpenAiClient,
} from "@/integrations/ai-surfaces/clients";
import { createPlacesClient } from "@/integrations/places/client";
import { inspectWebsite } from "@/integrations/website/inspect";
import { isFixtureScan, scanProviderConfig } from "@/server/config";
import type { ScanTarget } from "@/server/scan/store";
import type { DeepProviders } from "./deep";

/** Real provider calls for the deep scan. A missing key leaves that surface out (not configured). */
export function liveDeepProviders(): DeepProviders {
  const cfg = scanProviderConfig();
  const places = cfg.googleMapsApiKey
    ? createPlacesClient({ apiKey: cfg.googleMapsApiKey })
    : null;
  const openai = cfg.openAiApiKey
    ? createOpenAiClient({ apiKey: cfg.openAiApiKey, model: cfg.openAiModel })
    : null;
  const gemini = cfg.geminiApiKey
    ? createGeminiClient({ apiKey: cfg.geminiApiKey, model: cfg.geminiModel })
    : null;
  return {
    searchPlaces: places ? (q, n) => places.searchText(q, n) : null,
    inspectWebsite: (url) => inspectWebsite(url),
    ai: {
      ...(openai && {
        chatgpt_api_web_search: (q, ctx) => openai.ask(q, ctx),
      }),
      ...(gemini && {
        gemini_api_google_search: (q) => gemini.ask(q),
        gemini_api_google_maps: (q, ctx) =>
          ctx.maps
            ? gemini.ask(q, ctx.maps)
            : Promise.resolve({ ok: false as const, code: "empty" as const }),
      }),
    },
  };
}

const EXAMPLE_COMPETITORS = [
  "Example Competitor One",
  "Example Competitor Two",
  "Example Competitor Three",
] as const;

/**
 * Example data for tests and demos (data mode "fixture"; the report says "Example data").
 * Never used for a live run. No network calls; every answer says it is an example.
 */
export function fixtureDeepProviders(businessName: string): DeepProviders {
  const place = (
    id: string,
    name: string,
    rating: number,
    reviews: number,
  ) => ({
    id,
    name,
    address: null,
    rating,
    reviews,
    website: null,
    phone: "(555) 010-0100",
    hasHours: true,
    location: { lat: 33.15, lng: -96.82 },
  });
  const answer = (names: string[]) => ({
    ok: true as const,
    text: `Example answer (not a real AI response) that lists ${names.join(" and ")}.`,
    citations: [],
    model: "fixture",
    usage: { inputTokens: 100, outputTokens: 100, searchCalls: 1 },
  });
  // Deterministic by question, so tests can count on the shape.
  const pick = (q: string) => q.length % 3;
  return {
    searchPlaces: async (_q, n) => ({
      ok: true,
      places: [
        place("fixture-competitor-1", EXAMPLE_COMPETITORS[0], 4.8, 410),
        place("fixture-place", businessName, 4.2, 12),
        place("fixture-competitor-2", EXAMPLE_COMPETITORS[1], 4.6, 150),
        place("fixture-competitor-3", EXAMPLE_COMPETITORS[2], 4.9, 75),
      ].slice(0, Math.max(n, 2)),
    }),
    inspectWebsite: async () => ({
      status: "ok",
      finalUrl: "https://example.com/",
      text: "Example website text. AC repair and furnace repair. Call (555) 010-0100.",
      hasLocalBusinessMarkup: false,
      allowsAiCrawlers: true,
      sitemap: null,
    }),
    ai: {
      chatgpt_api_web_search: async (q) =>
        answer(
          pick(q) === 0
            ? [businessName, EXAMPLE_COMPETITORS[0]]
            : [EXAMPLE_COMPETITORS[0]],
        ),
      gemini_api_google_search: async (q) =>
        answer(
          pick(q) === 1
            ? [businessName, EXAMPLE_COMPETITORS[1]]
            : [EXAMPLE_COMPETITORS[1], EXAMPLE_COMPETITORS[0]],
        ),
      gemini_api_google_maps: async () =>
        answer([EXAMPLE_COMPETITORS[2], businessName]),
    },
  };
}

/** Providers for a deep run: fixture runs only when fixture scans are enabled (never production). */
export function deepProvidersFor(target: ScanTarget): DeepProviders {
  if (target.dataMode === "fixture") {
    if (!isFixtureScan()) throw new Error("fixture_scan_disabled");
    return fixtureDeepProviders(target.businessName);
  }
  return liveDeepProviders();
}
