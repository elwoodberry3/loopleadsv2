/**
 * What customers call the businesses in a category, for questions and Google searches.
 * "Electrical companies" reads as the power utility, so trades use the word a homeowner
 * would type: "electricians", "plumbers", "roofers". Categories without a common trade word
 * fall back to "<service> companies".
 */
export type TradeNoun = { one: string; many: string };

const TRADES: Record<string, TradeNoun> = {
  hvac: { one: "HVAC company", many: "HVAC companies" },
  plumbing: { one: "plumber", many: "plumbers" },
  electrical: { one: "electrician", many: "electricians" },
  roofing: { one: "roofer", many: "roofers" },
  "general-contracting": {
    one: "general contractor",
    many: "general contractors",
  },
  "home-remodeling": {
    one: "home remodeling contractor",
    many: "home remodeling contractors",
  },
  "kitchen-bath-remodeling": {
    one: "kitchen and bath remodeler",
    many: "kitchen and bath remodelers",
  },
  landscaping: { one: "landscaper", many: "landscapers" },
  "tree-service": { one: "tree service", many: "tree services" },
  painting: { one: "house painter", many: "house painters" },
  flooring: { one: "flooring installer", many: "flooring installers" },
  handyman: { one: "handyman", many: "handymen" },
  fencing: { one: "fence contractor", many: "fence contractors" },
  "concrete-masonry": {
    one: "concrete contractor",
    many: "concrete contractors",
  },
  locksmith: { one: "locksmith", many: "locksmiths" },
  moving: { one: "moving company", many: "moving companies" },
  "pool-spa": { one: "pool service", many: "pool services" },
  solar: { one: "solar installer", many: "solar installers" },
  gutters: { one: "gutter contractor", many: "gutter contractors" },
  siding: { one: "siding contractor", many: "siding contractors" },
};

/**
 * Google categories that are one of the 34 tuned trades (LL-CR-2026-1226-001, C4): they
 * keep the trade's wording, services and emergency questions. Closest match where Google
 * has no exact name (foundation repair, mold remediation, water heater, solar).
 */
const TUNED_ALIASES: Record<string, string> = {
  "gcid:hvac_contractor": "hvac",
  "gcid:air_conditioning_contractor": "hvac",
  "gcid:plumber": "plumbing",
  "gcid:electrician": "electrical",
  "gcid:roofing_contractor": "roofing",
  "gcid:general_contractor": "general-contracting",
  "gcid:remodeler": "home-remodeling",
  "gcid:kitchen_remodeler": "kitchen-bath-remodeling",
  "gcid:bathroom_remodeler": "kitchen-bath-remodeling",
  "gcid:landscaper": "landscaping",
  "gcid:lawn_care_service": "lawn-care",
  "gcid:tree_service": "tree-service",
  "gcid:pest_control_service": "pest-control",
  "gcid:house_cleaning_service": "house-cleaning",
  "gcid:carpet_cleaning_service": "carpet-cleaning",
  "gcid:painter": "painting",
  "gcid:flooring_contractor": "flooring",
  "gcid:garage_door_supplier": "garage-door",
  "gcid:handyman": "handyman",
  "gcid:pool_cleaning_service": "pool-spa",
  "gcid:swimming_pool_contractor": "pool-spa",
  "gcid:fence_contractor": "fencing",
  "gcid:concrete_contractor": "concrete-masonry",
  "gcid:masonry_contractor": "concrete-masonry",
  "gcid:water_damage_restoration_service": "water-damage-restoration",
  "gcid:septic_system_service": "septic",
  "gcid:solar_energy_company": "solar",
  "gcid:window_installation_service": "windows-doors",
  "gcid:gutter_cleaning_service": "gutters",
  "gcid:gutter_service": "gutters",
  "gcid:siding_contractor": "siding",
  "gcid:insulation_contractor": "insulation",
  "gcid:appliance_repair_service": "appliance-repair",
  "gcid:locksmith": "locksmith",
  "gcid:junk_removal_service": "junk-removal",
};

/** The tuned trade a stored category belongs to, or null for any other category. */
export function tunedCategory(categorySlug: string): string | null {
  if (!categorySlug.startsWith("gcid:")) return categorySlug;
  return TUNED_ALIASES[categorySlug] ?? null;
}

/** Tuned trades that the alias table maps Google ids to (for tests). */
export const TUNED_ALIAS_IDS = Object.keys(TUNED_ALIASES);

/**
 * Trade nouns for tuned trades. Any other category has no reliable plural, so it is
 * phrased in the singular with Google's name (see domain/deep/questions).
 */
export function tradeNoun(categorySlug: string, service: string): TradeNoun {
  const tuned = tunedCategory(categorySlug);
  return (
    (tuned ? TRADES[tuned] : undefined) ?? {
      one: `${service} company`,
      many: `${service} companies`,
    }
  );
}
