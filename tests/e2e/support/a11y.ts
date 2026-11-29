import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export async function expectNoSeriousA11yViolations(page: Page) {
  // Check final colors, not mid-fade ones: reduced motion turns off the decorative
  // scroll reveal, and any remaining time-based animation is awaited. (Scroll-driven
  // animations never "finish", so only document-timeline ones are awaited.)
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline instanceof DocumentTimeline)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    blocking.map(
      (v) =>
        `${v.id}: ${v.help} (${v.nodes.length} nodes): ${v.nodes
          .map((n) => `${n.target.join(" ")} — ${n.failureSummary ?? ""}`)
          .join("; ")}`,
    ),
  ).toEqual([]);
}
