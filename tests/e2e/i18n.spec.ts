import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./support/a11y";
import { categoryCombobox } from "./support/picker";

// LL-CR-2026-001 F1 (ADR-0005): the Spanish journey up to lead creation.
const HUMAN_DELAY_MS = 2_200;
const uniqueEmail = () => `e2e-es-${randomUUID()}@example.test`;

async function fillAndSubmitEs(page: Page, email: string) {
  await page.getByLabel("Correo electrónico").fill(email);
  await page.waitForTimeout(HUMAN_DELAY_MS);
  await page
    .getByRole("button", { name: "Solicitar mi informe gratis" })
    .click();
}

test.describe("Spanish landing", () => {
  test("serves Spanish at /es with lang, hreflang and the switcher", async ({
    page,
  }) => {
    await page.goto("/es/free-report");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Vea cómo aparece su negocio",
    );
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveCount(1);
    const nav = page.getByRole("navigation", { name: "Idioma" });
    await expect(nav.getByRole("link", { name: "Español" })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  for (const width of [360, 768, 1280]) {
    test(`at ${width}px the language switcher is visible without scrolling and nothing overflows`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/es");
      const switcher = page.getByRole("navigation", { name: "Idioma" });
      await expect(switcher).toBeInViewport();
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }

  test("a Spanish browser is sent from / to /es, keeping campaign parameters", async ({
    browser,
  }) => {
    const context = await browser.newContext({ locale: "es-MX" });
    const page = await context.newPage();
    await page.goto("/?utm_source=yard_sign&utm_campaign=north-dfw");
    await expect(page).toHaveURL(
      /\/es\?utm_source=yard_sign&utm_campaign=north-dfw$/,
    );
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await context.close();
  });

  test("submits in Spanish and lands on /es/check, with Spanish errors first", async ({
    page,
  }) => {
    await page.goto("/es/free-report");
    await fillAndSubmitEs(page, "no-es-un-correo");
    await expect(
      page.getByText(/Escriba un correo electrónico válido/),
    ).toBeVisible();

    // Google's category names are English (US list) in both languages.
    await categoryCombobox(page, /Tipo de negocio/).fill("plumber");
    await page.getByRole("option", { name: "Plumber", exact: true }).click();
    await fillAndSubmitEs(page, uniqueEmail());
    await expect(page).toHaveURL(/\/es\/check$/);
    await expect(
      page.getByRole("heading", { name: "Cuéntenos sobre su negocio" }),
    ).toBeVisible();
  });

  test("switching language mid-journey keeps the request (E2E-016)", async ({
    page,
  }) => {
    await page.goto("/free-report");
    await page.getByLabel("Email").fill(uniqueEmail());
    await page.waitForTimeout(HUMAN_DELAY_MS);
    await page.getByRole("button", { name: "Request my free report" }).click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(
      page.getByRole("heading", { name: "Tell us about your business" }),
    ).toBeVisible();

    await page
      .getByRole("navigation", { name: "Language" })
      .getByRole("link", { name: "Español" })
      .click();
    await expect(page).toHaveURL(/\/es\/check$/);
    await expect(
      page.getByRole("heading", { name: "Cuéntenos sobre su negocio" }),
    ).toBeVisible();

    await page
      .getByRole("navigation", { name: "Idioma" })
      .getByRole("link", { name: "English" })
      .click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(page).not.toHaveURL(/\/es\//);
    await expect(
      page.getByRole("heading", { name: "Tell us about your business" }),
    ).toBeVisible();

    // The explicit choice is remembered: the home page now stays English.
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("Spanish pages have no serious or critical axe violations", async ({
    page,
  }) => {
    await page.goto("/es");
    await expectNoSeriousA11yViolations(page);
    await page.goto("/es/privacy");
    await expect(
      page.getByRole("heading", { name: "Aviso de privacidad" }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.goto("/es/check");
    await expect(
      page.getByRole("heading", { name: "No encontramos su solicitud" }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test("unknown Spanish paths show a Spanish 404", async ({ page }) => {
    const response = await page.goto("/es/no-existe");
    expect(response?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "Página no encontrada" }),
    ).toBeVisible();
  });
});

test.describe("Spanish with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("posts as a plain form and reaches /es/check", async ({ page }) => {
    await page.goto("/es/free-report");
    await page.getByLabel(/Tipo de negocio/).fill("Roofing contractor");
    await fillAndSubmitEs(page, uniqueEmail());
    await expect(page).toHaveURL(/\/es\/check$/);
    await expect(
      page.getByRole("heading", { name: "Cuéntenos sobre su negocio" }),
    ).toBeVisible();
  });
});
