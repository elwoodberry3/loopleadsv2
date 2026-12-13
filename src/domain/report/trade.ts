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

export function tradeNoun(categorySlug: string, service: string): TradeNoun {
  return (
    TRADES[categorySlug] ?? {
      one: `${service} company`,
      many: `${service} companies`,
    }
  );
}
