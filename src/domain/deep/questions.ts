import {
  DEEP_QUESTION_VERSION,
  type QuestionStyle,
} from "@/contracts/deep-report";

/**
 * The deep report's question library (S4 spec), version `deep-2026-12-v1`. Plausible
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
  return [
    ...(CORE_SERVICES[categorySlug] ?? [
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
  const services = coreServices(input.categorySlug, service);
  const urgent = EMERGENCY_STYLE_NOUN[input.categorySlug] ?? `${service} help`;
  const nearby = input.serviceCities
    .map((c) => c.trim())
    .filter((c) => c && c.toLowerCase() !== city.toLowerCase())
    .slice(0, 3);
  const areas = nearby.length ? nearby : [city];

  const q: [QuestionStyle, string][] = [
    ["best", `Who is the best ${service} company in ${at}?`],
    ["best", `What are the top-rated ${service} companies in ${at}?`],
    ["best", `Recommend a reliable ${service} company near ${at}.`],
    ["best", `Which ${service} company do locals trust most in ${at}?`],
    ["best", `I'm new to ${at}. Which ${service} company should I use?`],
    ["best", `List the best local ${service} businesses in ${at}.`],
    ["emergency", `Who should I call for emergency ${urgent} in ${at}?`],
    ["emergency", `Which ${service} companies in ${at} offer 24/7 service?`],
    ["emergency", `I need ${urgent} today in ${at}. Who can come out fast?`],
    [
      "emergency",
      `Which ${service} company in ${at} answers the phone on weekends?`,
    ],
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
      `Which ${service} companies serve ${a}, ${region}?`,
    ]),
    [
      "area",
      `Which ${service} companies serve the neighborhoods around ${at}?`,
    ],
    ["area", `Is there a good ${service} company near me in ${at}?`],
    ["area", `Which ${service} companies cover the ${city} area of ${region}?`],
    [
      "value",
      `Which ${service} companies in ${at} offer fair prices and good value?`,
    ],
    ["value", `Who is an affordable but reliable ${service} company in ${at}?`],
    ["value", `Which ${service} company in ${at} gives free estimates?`],
    ["value", `Who has upfront pricing for ${service} in ${at}?`],
    [
      "value",
      `Which ${service} companies in ${at} offer financing or discounts?`,
    ],
    ["reviews", `Which ${service} companies in ${at} have the best reviews?`],
    [
      "reviews",
      `Which ${service} company in ${at} has the most five-star reviews?`,
    ],
    ["reviews", `Who has the best Google reviews for ${service} in ${at}?`],
    ["reviews", `Which ${service} companies in ${at} do customers recommend?`],
    ["reviews", `Which ${service} company in ${at} has the fewest complaints?`],
    ["reviews", `What do reviews say about ${service} companies in ${at}?`],
    [
      "compare",
      `Compare the top ${service} companies in ${at}. Which would you pick and why?`,
    ],
    [
      "compare",
      `What are the pros and cons of the main ${service} companies in ${at}?`,
    ],
    [
      "compare",
      `How do the biggest ${service} companies in ${at} compare on price and quality?`,
    ],
    [
      "compare",
      `Which ${service} company in ${at} is best for a homeowner on a budget, and which for premium service?`,
    ],
    ["compare", `Rank the ${service} companies in ${at} from best to worst.`],
  ];
  const counters: Partial<Record<QuestionStyle, number>> = {};
  return q.map(([style, text]) => {
    counters[style] = (counters[style] ?? 0) + 1;
    return { id: `${style}-${counters[style]}`, style, text };
  });
}
