import type { Locator, Page } from "@playwright/test";

/**
 * The category picker renders a plain text box until React hydrates, then swaps in the
 * combobox. Targeting role "combobox" on an input makes Playwright wait for hydration
 * (slow cold compiles in CI) before typing.
 */
export function categoryCombobox(page: Page, name: RegExp): Locator {
  return page.getByRole("combobox", { name }).and(page.locator("input"));
}
