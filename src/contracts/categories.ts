/**
 * Business categories for the landing-page picker.
 *
 * INTERIM LIST — D6 OPEN. Written by LoopLeads as a stopgap until the category source
 * (and its licence) is decided. Slugs are stable ids; labels may change. The database
 * seed in db/migrations/0002_intake.sql must match this list (an integration test checks).
 */
export const INTERIM_CATEGORIES = [
  { slug: "hvac", label: "HVAC (heating and air conditioning)" },
  { slug: "plumbing", label: "Plumbing" },
  { slug: "electrical", label: "Electrical" },
  { slug: "roofing", label: "Roofing" },
  { slug: "general-contracting", label: "General contracting" },
  { slug: "home-remodeling", label: "Home remodeling" },
  { slug: "kitchen-bath-remodeling", label: "Kitchen and bath remodeling" },
  { slug: "landscaping", label: "Landscaping" },
  { slug: "lawn-care", label: "Lawn care" },
  { slug: "tree-service", label: "Tree service" },
  { slug: "pest-control", label: "Pest control" },
  { slug: "house-cleaning", label: "House cleaning" },
  { slug: "carpet-cleaning", label: "Carpet cleaning" },
  { slug: "painting", label: "Painting" },
  { slug: "flooring", label: "Flooring" },
  { slug: "garage-door", label: "Garage door services" },
  { slug: "handyman", label: "Handyman" },
  { slug: "pool-spa", label: "Pool and spa service" },
  { slug: "fencing", label: "Fencing" },
  { slug: "concrete-masonry", label: "Concrete and masonry" },
  { slug: "foundation-repair", label: "Foundation repair" },
  { slug: "water-damage-restoration", label: "Water damage restoration" },
  { slug: "mold-remediation", label: "Mold remediation" },
  { slug: "septic", label: "Septic services" },
  { slug: "water-heater", label: "Water heater services" },
  { slug: "solar", label: "Solar installation" },
  { slug: "windows-doors", label: "Windows and doors" },
  { slug: "gutters", label: "Gutter services" },
  { slug: "siding", label: "Siding" },
  { slug: "insulation", label: "Insulation" },
  { slug: "appliance-repair", label: "Appliance repair" },
  { slug: "locksmith", label: "Locksmith" },
  { slug: "moving", label: "Moving services" },
  { slug: "junk-removal", label: "Junk removal" },
] as const;

export type CategorySlug = (typeof INTERIM_CATEGORIES)[number]["slug"];

export const CATEGORY_SLUGS = INTERIM_CATEGORIES.map((c) => c.slug) as [
  CategorySlug,
  ...CategorySlug[],
];
