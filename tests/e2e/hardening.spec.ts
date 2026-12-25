import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./support/a11y";
import { E2E_OWNER_EMAIL } from "./support/env";
import { resetSignInLimits } from "./support/limits";

async function signIn(page: Page, email: string, next = "/account") {
  await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByLabel("Email").fill(email);
  await resetSignInLimits();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill("000000");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`${next}$`));
}

test.describe("production hardening (S8)", () => {
  test("every page carries the security headers", async ({ request }) => {
    for (const path of ["/", "/pricing", "/sign-in"]) {
      const res = await request.get(path);
      const h = res.headers();
      expect(h["content-security-policy"], path).toContain(
        "frame-ancestors 'none'",
      );
      expect(h["x-content-type-options"]).toBe("nosniff");
      expect(h["x-frame-options"]).toBe("DENY");
      expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
      expect(h["x-powered-by"]).toBeUndefined();
    }
  });

  test("search engines are kept out of anything that isn't launched production", async ({
    request,
  }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toMatch(/Disallow: \/\s*$/m);
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).not.toContain("<url>");
    // Bots probe other sitemap names; those are "not found", never a server error.
    for (const path of ["/sitemap_index.xml", "/sitemap-index.xml"])
      expect((await request.get(path)).status(), path).toBe(404);
  });

  test("the Measures page is 'not found' for customers and open to the owner", async ({
    page,
  }) => {
    await signIn(page, `e2e-hard-${randomUUID()}@example.test`);
    const denied = await page.goto("/admin/measures");
    expect(denied?.status()).toBe(404);

    await page.context().clearCookies();
    await signIn(page, E2E_OWNER_EMAIL);
    await page.goto("/admin/measures?days=7");
    await expect(
      page.getByRole("heading", { level: 1, name: "Measures" }),
    ).toBeVisible();
    await expect(page.getByText("Account creation conversion")).toBeVisible();
    await expect(
      page.getByRole("rowheader", { name: "report.free.requested" }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "7 days" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expectNoSeriousA11yViolations(page);
  });

  test("cron routes need the cron secret", async ({ request }) => {
    const res = await request.get("/api/cron/retention");
    expect(res.status()).toBe(401);
    const ok = await request.get("/api/cron/retention", {
      headers: {
        authorization: "Bearer e2e-cron-secret-0123456789abcdef01234567",
      },
    });
    expect(ok.status()).toBe(200);
    expect(await ok.json()).toMatchObject({ applied: false });
  });
});
