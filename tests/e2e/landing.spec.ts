import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations } from "./support/a11y";
import { categoryCombobox } from "./support/picker";

// The server drops submits faster than a person could type (see submit-lead.ts).
const HUMAN_DELAY_MS = 2_200;
const uniqueEmail = () => `e2e-${randomUUID()}@example.test`;

const form = (page: Page) => page.locator("#get-report");
const video = (page: Page) => page.getByTestId("vsl-region");

async function fillAndSubmit(page: Page, email: string) {
  await page.getByLabel("Email").fill(email);
  await page.waitForTimeout(HUMAN_DELAY_MS);
  await page.getByRole("button", { name: "Request my free report" }).click();
}

test.describe("landing layout", () => {
  for (const width of [360, 768, 1280]) {
    test(`at ${width}px the form is visible, never covered by the video, with no sideways scroll`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/free-report");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(form(page)).toBeVisible();

      const f = (await form(page).boundingBox())!;
      const v = (await video(page).boundingBox())!;
      const overlap =
        f.x < v.x + v.width &&
        v.x < f.x + f.width &&
        f.y < v.y + v.height &&
        v.y < f.y + f.height;
      expect(overlap).toBe(false);
      if (width >= 1024)
        expect(v.x + v.width).toBeLessThanOrEqual(f.x); // video left of form
      else expect(f.y + f.height).toBeLessThanOrEqual(v.y); // form first on small screens

      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }
});

test.describe("landing form", () => {
  test("submits with JavaScript on and lands on /check without personal data anywhere", async ({
    page,
  }) => {
    const email = uniqueEmail();
    const seen: string[] = [];
    page.on("request", (r) => seen.push(r.url()));
    page.on("response", (r) => {
      const location = r.headers()["location"];
      if (location) seen.push(location);
    });
    // Keep every dataLayer push across navigations.
    await page.addInitScript(() => {
      const w = window as unknown as { dataLayer: unknown[] };
      const log = JSON.parse(
        sessionStorage.getItem("__dl") ?? "[]",
      ) as unknown[];
      w.dataLayer = [];
      w.dataLayer.push = (...items: unknown[]) => {
        log.push(...items);
        sessionStorage.setItem("__dl", JSON.stringify(log));
        return Array.prototype.push.apply(w.dataLayer, items);
      };
    });

    await page.goto("/free-report?utm_source=e2e&utm_campaign=launch");
    await categoryCombobox(page, /Type of business/).fill("hvac");
    await page
      .getByRole("option", { name: "HVAC contractor", exact: true })
      .click();
    await fillAndSubmit(page, email);
    await expect(page).toHaveURL(/\/check$/);
    await expect(
      page.getByRole("heading", { name: "Tell us about your business" }),
    ).toBeVisible();

    const events = JSON.parse(
      (await page.evaluate(() => sessionStorage.getItem("__dl"))) ?? "[]",
    ) as {
      event: string;
    }[];
    expect(events.map((e) => e.event)).toEqual(
      expect.arrayContaining(["lead_form_view", "lead_form_submit"]),
    );
    expect(events).toContainEqual({
      event: "lead_form_submit",
      locale: "en",
      category: "gcid:hvac_contractor",
    });

    const haystack = [...seen, JSON.stringify(events), page.url()]
      .join("\n")
      .toLowerCase();
    expect(haystack).not.toContain(email.toLowerCase());
    expect(haystack).not.toContain(encodeURIComponent(email).toLowerCase());
    expect(haystack).not.toContain("@example.test");
  });

  test("shows a server error for an invalid email and keeps what was typed", async ({
    page,
  }) => {
    await page.goto("/free-report");
    await fillAndSubmit(page, "not-an-email");
    const input = page.getByLabel("Email");
    await expect(page.getByText(/Enter a valid email address/)).toBeVisible();
    await expect(input).toHaveAttribute("aria-invalid", "true");
    await expect(input).toHaveValue("not-an-email");
  });

  test("marketing consent is unticked by default and there is no phone field", async ({
    page,
  }) => {
    await page.goto("/free-report");
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    await expect(
      page.locator('input[type="tel"], input[name*="phone" i]'),
    ).toHaveCount(0);
  });
});

test.describe("landing form with JavaScript off", () => {
  test.use({ javaScriptEnabled: false });

  test("posts as a plain form and reaches /check", async ({ page }) => {
    await page.goto("/free-report");
    // Without JavaScript the business type is a text box; the server matches the name.
    await page.getByLabel(/Type of business/).fill("Plumber");
    await fillAndSubmit(page, uniqueEmail());
    await expect(page).toHaveURL(/\/check$/);
    await expect(
      page.getByRole("heading", { name: "Tell us about your business" }),
    ).toBeVisible();
  });

  test("shows server-side validation errors", async ({ page }) => {
    await page.goto("/free-report");
    await fillAndSubmit(page, "nope");
    await expect(page.getByText(/Enter a valid email address/)).toBeVisible();
  });
});

test.describe("category picker", () => {
  test("is a searchable combobox that works with the keyboard alone", async ({
    page,
  }) => {
    await page.goto("/free-report");
    const combo = categoryCombobox(page, /Type of business/);
    await expect(combo).toBeVisible();
    await page.getByLabel("Email").focus();
    await page.keyboard.press("Tab");
    await expect(combo).toBeFocused();
    await expect(combo).toHaveAttribute("aria-expanded", "false");

    // Google's ~4,000 categories, searched anywhere in the name (LL-CR-2026-1226-001).
    await page.keyboard.type("funeral home");
    await expect(combo).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("option").first()).toHaveText("Funeral home");
    await page.keyboard.press("ArrowDown");
    await expect(combo).toHaveAttribute("aria-activedescendant", /opt-0$/);
    await page.keyboard.press("Enter");
    await expect(combo).toHaveValue("Funeral home");
    await expect(combo).toHaveAttribute("aria-expanded", "false");
    await expect(
      page.locator('input[type="hidden"][name="category"]'),
    ).toHaveValue("gcid:funeral_home");

    // Escape on a closed picker clears the choice (the field is optional).
    await page.keyboard.press("Escape");
    await expect(combo).toHaveValue("");
    await expect(
      page.locator('input[type="hidden"][name="category"]'),
    ).toHaveValue("");
  });
});

test.describe("video", () => {
  test("loads nothing until play, never autoplays, and has captions on", async ({
    page,
  }) => {
    const mediaRequests: string[] = [];
    await page.route("**/e2e-media/**", (route) => {
      mediaRequests.push(route.request().url());
      return route.fulfill({ status: 200, body: "" });
    });
    await page.goto("/free-report");
    await page.waitForLoadState("networkidle");
    expect(mediaRequests).toEqual([]);
    await expect(page.locator("video")).toHaveCount(0);

    await page.getByRole("button", { name: /Play video/ }).click();
    const player = page.locator("video");
    await expect(player).toHaveCount(1);
    await expect(player).toHaveAttribute("controls", "");
    const track = player.locator('track[kind="captions"]');
    await expect(track).toHaveAttribute("default", "");
    await expect(track).toHaveAttribute("srclang", "en");
  });
});

test.describe("accessibility", () => {
  test("landing has no serious or critical axe violations", async ({
    page,
  }) => {
    await page.goto("/free-report");
    await expectNoSeriousA11yViolations(page);
  });

  test("landing with an error state has no serious or critical axe violations", async ({
    page,
  }) => {
    await page.goto("/free-report");
    await fillAndSubmit(page, "nope");
    await expect(page.getByText(/Enter a valid email address/)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test("/check (with and without a session) and /privacy have no serious or critical axe violations", async ({
    page,
  }) => {
    await page.goto("/check");
    await expect(
      page.getByRole("heading", { name: "We couldn't find your request" }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.goto("/free-report");
    await fillAndSubmit(page, uniqueEmail());
    await expect(
      page.getByRole("heading", { name: "Tell us about your business" }),
    ).toBeVisible();
    await expectNoSeriousA11yViolations(page);

    await page.goto("/privacy");
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("turns off decorative animation", async ({ page }) => {
    await page.goto("/free-report");
    for (const selector of [".reveal", ".motion-rise"]) {
      const names = await page
        .locator(selector)
        .evaluateAll((els) =>
          els.map((el) => getComputedStyle(el).animationName),
        );
      expect(names.length).toBeGreaterThan(0);
      expect(new Set(names)).toEqual(new Set(["none"]));
    }
  });
});

test.describe("outbox cron route", () => {
  test("rejects a request without the cron secret", async ({ request }) => {
    const response = await request.get("/api/cron/outbox");
    expect(response.status()).toBe(401);
  });
});
