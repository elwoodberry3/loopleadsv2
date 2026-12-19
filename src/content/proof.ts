/**
 * Social proof for the website (S7). Every entry must be real and approved for public use:
 * a design partner who agreed to be named, a measured volume with its date, a backer who
 * agreed to be listed. Empty lists hide their section; nothing here is ever invented
 * (CLAUDE.md "Never fabricate"). Logos go in public/partners/ and are shown as supplied.
 */
export type Partner = { name: string; logo: string; href?: string };
export type Figure = {
  key: "reports" | "businesses" | "answers";
  value: number;
  asOf: string;
};

export const DESIGN_PARTNERS: readonly Partner[] = [];
export const BETA_FIGURES: readonly Figure[] = [];
export const BACKERS: readonly { name: string }[] = [];
