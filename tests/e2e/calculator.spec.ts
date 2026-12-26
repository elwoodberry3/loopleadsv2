import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { expectNoSeriousA11yViolations } from "./support/a11y";
import { e2eAdminUrl } from "./support/env";
import { resetSignInLimits } from "./support/limits";

// The server drops landing submits faster than a person could type (see submit-lead.ts).
const HUMAN_DELAY_MS = 2_200;
const uniqueEmail = () => `e2e-calc-${randomUUID()}@example.test`;

async function startCalculator(page: Page, locale: "en" | "es" = "en") {
  const email = uniqueEmail();
  await page.goto(locale === "es" ? "/es/free-report" : "/free-report");
  await page
    .getByLabel(locale === "es" ? "Correo electrónico" : "Email")
    .fill(email);
  await page.waitForTimeout(HUMAN_DELAY_MS);
  await page
    .getByRole("button", {
      name:
        locale === "es"
          ? "Solicitar mi informe gratis"
          : "Request my free report",
    })
    .click();
  await expect(page).toHaveURL(locale === "es" ? /\/es\/check$/ : /\/check$/);
  return email;
}

const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
const next = (page: Page) =>
  page.getByRole("button", { name: "Next", exact: true });

async function fillBusiness(page: Page) {
  await expect(heading(page, "Tell us about your business")).toBeVisible();
  await page.getByLabel("Business name").fill("Example Heating & Air");
  await page.getByLabel(/Website/).fill("example-heating.test");
}

async function fillLocation(page: Page) {
  await expect(heading(page, "Where are you based?")).toBeVisible();
  await page.getByLabel("City").fill("Frisco");
  await page.getByLabel("State").selectOption("TX");
  await page.getByLabel("ZIP code").fill(randomZip());
}

async function chooseCategory(page: Page) {
  await expect(heading(page, "What you do and where")).toBeVisible();
  const picker = page
    .getByRole("combobox", { name: /Type of business/ })
    .and(page.locator("input"));
  await picker.fill("hvac");
  await page
    .getByRole("option", { name: "HVAC contractor", exact: true })
    .click();
  await page.getByLabel(/Other cities or ZIP codes/).fill("Plano, McKinney");
}

async function noSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

/** The results page, after the scan; the progress page reloads itself until then. */
/**
 * After the calculator: create the account with the code sent to the landing-form email
 * (test sign-in mode accepts 000000), then the report shows in the account.
 */
async function expectReport(page: Page) {
  await expect(
    page.getByRole("heading", {
      name: "Create your account to see your report",
    }),
  ).toBeVisible();
  await expect(
    page.getByText(/We'll send a 6-digit code to e•••@example\.test/),
  ).toBeVisible();
  await resetSignInLimits();
  await page.getByRole("button", { name: "Send my code" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Example Heating & Air: local visibility check",
    }),
  ).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/account\/reports\/[0-9a-f-]{36}$/);
}

/** A fresh ZIP per run keeps each submission a distinct business (monthly free limit). */
const randomZip = () => String(10000 + Math.floor(Math.random() * 89999));

test.describe("calculator", () => {
  for (const width of [360, 1280]) {
    test(`completes every step at ${width}px and creates one request`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const seen: string[] = [];
      page.on("request", (r) => seen.push(r.url()));
      const email = await startCalculator(page);

      await fillBusiness(page);
      await noSidewaysScroll(page);
      await next(page).click();
      await expect(page).toHaveURL(/\/check\?step=location$/);

      await fillLocation(page);
      await noSidewaysScroll(page);
      await next(page).click();

      await chooseCategory(page);
      await noSidewaysScroll(page);
      await next(page).click();

      await expect(heading(page, "Check your details")).toBeVisible();
      await expect(page.getByText("Example Heating & Air")).toBeVisible();
      await expect(page.getByText("https://example-heating.test")).toHaveCount(
        0,
      );
      await expect(page.getByText("Plano, McKinney")).toBeVisible();
      await expect(page.getByText(email)).toBeVisible();
      await noSidewaysScroll(page);
      await page.getByRole("button", { name: "Request my report" }).click();

      // Honest progress first, then the free baseline report (fixture data in e2e).
      await expectReport(page);
      await expect(page.getByText(/^Example data/)).toBeVisible();
      await expect(
        page.getByRole("heading", { name: "What the full report adds" }),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "Get the full report: $79.99" }),
      ).toBeVisible();
      await noSidewaysScroll(page);
      // Only the step ever appears in a URL; never the email or business details.
      for (const url of seen) {
        expect(url).not.toContain("example.test");
        expect(url).not.toContain("Example");
        expect(url).not.toContain("Frisco");
      }
    });
  }

  test("shows errors next to the fields and keeps what was typed", async ({
    page,
  }) => {
    await startCalculator(page);
    await next(page).click();
    await expect(page.getByText("Enter your business name.")).toBeVisible();
    await page.getByLabel("Business name").fill("Example Heating & Air");
    await page.getByLabel(/Website/).fill("not a website");
    await next(page).click();
    await expect(
      page.getByText(/Enter a website address, like yourbusiness.com/),
    ).toBeVisible();
    await expect(page.getByLabel("Business name")).toHaveValue(
      "Example Heating & Air",
    );
  });

  test("dropdowns keep their choice after a validation error", async ({
    page,
  }) => {
    await startCalculator(page);
    await fillBusiness(page);
    await next(page).click();
    await page.getByLabel("City").fill("Frisco");
    await page.getByLabel("State").selectOption("TX");
    await next(page).click();
    await expect(page.getByText("Enter a 5-digit ZIP code.")).toBeVisible();
    await expect(page.getByLabel("State")).toHaveValue("TX");
    await page.getByLabel("ZIP code").fill(randomZip());
    await next(page).click();

    await chooseCategory(page);
    await page.getByLabel(/Other cities or ZIP codes/).fill("a, b, c, d, e, f");
    await next(page).click();
    await expect(
      page.getByText("List up to 5 cities or ZIP codes."),
    ).toBeVisible();
    await expect(
      page
        .getByRole("combobox", { name: /Type of business/ })
        .and(page.locator("input")),
    ).toHaveValue(/HVAC/);
  });

  test("Back keeps unsaved input, and a later visit resumes at the saved step", async ({
    page,
  }) => {
    await startCalculator(page);
    await fillBusiness(page);
    await next(page).click();
    await expect(heading(page, "Where are you based?")).toBeVisible();
    await page.getByLabel("City").fill("Fris");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(heading(page, "Tell us about your business")).toBeVisible();
    await expect(page.getByLabel("Business name")).toHaveValue(
      "Example Heating & Air",
    );
    await next(page).click();
    await expect(page.getByLabel("City")).toHaveValue("Fris");

    await page.getByLabel("City").fill("Frisco");
    await page.getByRole("button", { name: "Save for later" }).click();
    await expect(page.getByText(/Saved. You can finish later/)).toBeVisible();

    // Coming back later (same device) resumes where the person stopped.
    await page.goto("/check");
    await expect(heading(page, "Where are you based?")).toBeVisible();
    await expect(page.getByLabel("City")).toHaveValue("Frisco");
    // And asking for review early shows the first step that needs input.
    await page.goto("/check?step=review");
    await expect(heading(page, "Where are you based?")).toBeVisible();
  });

  test("a double click on submit still creates one report request", async ({
    page,
  }) => {
    const email = await startCalculator(page);
    await fillBusiness(page);
    await next(page).click();
    await fillLocation(page);
    await next(page).click();
    await chooseCategory(page);
    await next(page).click();
    await page.getByRole("button", { name: "Request my report" }).dblclick();
    await expectReport(page);

    const sql = postgres(e2eAdminUrl(), { max: 1, onnotice: () => {} });
    try {
      const [row] = await sql<{ n: number }[]>`
        select count(*)::int as n from app.report_request r
        join app.lead l on l.organization_id = r.organization_id
        where l.email_normalized = ${email.toLowerCase()}`;
      expect(row?.n).toBe(1);
    } finally {
      await sql.end();
    }
  });

  test("every step has no serious or critical axe violations", async ({
    page,
  }) => {
    // Wait for each page's heading and title (metadata can arrive after the body).
    const settled = async (name: string) => {
      await expect(heading(page, name)).toBeVisible();
      await expect(page).toHaveTitle(/LoopLeads/);
      await expectNoSeriousA11yViolations(page);
    };
    await startCalculator(page);
    await settled("Tell us about your business");
    await next(page).click();
    await expect(page.getByText("Enter your business name.")).toBeVisible();
    await expectNoSeriousA11yViolations(page); // with errors shown
    await fillBusiness(page);
    await next(page).click();
    await settled("Where are you based?");
    await fillLocation(page);
    await next(page).click();
    await settled("What you do and where");
    await chooseCategory(page);
    await next(page).click();
    await settled("Check your details");
    await page.getByRole("button", { name: "Request my report" }).click();
    await expectReport(page);
    await expect(page).toHaveTitle(/LoopLeads/);
    await expectNoSeriousA11yViolations(page);
  });

  test("a report is visible only to its own account", async ({ page }) => {
    // Includes printing the PDF with a real headless browser.
    test.setTimeout(150_000);
    await startCalculator(page);
    await fillBusiness(page);
    await next(page).click();
    await fillLocation(page);
    await next(page).click();
    await chooseCategory(page);
    await next(page).click();
    await page.getByRole("button", { name: "Request my report" }).click();
    await expectReport(page);
    const reportUrl = page.url();

    // The PDF is printed in the background; the download appears once it is stored.
    await expect(async () => {
      await page.reload();
      await expect(
        page.getByRole("link", { name: "Download PDF" }),
      ).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 90_000, intervals: [2_000] });
    const pdfHref = await page
      .getByRole("link", { name: "Download PDF" })
      .getAttribute("href");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download PDF" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^LoopLeads-report-\d{4}-\d{2}-\d{2}\.pdf$/,
    );
    const bytes = await readFile((await download.path())!);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    // Tagged for screen readers, in the report's language.
    expect(bytes.includes("/StructTreeRoot")).toBe(true);
    expect(bytes.includes("/Lang (en)")).toBe(true);

    // My reports lists it, with the download.
    await page.goto("/account/reports");
    await expect(
      page.getByRole("link", { name: "View: Example Heating & Air" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Download PDF: Example Heating & Air" }),
    ).toBeVisible();

    // Someone else signs in: the same address is "not found" (AC-017).
    await page.goto("/account/settings");
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await page
      .getByLabel("Email")
      .fill(`e2e-other-${randomUUID()}@example.test`);
    await resetSignInLimits();
    await page.getByRole("button", { name: "Email me a code" }).click();
    await page.getByLabel("6-digit code").fill("000000");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeVisible();
    await page.goto(reportUrl);
    await expect(
      page.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();
    await expect(page.getByText("Example Heating & Air")).toHaveCount(0);
    // Nor can they download its PDF.
    const res = await page.request.get(pdfHref!, { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  });

  test("a paid deep report is built and shown in the account", async ({
    page,
  }) => {
    // Plans, answers about 360 example questions in short claims, then prints the PDF.
    test.setTimeout(240_000);
    await startCalculator(page);
    await fillBusiness(page);
    await next(page).click();
    await fillLocation(page);
    await next(page).click();
    await chooseCategory(page);
    await next(page).click();
    await page.getByRole("button", { name: "Request my report" }).click();
    await expectReport(page);
    const reportId = page.url().split("/").at(-1)!;

    // Stands in for a verified Stripe webhook, then the manual S4 start.
    const sql = postgres(e2eAdminUrl(), { max: 1, onnotice: () => {} });
    try {
      await sql`
        insert into app.purchase (organization_id, report_request_id, status,
          stripe_price_id, amount_cents, currency, paid_at)
        select organization_id, id, 'paid', 'price_test_deep', 7999, 'usd', now()
        from app.report_request where id = ${reportId}`;
      await sql`select app.start_deep_scan(${reportId}::uuid, 15)`;
    } finally {
      await sql.end();
    }

    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Building your full report" }),
    ).toBeVisible();
    await expect(async () => {
      await page.reload();
      await expect(
        page.getByRole("heading", {
          name: "Example Heating & Air: full AI visibility report",
        }),
      ).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 150_000, intervals: [3_000] });
    for (const name of [
      "Your action plan",
      "AI visibility by question style",
      "Who AI names instead",
      "Google standing",
      "Every question we asked",
    ])
      await expect(page.getByRole("heading", { name })).toBeVisible();
    await expect(page.getByText("Example data.").first()).toBeVisible();
    await expect(
      page.getByText("Example Competitor One").first(),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await expect(async () => {
      await page.reload();
      await expect(
        page.getByRole("link", { name: "Download full report PDF" }),
      ).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 60_000, intervals: [2_000] });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("link", { name: "Download full report PDF" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      /^LoopLeads-full-report-\d{4}-\d{2}-\d{2}\.pdf$/,
    );
    const bytes = await readFile((await download.path())!);
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  });

  test("works in Spanish", async ({ page }) => {
    await startCalculator(page, "es");
    await expect(heading(page, "Cuéntenos sobre su negocio")).toBeVisible();
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(
      page.getByText("Escriba el nombre de su negocio."),
    ).toBeVisible();
    await page.getByLabel("Nombre del negocio").fill("Ejemplo Plomería");
    await page.getByRole("button", { name: "Siguiente" }).click();
    await expect(heading(page, "¿Dónde está su negocio?")).toBeVisible();
    await expect(page).toHaveURL(/\/es\/check\?step=location$/);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe("calculator with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("every step posts as a plain form", async ({ page }) => {
    await page.goto("/free-report");
    await page.getByLabel("Email").fill(uniqueEmail());
    await page.getByLabel(/Type of business/).fill("Plumber");
    await page.waitForTimeout(HUMAN_DELAY_MS);
    await page.getByRole("button", { name: "Request my free report" }).click();

    await fillBusiness(page);
    await next(page).click();
    await fillLocation(page);
    await next(page).click();
    await expect(heading(page, "What you do and where")).toBeVisible();
    // Pre-filled from the landing page; the text box needs no JavaScript.
    await expect(page.getByLabel(/Type of business/)).toHaveValue("Plumber");
    await next(page).click();
    await expect(heading(page, "Check your details")).toBeVisible();
    await page.getByRole("button", { name: "Request my report" }).click();
    // The progress page refreshes itself (meta refresh), so no JavaScript is needed.
    await expectReport(page);
  });
});

test.describe("business type without JavaScript (LL-CR-2026-1226-001)", () => {
  test.use({ javaScriptEnabled: false });

  test("suggests Google's names when a typed type doesn't match", async ({
    page,
  }) => {
    await page.goto("/free-report");
    await page.getByLabel("Email").fill(uniqueEmail());
    await page.getByLabel(/Type of business/).fill("funeral parlour");
    await page.waitForTimeout(HUMAN_DELAY_MS);
    await page.getByRole("button", { name: "Request my free report" }).click();
    await expect(
      page.getByText(
        /We couldn't find that business type. Did you mean:.*Funeral home/,
      ),
    ).toBeVisible();
  });
});
