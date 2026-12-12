import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

// The print page and the PDF job are for the app itself, never for visitors (S3).
test.describe("report PDF internals", () => {
  test("the print page is not found without a print token", async ({
    page,
  }) => {
    const res = await page.goto(`/print/report-files/${randomUUID()}`);
    expect(res?.status()).toBe(404);
    await expect(
      page.getByRole("heading", { name: "Page not found" }),
    ).toBeVisible();
  });

  test("the PDF job route refuses unsigned calls", async ({ request }) => {
    const res = await request.post("/api/jobs/report-pdf", {
      data: { ids: [] },
      headers: { authorization: "Bearer forged" },
    });
    expect(res.status()).toBe(401);
  });

  test("a download link without sign-in goes to sign-in", async ({
    request,
  }) => {
    const res = await request.get(`/api/reports/${randomUUID()}/pdf`, {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(303);
    expect(res.headers().location).toMatch(
      /\/sign-in\?next=%2Faccount%2Freports%2F/,
    );
  });

  test("test storage refuses unsigned links", async ({ request }) => {
    const res = await request.get("/api/test-storage?t=forged");
    expect(res.status()).toBe(404);
  });
});
