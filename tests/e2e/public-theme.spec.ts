import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./support/a11y";

const PHONE = { width: 390, height: 844 };
const GTM = /googletagmanager\.com/;

/** Counts requests to Google Tag Manager (stubbed: no network). */
async function watchGtm(page: Page) {
  const hits: string[] = [];
  await page.route(GTM, (route) => {
    hits.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: "",
    });
  });
  return hits;
}

test.describe("public site look and feel (LL-CR-2026-1225-001)", () => {
  test("the dark header stays at the top while scrolling", async ({ page }) => {
    await page.goto("/pricing");
    const header = page.locator("header").first();
    expect(await header.evaluate((h) => getComputedStyle(h).position)).toBe(
      "sticky",
    );
    await page.mouse.wheel(0, 1500);
    await expect
      .poll(async () => (await header.boundingBox())?.y ?? -1)
      .toBeLessThanOrEqual(1);
    await expect(header.getByRole("link", { name: "Pricing" })).toBeVisible();
  });

  test("phones get a menu that opens, closes with Escape and lists every link", async ({
    page,
  }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/");
    const menu = page.getByTestId("mobile-menu");
    const button = menu.locator("summary");
    await expect(button).toHaveText(/Menu/);
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
    await button.click();
    const panel = menu.getByRole("navigation", { name: "Menu" });
    for (const name of [
      "Product",
      "Pricing",
      "Done for you",
      "About",
      "Sign in",
    ])
      await expect(panel.getByRole("link", { name })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
    await button.click();
    await panel.getByRole("link", { name: "Pricing" }).click();
    await expect(page).toHaveURL(/\/pricing$/);
    await expectNoSeriousA11yViolations(page);
  });

  test("the menu works with JavaScript turned off", async ({ browser }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: PHONE,
      storageState: "tests/e2e/support/consent-state.json",
    });
    const page = await context.newPage();
    await page.goto(test.info().project.use.baseURL + "/about");
    await page.getByTestId("mobile-menu").locator("summary").click();
    await expect(
      page.getByRole("navigation", { name: "Menu" }).getByRole("link", {
        name: "Pricing",
      }),
    ).toBeVisible();
    await context.close();
  });

  test("the home hero shows the illustration, still under reduced motion", async ({
    page,
  }) => {
    await page.goto("/");
    const art = page.getByTestId("hero-art");
    await expect(art).toBeVisible();
    await expect(art).toHaveAttribute("aria-hidden", "true");
    await page.emulateMedia({ reducedMotion: "reduce" });
    const duration = await page
      .locator(".hero-pin")
      .first()
      .evaluate((el) => getComputedStyle(el).animationDuration);
    expect(parseFloat(duration)).toBeLessThan(0.001);
    await expectNoSeriousA11yViolations(page);
  });

  test("the footer carries the brand, Adbyrd's links, headquarters and the year", async ({
    page,
  }) => {
    await page.goto("/");
    const footer = page.locator("footer");
    await expect(
      footer.getByRole("link", { name: "Powered by Adbyrd" }),
    ).toHaveAttribute("href", "https://www.adbyrd.com");
    for (const name of [
      "Instagram",
      "Facebook",
      "LinkedIn",
      "YouTube",
      "TikTok",
    ])
      await expect(
        footer.getByRole("link", { name: new RegExp(name) }),
      ).toHaveAttribute("href", /^https:\/\//);
    await expect(footer.getByText("251 N Rose St")).toBeVisible();
    await expect(
      footer.getByRole("link", { name: "+1 (888) 712-1694" }),
    ).toHaveAttribute("href", "tel:+18887121694");
    await expect(footer).toContainText(
      `© ${new Date().getFullYear()} Adbyrd, LLC.`,
    );
    await footer.getByRole("link", { name: "Your privacy choices" }).click();
    await expect(page).toHaveURL(/\/privacy#cookies$/);
    await expect(
      page.getByRole("heading", { name: "Cookies and your choices" }),
    ).toBeVisible();

    await page.goto("/es");
    await expect(page.locator("footer")).toContainText("Sede");
    await expect(
      page
        .locator("footer")
        .getByRole("button", { name: "Configuración de cookies" }),
    ).toBeVisible();
  });
});

test.describe("cookie consent (LF-005)", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Tag Manager waits for Accept; Reject keeps it off; settings reopen the choice", async ({
    page,
    context,
  }) => {
    const hits = await watchGtm(page);
    await page.goto("/free-report");
    const banner = page.getByTestId("cookie-consent");
    await expect(banner).toBeVisible();
    await expect(banner.getByRole("heading")).toHaveText(
      "Your privacy choices",
    );
    await page.waitForTimeout(500);
    expect(hits).toHaveLength(0);

    await banner.getByRole("button", { name: "Reject non-essential" }).click();
    await expect(banner).toBeHidden();
    const cookie = (await context.cookies()).find(
      (c) => c.name === "ll_consent",
    );
    expect(cookie?.value).toMatch(/^denied\.\d{4}-\d{2}-\d{2}$/);
    await page.reload();
    await expect(page.getByTestId("cookie-consent")).toBeHidden();
    expect(hits).toHaveLength(0);

    await page
      .locator("footer")
      .getByRole("button", { name: "Cookie settings" })
      .click();
    await expect(banner).toBeVisible();
    await banner.getByLabel(/Advertising measurement/).check();
    await banner.getByRole("button", { name: "Save my choice" }).click();
    await expect(banner).toBeHidden();
    await expect.poll(() => hits.length).toBeGreaterThan(0);
    expect(hits[0]).toContain("id=GTM-E2ETEST");
  });

  test("Accept all loads Tag Manager and is remembered", async ({ page }) => {
    const hits = await watchGtm(page);
    await page.goto("/free-report");
    await expectNoSeriousA11yViolations(page);
    await page
      .getByTestId("cookie-consent")
      .getByRole("button", { name: "Accept all" })
      .click();
    await expect.poll(() => hits.length).toBeGreaterThan(0);
    await page.goto("/pricing");
    await expect(page.getByTestId("cookie-consent")).toBeHidden();
  });

  test("campaign attribution is recorded only after Accept and removed after Reject", async ({
    page,
    context,
  }) => {
    await watchGtm(page);
    const attribution = async () =>
      (await context.cookies())
        .filter((c) => c.name.startsWith("ll_attr_"))
        .map((c) => c.name)
        .sort();
    await page.goto("/free-report?utm_source=e2e&utm_campaign=consent");
    expect(await attribution()).toEqual([]);
    await page
      .getByTestId("cookie-consent")
      .getByRole("button", { name: "Accept all" })
      .click();
    await expect.poll(attribution).toEqual(["ll_attr_first", "ll_attr_last"]);

    await page
      .locator("footer")
      .getByRole("button", { name: "Cookie settings" })
      .click();
    await page
      .getByTestId("cookie-consent")
      .getByRole("button", { name: "Reject non-essential" })
      .click();
    await page.goto("/pricing?utm_source=e2e");
    expect(await attribution()).toEqual([]);
  });
});
