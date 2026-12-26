import {
  DEEP_QUESTION_VERSION,
  type QuestionStyle,
} from "@/contracts/deep-report";
import { tradeNoun, tunedCategory } from "@/domain/report/trade";

/**
 * The deep report's question library (S4 spec), version `deep-2026-12-v3`: v2 asks about
 * "electricians", "plumbers" and so on instead of "electrical companies"; v3 adds neutral
 * wording for any Google category outside the 34 tuned trades (LL-CR-2026-1226-001). Plausible
 * customer questions, not measured search volume. Each question appears word for word in
 * the report's appendix. Bump DEEP_QUESTION_VERSION when any wording changes.
 */
export { DEEP_QUESTION_VERSION };

export type DeepQuestion = { id: string; style: QuestionStyle; text: string };

/** Core services named in questions and checked on the home page, per category. */
const CORE_SERVICES: Record<string, readonly string[]> = {
  hvac: ["AC repair", "furnace repair", "AC installation", "duct cleaning"],
  plumbing: [
    "drain cleaning",
    "water heater repair",
    "leak repair",
    "sewer line repair",
  ],
  electrical: [
    "electrical repair",
    "panel upgrade",
    "lighting installation",
    "EV charger installation",
  ],
  roofing: [
    "roof repair",
    "roof replacement",
    "roof inspection",
    "storm damage repair",
  ],
  "garage-door": [
    "garage door repair",
    "garage door installation",
    "garage door spring replacement",
    "garage door opener repair",
  ],
  "pest-control": [
    "termite treatment",
    "rodent control",
    "mosquito control",
    "bed bug treatment",
  ],
  "water-damage-restoration": [
    "water damage cleanup",
    "flood restoration",
    "water extraction",
    "drying services",
  ],
  "mold-remediation": [
    "mold removal",
    "mold inspection",
    "mold testing",
    "attic mold remediation",
  ],
  landscaping: [
    "landscape design",
    "lawn installation",
    "irrigation repair",
    "hardscaping",
  ],
  "house-cleaning": [
    "deep cleaning",
    "move-out cleaning",
    "recurring house cleaning",
    "office cleaning",
  ],
  painting: [
    "interior painting",
    "exterior painting",
    "cabinet painting",
    "deck staining",
  ],
  "water-heater": [
    "water heater repair",
    "water heater replacement",
    "tankless water heater installation",
    "water heater maintenance",
  ],
};

/** Categories where an urgent call is common enough to ask emergency questions. */
const EMERGENCY_STYLE_NOUN: Record<string, string> = {
  hvac: "AC or heating repair",
  plumbing: "plumbing repair",
  electrical: "electrical repair",
  roofing: "roof leak repair",
  "garage-door": "garage door repair",
  "water-damage-restoration": "water damage cleanup",
  "water-heater": "water heater repair",
};

export function coreServices(categorySlug: string, service: string): string[] {
  const tuned = tunedCategory(categorySlug);
  // Any other category: the category itself is what the website should name.
  if (!tuned) return [service];
  return [
    ...(CORE_SERVICES[tuned] ?? [
      `${service} repair`,
      `${service} installation`,
      `${service} estimates`,
      `${service} maintenance`,
    ]),
  ];
}

/**
 * About 40 questions in 7 styles for one business: the category's service term, its city
 * and state, and up to 5 service cities from the calculator.
 */
export function buildDeepQuestions(input: {
  categorySlug: string;
  service: string;
  city: string;
  region: string;
  serviceCities: readonly string[];
}): DeepQuestion[] {
  const { service, city, region } = input;
  const at = `${city}, ${region}`;
  const nearby = input.serviceCities
    .map((c) => c.trim())
    .filter((c) => c && c.toLowerCase() !== city.toLowerCase())
    .slice(0, 3);
  const areas = nearby.length ? nearby : [city];
  const tuned = tunedCategory(input.categorySlug);
  if (!tuned) return numbered(neutralQuestions(service, city, region, areas));
  const services = coreServices(input.categorySlug, service);
  const urgent = EMERGENCY_STYLE_NOUN[tuned] ?? `${service} help`;

  const { one, many } = tradeNoun(input.categorySlug, service);
  const q: [QuestionStyle, string][] = [
    ["best", `Who is the best ${one} in ${at}?`],
    ["best", `What are the top-rated ${many} in ${at}?`],
    ["best", `Recommend a reliable ${one} near ${at}.`],
    ["best", `Which ${one} do locals trust most in ${at}?`],
    ["best", `I'm new to ${at}. Which ${one} should I use?`],
    ["best", `List the best local ${many} in ${at}.`],
    ["emergency", `Who should I call for emergency ${urgent} in ${at}?`],
    ["emergency", `Which ${many} in ${at} offer 24/7 service?`],
    ["emergency", `I need ${urgent} today in ${at}. Who can come out fast?`],
    ["emergency", `Which ${one} in ${at} answers the phone on weekends?`],
    ["emergency", `Who does same-day ${urgent} in ${at}?`],
    ...services.map((s): [QuestionStyle, string] => [
      "service",
      `Who is the best company for ${s} in ${at}?`,
    ]),
    [
      "service",
      `I need ${services[0]} in ${at}. Which local companies should I call?`,
    ],
    ["service", `Which companies in ${at} do ${services[1]} at a fair price?`],
    ["service", `Who should I hire for ${services[2]} in ${at}?`],
    ...areas.map((a): [QuestionStyle, string] => [
      "area",
      `Which ${many} serve ${a}, ${region}?`,
    ]),
    ["area", `Which ${many} serve the neighborhoods around ${at}?`],
    ["area", `Is there a good ${one} near me in ${at}?`],
    ["area", `Which ${many} cover the ${city} area of ${region}?`],
    ["value", `Which ${many} in ${at} offer fair prices and good value?`],
    ["value", `Who is an affordable but reliable ${one} in ${at}?`],
    ["value", `Which ${one} in ${at} gives free estimates?`],
    ["value", `Which ${many} in ${at} have upfront pricing?`],
    ["value", `Which ${many} in ${at} offer financing or discounts?`],
    ["reviews", `Which ${many} in ${at} have the best reviews?`],
    ["reviews", `Which ${one} in ${at} has the most five-star reviews?`],
    ["reviews", `Which ${many} in ${at} have the best Google reviews?`],
    ["reviews", `Which ${many} in ${at} do customers recommend?`],
    ["reviews", `Which ${one} in ${at} has the fewest complaints?`],
    ["reviews", `What do reviews say about ${many} in ${at}?`],
    [
      "compare",
      `Compare the top ${many} in ${at}. Which would you pick and why?`,
    ],
    ["compare", `What are the pros and cons of the main ${many} in ${at}?`],
    [
      "compare",
      `How do the biggest ${many} in ${at} compare on price and quality?`,
    ],
    [
      "compare",
      `Which ${one} in ${at} is best for a homeowner on a budget, and which for premium service?`,
    ],
    ["compare", `Rank the ${many} in ${at} from best to worst.`],
  ];
  return numbered(q);
}

function numbered(q: [QuestionStyle, string][]): DeepQuestion[] {
  const counters: Partial<Record<QuestionStyle, number>> = {};
  return q.map(([style, text]) => {
    counters[style] = (counters[style] ?? 0) + 1;
    return { id: `${style}-${counters[style]}`, style, text };
  });
}

/**
 * Questions for any category outside the tuned trades (LL-CR-2026-1226-001, C4): Google's
 * category name in the singular ("funeral home"), no emergency questions and no guessed
 * services, so they read correctly for a funeral home, a software company or a café.
 */
function neutralQuestions(
  one: string,
  city: string,
  region: string,
  areas: readonly string[],
): [QuestionStyle, string][] {
  const at = `${city}, ${region}`;
  return [
    ["best", `Who is the best ${one} in ${at}?`],
    ["best", `What is the top-rated ${one} in ${at}?`],
    ["best", `Recommend a reliable ${one} near ${at}.`],
    ["best", `Which ${one} do locals trust most in ${at}?`],
    ["best", `I'm new to ${at}. Which ${one} should I choose?`],
    ["best", `Name the best local ${one} in ${at}.`],
    ["service", `Which ${one} in ${at} has the best customer service?`],
    ["service", `Which ${one} in ${at} is easiest to work with?`],
    ["service", `Which ${one} in ${at} responds quickly to new customers?`],
    ["service", `Which ${one} in ${at} has convenient hours?`],
    ["service", `Who would you choose as a ${one} in ${at}, and why?`],
    ...areas.map((a): [QuestionStyle, string] => [
      "area",
      `Which ${one} serves ${a}, ${region}?`,
    ]),
    ["area", `Is there a good ${one} near me in ${at}?`],
    ["area", `Which ${one} is closest to central ${city}?`],
    ["area", `Which ${one} covers the ${city} area of ${region}?`],
    ["value", `Which ${one} in ${at} offers good value?`],
    ["value", `Who is an affordable but reliable ${one} in ${at}?`],
    ["value", `Which ${one} in ${at} has clear, upfront pricing?`],
    ["value", `Which ${one} in ${at} is worth paying more for?`],
    ["reviews", `Which ${one} in ${at} has the best reviews?`],
    ["reviews", `Which ${one} in ${at} has the most five-star reviews?`],
    ["reviews", `Which ${one} in ${at} has the best Google reviews?`],
    ["reviews", `Which ${one} in ${at} do customers recommend?`],
    ["reviews", `Which ${one} in ${at} has the fewest complaints?`],
    ["reviews", `What do reviews say about the ${one} options in ${at}?`],
    [
      "compare",
      `Compare the top ${one} options in ${at}. Which would you pick and why?`,
    ],
    [
      "compare",
      `What are the pros and cons of the main ${one} options in ${at}?`,
    ],
    [
      "compare",
      `How do the leading ${one} options in ${at} compare on price and quality?`,
    ],
    [
      "compare",
      `Which ${one} in ${at} is best on a budget, and which for premium service?`,
    ],
    ["compare", `Rank the ${one} options in ${at} from best to worst.`],
  ];
}

/** True when emergency-style questions and trade checks apply (tuned trades only). */
export function isTunedCategory(categorySlug: string): boolean {
  return tunedCategory(categorySlug) !== null;
}
