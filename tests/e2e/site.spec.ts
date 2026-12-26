import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { expectNoSeriousA11yViolations } from "./support/a11y";
import { e2eAdminUrl } from "./support/env";
import { resetLandingLimits, resetSignInLimits } from "./support/limits";

const HUMAN_DELAY_MS = 2_200;
const randomZip = () => String(10000 + Math.floor(Math.random() * 89999));

const PAGES = [
  ["/", "Find out whether AI assistants recommend your business"],
  ["/product", "Measure how AI assistants and Google present your business."],
  ["/product/free-report", "Free Local Visibility Report"],
  ["/product/full-report", "Full AI Visibility Report"],
  ["/pricing", "Simple, one-time pricing"],
  ["/enterprise", "Have our team act on what the reports find."],
  ["/about", "We measure what AI tells your customers."],
  ["/media-kit", "Media kit"],
  ["/contact", "Contact us"],
  ["/legal", "Legal and compliance"],
  ["/legal/terms", "Terms of service"],
  ["/legal/refunds", "Refund policy"],
  ["/legal/acceptable-use", "Acceptable use"],
] as const;

async function noSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

test.describe("public website (S7)", () => {
  test("every page renders with its heading, the main navigation and the footer", async ({
    page,
  }) => {
    for (const [path, heading] of PAGES) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      await expect(
        page.getByRole("heading", { level: 1, name: heading }),
      ).toBeVisible();
      await expect(
        page.getByRole("navigation", { name: "Main" }),
      ).toBeVisible();
      await expect(page.getByRole("contentinfo")).toBeVisible();
    }
  });

  test("pages have no serious or critical axe violations and fit a 360px screen", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const path of [
      "/",
      "/pricing",
      "/media-kit",
      "/legal/terms",
      "/register",
    ]) {
      await page.goto(path);
      await noSidewaysScroll(page);
      await expectNoSeriousA11yViolations(page);
    }
  });

  test("shows no proof section while there are no real partners, figures or backers", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "In beta with" }),
    ).toHaveCount(0);
    // Approved legal pages carry no draft notice.
    await page.goto("/legal/terms");
    await expect(page.getByText("under legal review")).toHaveCount(0);
  });

  test("Spanish website pages are in Spanish", async ({ page }) => {
    await page.goto("/es/pricing");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Precios simples, de pago único",
      }),
    ).toBeVisible();
  });

  test("website sign-up: account first, then the calculator, then the report, tagged 'website' (DEC-003, FR-ACQ)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await resetLandingLimits();
    await resetSignInLimits();
    await page.goto("/pricing?utm_source=newsletter&utm_campaign=dec");
    await page
      .getByRole("link", { name: "Get my free report" })
      .first()
      .click();
    await expect(page).toHaveURL(/\/register$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "Create your free account" }),
    ).toBeVisible();

    await page
      .getByRole("textbox", { name: "Email" })
      .fill(`e2e-site-${randomUUID()}@example.test`);
    await page.waitForTimeout(HUMAN_DELAY_MS);
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(
      page.getByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    await page.getByLabel("6-digit code").fill("000000");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Signed in before the report exists; the calculator comes next.
    await expect(page).toHaveURL(/\/check$/);
    const next = page.getByRole("button", { name: "Next", exact: true });
    await page.getByLabel("Business name").fill("Website Heating & Air");
    await next.click();
    await page.getByLabel("City").fill("Frisco");
    await page.getByLabel("State").selectOption("TX");
    await page.getByLabel("ZIP code").fill(randomZip());
    await next.click();
    await page
      .getByRole("combobox", { name: /Type of business/ })
      .and(page.locator("input"))
      .fill("hvac");
    await page
      .getByRole("option", { name: "HVAC contractor", exact: true })
      .click();
    await next.click();
    await page.getByRole("button", { name: "Request my report" }).click();
    await expect(page).toHaveURL(/\/account\/reports\/[0-9a-f-]{36}$/, {
      timeout: 30_000,
    });
    const reportId = page.url().split("/").at(-1)!;

    const sql = postgres(e2eAdminUrl(), { max: 1, onnotice: () => {} });
    try {
      const [row] = await sql<
        { channel: string; source: string | null }[]
      >`select acquisition_channel as channel,
          acquisition->'first'->>'utmSource' as source
        from app.report_request where id = ${reportId}`;
      expect(row).toEqual({ channel: "website", source: "newsletter" });
    } finally {
      await sql.end();
    }

    // Signed in, the register page offers a new report instead of the form.
    await page.goto("/register");
    await expect(
      page.getByRole("button", { name: "Start a new report" }),
    ).toBeVisible();
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("the home page and pricing render fully on the server", async ({
      page,
    }) => {
      await page.goto("/");
      await expect(
        page.getByRole("link", { name: "Get my free report" }).first(),
      ).toBeVisible();
      await page.goto("/pricing");
      await expect(page.getByText("$79.99").first()).toBeVisible();
    });
  });
});
