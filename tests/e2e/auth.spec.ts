import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./support/a11y";
import { resetSignInLimits } from "./support/limits";

const email = () => `e2e+${randomUUID().slice(0, 8)}@example.com`;

async function requestCode(page: Page, address: string) {
  await page.getByLabel("Email").fill(address);
  await resetSignInLimits();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
}

test.describe("sign-in (ADR-0010)", () => {
  test("a visitor signs up with a code, lands in the account and signs out", async ({
    page,
  }) => {
    const address = email();
    await page.goto("/account");
    // Not signed in: sent to sign-in, then back to the account.
    await expect(page).toHaveURL(
      /\/sign-in\?next=%2Faccount|\/sign-in\?next=\/account/,
    );
    await expect(
      page.getByRole("heading", { name: "Sign in or create your account" }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await requestCode(page, address);
    // The email never appears in the address bar.
    expect(page.url()).not.toContain("example.com");
    await expect(
      page.getByText(/We sent a 6-digit code to e•••@example\.com/),
    ).toBeVisible();

    await page.getByLabel("6-digit code").fill("123456");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText(/That code didn't work/)).toBeVisible();

    await page.getByLabel("6-digit code").fill("000000");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeVisible();
    await expect(page.getByText(address)).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    // Session cookies are httpOnly: no page script can read them.
    const cookies = await page.context().cookies();
    for (const name of ["ll_at", "ll_rt"]) {
      const c = cookies.find((x) => x.name === name);
      expect(c?.httpOnly, name).toBe(true);
    }
    expect(await page.evaluate(() => document.cookie)).not.toMatch(
      /ll_at|ll_rt/,
    );

    // Signing out lives in Settings (S6).
    await page.getByRole("link", { name: "Settings" }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByText("You're signed out.")).toBeVisible();
    await page.goto("/account");
    await expect(
      page.getByRole("heading", { name: "Sign in or create your account" }),
    ).toBeVisible();
  });

  test("an expired access token is renewed from the refresh token", async ({
    page,
  }) => {
    await page.goto("/sign-in");
    await requestCode(page, email());
    await page.getByLabel("6-digit code").fill("000000");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeVisible();
    await page.context().clearCookies({ name: "ll_at" });
    await page.goto("/account");
    await expect(
      page.getByRole("heading", { level: 1, name: "Your account" }),
    ).toBeVisible();
  });

  test.describe("without JavaScript, in Spanish", () => {
    test.use({ javaScriptEnabled: false });
    test("the whole sign-in works", async ({ page }) => {
      await page.goto("/es/sign-in");
      await page.getByLabel("Correo electrónico").fill(email());
      await page.getByRole("button", { name: "Enviarme un código" }).click();
      await expect(
        page.getByRole("heading", { name: "Revise su correo" }),
      ).toBeVisible();
      await page.getByLabel("Código de 6 dígitos").fill("000000");
      await page.getByRole("button", { name: "Iniciar sesión" }).click();
      await expect(
        page.getByRole("heading", { level: 1, name: "Su cuenta" }),
      ).toBeVisible();
      await expect(page).toHaveURL(/\/es\/account$/);
    });
  });
});
