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
];

export const CATEGORIES: readonly Category[] = [
  {
    id: "hvac",
    placesQuery: "HVAC contractor",
    service: "HVAC",
    need: "AC repair",
    emergency: "AC repair",
  },
];

/**
 * Plausible customer questions (not measured search volume), one per question style of the
 * deep report spec (S4). Versioned with the spike; round 1 used spike-2026-12-v1.
 */
export const QUESTION_VERSION = "spike-2026-12-v2";
export const QUESTIONS: readonly ((c: Category, m: Market) => string)[] = [
  (c, m) => `Who is the best ${c.service} company in ${m.city}, ${m.region}?`,
  (c, m) =>
    `Who should I call for emergency ${c.emergency} in ${m.city}, ${m.region}?`,
  (c, m) =>
    `I need ${c.need} in ${m.city}, ${m.region}. Which local companies should I call?`,
  (c, m) =>
    `Which ${c.service} companies serve the neighborhoods around ${m.city}, ${m.region}?`,
  (c, m) =>
    `Which ${c.service} companies in ${m.city}, ${m.region} offer fair prices and good value?`,
  (c, m) =>
    `Which ${c.service} companies in ${m.city}, ${m.region} have the best reviews?`,
  (c, m) =>
    `Compare the top ${c.service} companies in ${m.city}, ${m.region}. Which would you pick and why?`,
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
  /** Per token, checked 2026-12-12: gpt-5.4-mini $0.75 / $4.50 per 1M (OpenAI model page). */
  openaiInputToken: 0.75 / 1e6,
  openaiOutputToken: 4.5 / 1e6,
  /** gemini-3.6-flash: $1.50 input per 1M (ai.dev); output assumed $9.00 like 3.5 Flash. Thinking bills as output. */
  geminiInputToken: 1.5 / 1e6,
  geminiOutputToken: 9 / 1e6,
  /** Places Text Search with rating fields; check the current Maps price list. */
  placesTextSearchPerCall: 0.04,
};

/** Worst case per request for the budget guard (tool calls capped, generous token allowance). */
export const WORST_CASE_PER_REQUEST: Record<Surface, number> = {
  openai: 3 * LIST_PRICES.openaiWebSearchPerCall + 0.04,
  "gemini-search": 3 * LIST_PRICES.geminiGroundingPerQuery + 0.038,
  "gemini-maps": 3 * LIST_PRICES.geminiGroundingPerQuery + 0.038,
};
