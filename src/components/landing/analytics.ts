/**
 * The only analytics events the landing page sends. Never an email, name or free text:
 * the category is a slug from a fixed list.
 */
export type LandingEvent =
  | { event: "lead_form_view" }
  | { event: "lead_form_submit"; category: string | null };

type WithDataLayer = typeof globalThis & { dataLayer?: unknown[] };

export function track(e: LandingEvent): void {
  const w = globalThis as WithDataLayer;
  if (typeof window === "undefined") return;
  w.dataLayer = w.dataLayer ?? [];
  w.dataLayer.push(e);
}
