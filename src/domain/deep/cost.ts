import type { DeepSurface } from "@/contracts/deep-report";

/**
 * ESTIMATED provider cost per answer for the ceiling (D11), from list prices checked
 * 2026-12-12 (docs/research/scan-spike-desk-findings.md §8). Not a bill: compare with each
 * provider's dashboard. Gemini's free 5,000 grounding requests a month are charged here
 * anyway, so the estimate errs high.
 */
export const DEEP_PRICES = {
  openaiSearchCall: 0.01,
  openaiInputToken: 0.75 / 1e6,
  openaiOutputToken: 4.5 / 1e6,
  geminiGroundingQuery: 0.014,
  geminiInputToken: 1.5 / 1e6,
  geminiOutputToken: 9 / 1e6,
  placesSearch: 0.04,
} as const;

/** Set aside before each call; more than any call measured in spike round 2. */
export const WORST_CASE_PER_ANSWER: Record<DeepSurface, number> = {
  chatgpt_api_web_search: 0.08,
  gemini_api_google_search: 0.09,
  gemini_api_google_maps: 0.07,
};

export type Usage = {
  inputTokens: number | null;
  outputTokens: number | null;
  searchCalls: number;
};

/** ESTIMATED cost of one answer. Unknown token counts are charged at the worst case. */
export function answerCost(
  surface: DeepSurface,
  usage: Usage | undefined,
): number {
  if (!usage || usage.inputTokens === null || usage.outputTokens === null)
    return WORST_CASE_PER_ANSWER[surface];
  const openai = surface === "chatgpt_api_web_search";
  const search =
    usage.searchCalls *
    (openai ? DEEP_PRICES.openaiSearchCall : DEEP_PRICES.geminiGroundingQuery);
  const tokens = openai
    ? usage.inputTokens * DEEP_PRICES.openaiInputToken +
      usage.outputTokens * DEEP_PRICES.openaiOutputToken
    : usage.inputTokens * DEEP_PRICES.geminiInputToken +
      usage.outputTokens * DEEP_PRICES.geminiOutputToken;
  return Math.round((search + tokens) * 10_000) / 10_000;
}

/** Whether one more answer fits under the ceiling, setting aside its worst case. */
export function fitsBudget(
  spentUsd: number,
  reservedUsd: number,
  surface: DeepSurface,
  ceilingUsd: number,
): boolean {
  return spentUsd + reservedUsd + WORST_CASE_PER_ANSWER[surface] <= ceilingUsd;
}
