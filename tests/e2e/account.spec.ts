import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./support/a11y";
import { resetLandingLimits, resetSignInLimits } from "./support/limits";

// The server drops landing submits faster than a person could type (see submit-lead.ts).
const HUMAN_DELAY_MS = 2_200;
const randomZip = () => String(10000 + Math.floor(Math.random() * 89999));
const BUSINESS = "Example Heating & Air";

/** Landing form, calculator and sign-up: a signed-in customer with one free report. */
async function customerWithReport(page: Page) {
  const email = `e2e-s6-${randomUUID()}@example.test`;
  await resetLandingLimits();
  await page.goto("/free-report");
  await page.getByLabel("Email").fill(email);
  await page.waitForTimeout(HUMAN_DELAY_MS);
  await page.getByRole("button", { name: "Request my free report" }).click();
  await fillCalculator(page);
  await resetSignInLimits();
  await page.getByRole("button", { name: "Send my code" }).click();
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account\/reports\/[0-9a-f-]{36}$/, {
    timeout: 30_000,
  });
  return { email, reportUrl: page.url() };
}

async function fillCalculator(page: Page) {
  const next = page.getByRole("button", { name: "Next", exact: true });
  await page.getByLabel("Business name").fill(BUSINESS);
  await next.click();
  await page.getByLabel("City").fill("Frisco");
  await page.getByLabel("State").selectOption("TX");
  await page.getByLabel("ZIP code").fill(randomZip());
  await next.click();
  const picker = page
    .getByRole("combobox", { name: /Type of business/ })
    .and(page.locator("input"));
  await picker.fill("hvac");
  await page
    .getByRole("option", { name: "HVAC contractor", exact: true })
    .click();
  await next.click();
  await page.getByRole("button", { name: "Request my report" }).click();
}

async function signIn(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await resetSignInLimits();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
}

test.describe("signed-in app (S6)", () => {
  test.afterAll(resetLandingLimits);

  test("overview, My reports and the report page show the same report and status", async ({
    page,
  }) => {
    await customerWithReport(page);
    await expect(
      page.getByRole("navigation", { name: "Account" }),
    ).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Report summary" }).getByText(BUSINESS),
    ).toBeVisible();

    await page.getByRole("link", { name: "Overview" }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Your latest report" }),
    ).toBeVisible();
    // Scoped to the visible main: the router keeps the previous page hidden in the DOM.
    await expect(
      page.getByRole("main").getByText(BUSINESS, { exact: true }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole("link", { name: "My reports" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "My reports" }),
    ).toBeVisible();
    await expect(page.getByRole("main").getByText("Free report")).toBeVisible();
    await expect(
      page.getByRole("link", { name: `View: ${BUSINESS}` }),
    ).toBeVisible();
    // No full report bought: no full-report row.
    await expect(
      page.getByRole("main").getByText("Full report", { exact: true }),
    ).toHaveCount(0);
    await expectNoSeriousA11yViolations(page);
  });

  test("an email link signs nobody in, and brings the owner back to the report (AC-016, AC-023)", async ({
    page,
    browser,
  }) => {
    const { email, reportUrl } = await customerWithReport(page);
    const path = new URL(reportUrl).pathname;

    // A fresh browser (another device) opening the report link must sign in first...
    const other = await browser.newContext();
    const fresh = await other.newPage();
    await fresh.goto(path);
    await expect(fresh).toHaveURL(/\/sign-in\?next=%2Faccount%2Freports%2F/);
    await signIn(fresh, email);
    // ...and lands on that exact report, with the same library.
    await expect(fresh).toHaveURL(new RegExp(`${path}$`), { timeout: 30_000 });
    await fresh.goto("/account/reports");
    await expect(
      fresh.getByRole("link", { name: `View: ${BUSINESS}` }),
    ).toBeVisible();
    await other.close();
  });

  test("listings: saved per business, links must be https", async ({
    page,
  }) => {
    await customerWithReport(page);
    const card = page.locator("#listings");
    await expect(
      card.getByRole("heading", { name: "Your other listings" }),
    ).toBeVisible();
    const bing = card.getByRole("group", { name: "Bing Places" });
    await bing.getByLabel("Not listed").check();
    const fb = card.getByRole("group", { name: "Facebook" });
    await fb.getByLabel("Listed", { exact: true }).check();
    await fb.getByLabel("Link (optional)").fill("http://facebook.com/example");
    await card.getByRole("button", { name: "Save listings" }).click();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Check the links for Facebook" }),
    ).toBeVisible();

    const fb2 = page
      .locator("#listings")
      .getByRole("group", { name: "Facebook" });
    await fb2.getByLabel("Listed", { exact: true }).check();
    await fb2
      .getByLabel("Link (optional)")
      .fill("https://facebook.com/example");
    await page
      .locator("#listings")
      .getByRole("group", { name: "Bing Places" })
      .getByLabel("Not listed")
      .check();
    await page.getByRole("button", { name: "Save listings" }).click();
    await expect(
      page.getByText("Saved. Your next full report will use these."),
    ).toBeVisible();
    // Saved answers come back on the next visit.
    await page.reload();
    await expect(
      page
        .locator("#listings")
        .getByRole("group", { name: "Bing Places" })
        .getByLabel("Not listed"),
    ).toBeChecked();
    await expect(
      page
        .locator("#listings")
        .getByRole("group", { name: "Facebook" })
        .getByLabel("Link (optional)"),
    ).toHaveValue("https://facebook.com/example");
    await expectNoSeriousA11yViolations(page);
  });

  test("Start a new report goes straight to the calculator", async ({
    page,
  }) => {
    await customerWithReport(page);
    await page.goto("/account");
    await page.getByRole("button", { name: "Start a new report" }).click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Tell us about your business",
      }),
    ).toBeVisible();
  });

  test("settings: email language, then sign out on all devices", async ({
    page,
  }) => {
    const { email } = await customerWithReport(page);
    await page.goto("/account/settings");
    await expect(page.getByText(email)).toBeVisible();
    await page.getByLabel("Español").check();
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await expect(page.getByLabel("Español")).toBeChecked();
    await expectNoSeriousA11yViolations(page);

    await page.getByRole("button", { name: "Sign out on all devices" }).click();
    await expect(page.getByText("You're signed out.")).toBeVisible();
    await page.goto("/account/reports");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Faccount%2Freports$/);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("My reports and Settings render fully on the server", async ({
      page,
    }) => {
      await page.goto("/sign-in");
      await signIn(page, `e2e-s6-nojs-${randomUUID()}@example.test`);
      await page.goto("/account/reports");
      await expect(page.getByText("No reports yet.")).toBeVisible();
      await page.goto("/account/settings");
      await expect(
        page.getByRole("button", { name: "Sign out on all devices" }),
      ).toBeVisible();
    });
  });
});
