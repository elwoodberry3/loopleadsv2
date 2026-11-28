import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { desotoHvacSnapshot } from "../fixtures/desoto-hvac";

async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const blocking = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
  expect(
    blocking.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`),
  ).toEqual([]);
}

test.describe("home page", () => {
  test("has no serious or critical axe violations", async ({ page }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { level: 1, name: "LoopLeads" }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe("/dev/report-preview", () => {
  test("has no serious or critical axe violations", async ({ page }) => {
    await page.goto("/dev/report-preview");
    await expect(page.getByText("Example data", { exact: true })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test("has no horizontal scroll at 360px", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/dev/report-preview");
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });
});

test.describe("/dev/report-preview with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("shows final numbers and the example-data label", async ({ page }) => {
    await page.goto("/dev/report-preview");
    const score = desotoHvacSnapshot.score.value.value;
    const mentions = desotoHvacSnapshot.visibility.mentionFrequency.value!;
    await expect(page.getByText("Example data", { exact: true })).toBeVisible();
    await expect(page.getByText(`${score} / 100`)).toBeVisible();
    await expect(
      page
        .getByText(`${mentions.count} of ${mentions.total}`, { exact: true })
        .first(),
    ).toBeVisible();
    for (const { businessName } of desotoHvacSnapshot.premium
      .competitorIdentities) {
      await expect(page.getByText(businessName)).toHaveCount(0);
    }
  });
});
