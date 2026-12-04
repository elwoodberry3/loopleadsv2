import type { Locator, Page } from "@playwright/test";

/**
 * The category picker renders a native <select> until React hydrates, then swaps in a
 * text-input combobox. Both have role "combobox", so tests that type into it must target
 * the input; Playwright's auto-wait then also waits for hydration (slow cold compiles in CI).
 */
export function categoryCombobox(page: Page, name: RegExp): Locator {
  return page.getByRole("combobox", { name }).and(page.locator("input"));
}
