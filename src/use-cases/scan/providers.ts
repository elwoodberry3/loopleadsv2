import "server-only";
import {
  createGeminiClient,
  createOpenAiClient,
} from "@/integrations/ai-surfaces/clients";
import { createPlacesClient } from "@/integrations/places/client";
import { inspectWebsite } from "@/integrations/website/inspect";
import { isFixtureScan, scanProviderConfig } from "@/server/config";
import type { ScanTarget } from "@/server/scan/store";
import type { BaselineProviders } from "./baseline";

/** Real provider calls. A missing key leaves that provider null (reported as not configured). */
export function liveProviders(): BaselineProviders {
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
    searchPlaces: places ? (q) => places.searchText(q) : null,
    inspectWebsite: (url) => inspectWebsite(url),
    ai: {
      ...(openai && { chatgpt_api_web_search: (q, loc) => openai.ask(q, loc) }),
      ...(gemini && { gemini_api_google_search: (q) => gemini.ask(q) }),
    },
  };
}

/**
 * Example data for tests and demos (data mode "fixture"; the report says "Example data").
 * Never used for a live run. No network calls. The answer texts say plainly that they are
 * examples, so nothing here can pass for a real AI answer.
 */
export function fixtureProviders(businessName: string): BaselineProviders {
  return {
    searchPlaces: async () => ({
      ok: true,
      places: [
        {
          id: "fixture-place",
          name: businessName,
          address: null,
          rating: 4.2,
          reviews: 12,
          website: null,
          phone: "(555) 010-0100",
          hasHours: true,
        },
      ],
    }),
    inspectWebsite: async () => ({
      status: "ok",
      finalUrl: "https://example.com/",
      text: "Example website text. Call (555) 010-0100.",
      hasLocalBusinessMarkup: false,
      allowsAiCrawlers: true,
      sitemap: null,
    }),
    ai: {
      chatgpt_api_web_search: async () => ({
        ok: true,
        text: `Example answer (not a real AI response) that lists ${businessName}.`,
        citations: [],
        model: "fixture",
      }),
      gemini_api_google_search: async () => ({ ok: false, code: "quota" }),
    },
  };
}

/** Providers for a run: fixture runs only when fixture scans are enabled (never production). */
export function providersFor(target: ScanTarget): BaselineProviders {
  if (target.dataMode === "fixture") {
    if (!isFixtureScan()) throw new Error("fixture_scan_disabled");
    return fixtureProviders(target.businessName);
  }
  return liveProviders();
}
