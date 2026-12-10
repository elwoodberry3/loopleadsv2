// Phase 2b measured spike: what to ask, where, and how often. Research only; not product code.

export type Market = {
  id: string;
  city: string;
  region: string;
  regionName: string;
  country: "US";
  /** Approximate city centre, used only for Gemini Maps grounding. */
  lat: number;
  lng: number;
};

export type Category = {
  id: string;
  /** Places text query, e.g. "HVAC contractor". */
  placesQuery: string;
  service: string;
  need: string;
  emergency: string;
};

export const MARKETS: readonly Market[] = [
  {
    id: "frisco",
    city: "Frisco",
    region: "TX",
    regionName: "Texas",
    country: "US",
    lat: 33.1507,
    lng: -96.8236,
  },
  {
    id: "plano",
    city: "Plano",
    region: "TX",
    regionName: "Texas",
    country: "US",
    lat: 33.0198,
    lng: -96.6989,
  },
  {
    id: "coppell",
    city: "Coppell",
    region: "TX",
    regionName: "Texas",
    country: "US",
    lat: 32.9546,
    lng: -97.015,
  },
];

export const CATEGORIES: readonly Category[] = [
  {
    id: "hvac",
    placesQuery: "HVAC contractor",
    service: "HVAC",
    need: "AC repair",
    emergency: "AC repair",
  },
  {
    id: "plumbing",
    placesQuery: "plumber",
    service: "plumbing",
    need: "a plumber",
    emergency: "plumbing repair",
  },
];

/** Plausible customer questions (not measured search volume). Versioned with the spike. */
export const QUESTION_VERSION = "spike-2026-12-v1";
export const QUESTIONS: readonly ((c: Category, m: Market) => string)[] = [
  (c, m) => `Who is the best ${c.service} company in ${m.city}, ${m.region}?`,
  (c, m) =>
    `I need ${c.need} in ${m.city}, ${m.region}. Which local companies should I call?`,
  (c, m) =>
    `Recommend a reliable ${c.service} company near ${m.city}, ${m.region}.`,
  (c, m) =>
    `What are the top-rated ${c.service} companies in ${m.city}, ${m.region}?`,
  (c, m) =>
    `Who should I call for emergency ${c.emergency} in ${m.city}, ${m.region}?`,
];

export const SURFACES = ["openai", "gemini-search", "gemini-maps"] as const;
export type Surface = (typeof SURFACES)[number];

/**
 * LIST PRICES (USD), from the desk findings (docs/research/scan-spike-desk-findings.md).
 * Used for the budget guard and as an ESTIMATE in the summary. Token costs are not priced
 * here: compare with each provider's billing dashboard after a run.
 */
export const LIST_PRICES = {
  openaiWebSearchPerCall: 0.01,
  geminiGroundingPerQuery: 0.014,
  /** Places Text Search with rating fields; check the current Maps price list. */
  placesTextSearchPerCall: 0.04,
};

/** Worst case per request for the budget guard (tool calls capped, generous token allowance). */
export const WORST_CASE_PER_REQUEST: Record<Surface, number> = {
  openai: 3 * LIST_PRICES.openaiWebSearchPerCall + 0.02,
  "gemini-search": 3 * LIST_PRICES.geminiGroundingPerQuery + 0.01,
  "gemini-maps": 3 * LIST_PRICES.geminiGroundingPerQuery + 0.01,
};
