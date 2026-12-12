import { describe, expect, it } from "vitest";
import { parseReturnPath, reportPath } from "@/contracts/auth";
import { businessIdentity } from "@/domain/intake/business-identity";
import { reportReadyEmail } from "@/use-cases/accounts/emails";
import { siteOriginFromEnv } from "@/use-cases/checkout/urls";

describe("same business for the monthly free limit", () => {
  it("ignores case, punctuation, '&' and legal suffixes; keeps the 5-digit ZIP", () => {
    const a = businessIdentity("Acme Heating & Air, LLC", "75034-1234");
    expect(a).toBe("acme heating and air|75034");
    expect(businessIdentity("ACME heating and air", "75034")).toBe(a);
    expect(businessIdentity("Acmé Heating & Air Inc.", "75034")).toBe(a);
    expect(businessIdentity("Acme Heating & Air", "75035")).not.toBe(a);
    expect(businessIdentity("Acme Plumbing", "75034")).not.toBe(a);
  });
});

describe("return to a report after sign-in", () => {
  it("allows only well-formed report paths", () => {
    const id = "6a2b7c1e-1111-4222-8333-444455556666";
    expect(parseReturnPath(reportPath(id))).toBe(`/account/reports/${id}`);
    for (const bad of [
      "/account/reports/x",
      `/account/reports/${id}/../../x`,
      `//evil.com/account/reports/${id}`,
      `/account/reports/${id.toUpperCase()}`,
    ])
      expect(parseReturnPath(bad)).toBe("/account");
  });
});

describe("site origin for background emails", () => {
  it("uses the branch preview URL, the site URL in production, else localhost", () => {
    expect(
      siteOriginFromEnv({
        VERCEL_BRANCH_URL: "loopleads-git-x-loop-leads.vercel.app",
      }),
    ).toBe("https://loopleads-git-x-loop-leads.vercel.app");
    expect(
      siteOriginFromEnv({
        VERCEL_ENV: "production",
        NEXT_PUBLIC_SITE_URL: "https://loopleads.app",
      }),
    ).toBe("https://loopleads.app");
    expect(siteOriginFromEnv({ VERCEL_BRANCH_URL: "evil.example" })).toBe(
      "http://localhost:3000",
    );
  });
});

describe("report-ready email", () => {
  it("links to the report page (which asks for sign-in) in the customer's language", () => {
    const id = "6a2b7c1e-1111-4222-8333-444455556666";
    const en = reportReadyEmail(
      "en",
      "https://loopleads.app",
      id,
      "Acme <Air>",
    );
    expect(en.subject).toBe("Your LoopLeads report for Acme <Air> is ready");
    expect(en.html).toContain(
      `href="https://loopleads.app/account/reports/${id}"`,
    );
    expect(en.html).toContain("Acme &lt;Air&gt;");
    const es = reportReadyEmail("es", "https://loopleads.app", id, "Acme");
    expect(es.html).toContain(`/es/account/reports/${id}`);
    expect(es.subject).toContain("está listo");
  });
});
