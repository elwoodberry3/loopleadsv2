import { US_STATES } from "@/contracts/us-states";

/**
 * Some business names are just a service plus a place ("Water Heater Repair Brooklyn NYC",
 * "Columbus Electric Solutions"). An AI answer can contain those words without meaning that
 * business, so a name match alone doesn't count for them: the answer must also carry the
 * business's website (see answerNamesBusiness).
 *
 * A name is generic when every word is a trade or service word, a filler word, or a place
 * (a US state, or a city the report is about), and it either names a place or has no
 * brand-like adjective. So "Water Heater Repair Brooklyn NYC" and "Electrical Repair" are
 * generic, while "Quality Electric" (a real brand in many cities) is not.
 */
const ADJECTIVES = new Set(
  "best top pro pros expert experts quality reliable affordable fast quick american general team group".split(
    " ",
  ),
);

const GENERIC_WORDS = new Set(
  `
  a the and of in near me my your our local best top pro pros expert experts team group
  company companies co service services solution solutions repair repairs install
  installation installers installer contractor contractors specialist specialists
  emergency 24 7 hour hours same day affordable quality reliable fast quick home homes
  residential commercial city metro area greater north south east west central
  hvac heating heat cooling air ac conditioning furnace duct ducts
  plumbing plumber plumbers drain drains sewer leak leaks water heater heaters tankless
  electric electrical electrician electricians wiring panel lighting ev charger
  roof roofing roofer roofers gutter gutters siding storm damage
  garage door doors gate gates opener spring springs
  pest control termite termites exterminator exterminators
  restoration flood mold remediation removal cleanup cleaning cleaners maid maids
  carpet carpets landscaping landscape lawn lawns tree trees yard
  painting painter painters paint
  handyman locksmith locksmiths lock locks moving movers junk hauling
  pool pools spa spas solar fence fencing concrete masonry foundation septic
  window windows insulation appliance appliances flooring floor floors remodeling
  remodel kitchen bath bathroom general
  nyc la sf usa us america american
`
    .split(/\s+/)
    .filter(Boolean),
);

const STATE_WORDS = new Set(
  US_STATES.flatMap((s) => [
    s.code.toLowerCase(),
    ...s.name.toLowerCase().split(/\s+/),
  ]),
);

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);

export function isGenericName(
  normalizedName: string,
  places: readonly string[] = [],
): boolean {
  const tokens = words(normalizedName);
  if (!tokens.length) return false;
  const placeWords = new Set(places.flatMap(words));
  const isPlace = (t: string) => STATE_WORDS.has(t) || placeWords.has(t);
  if (!tokens.every((t) => GENERIC_WORDS.has(t) || isPlace(t))) return false;
  return tokens.some(isPlace) || !tokens.some((t) => ADJECTIVES.has(t));
}
