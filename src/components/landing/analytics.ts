import type { Locale } from "@/contracts/locale";

/**
 * The only analytics events the site sends from the browser. Never an email, name or free
 * text: the category is a slug from a fixed list and the locale is "en" or "es".
 * Names follow docs/cr/event-catalog.md.
 */
export type LandingEvent =
  | { event: "lead_form_view"; locale: Locale }
  | { event: "lead_form_submit"; locale: Locale; category: string | null }
  | { event: "language_selected"; locale: Locale }
  | { event: "calculator_started"; locale: Locale }
  | {
      event: "calculator_progress_saved";
      locale: Locale;
      step: "business" | "location" | "service";
    }
  | { event: "calculator_completed"; locale: Locale };

type WithDataLayer = typeof globalThis & { dataLayer?: unknown[] };

export function track(e: LandingEvent): void {
  const w = globalThis as WithDataLayer;
  if (typeof window === "undefined") return;
  w.dataLayer = w.dataLayer ?? [];
  w.dataLayer.push(e);
}
