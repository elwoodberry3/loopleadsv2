import { describe, expect, it } from "vitest";
import {
  CONSENT_COOKIE,
  CONSENT_MAX_AGE,
  consentFromCookieHeader,
  parseConsent,
  serializeConsent,
} from "@/contracts/consent";
import { PARENT_COMPANY, SOCIAL_LINKS } from "@/contracts/brand";

describe("cookie consent (LL-CR-2026-1225-001)", () => {
  it("stores only the choice and the day it was made", () => {
    const v = serializeConsent("granted", new Date("2026-12-25T18:30:00Z"));
    expect(v).toBe("granted.2026-12-25");
    expect(parseConsent(v)).toEqual({ choice: "granted", at: "2026-12-25" });
    expect(parseConsent("denied.2026-01-02")?.choice).toBe("denied");
  });

  it("ignores anything that is not a recorded choice", () => {
    for (const v of [undefined, null, "", "yes", "granted", "granted.today"])
      expect(parseConsent(v)).toBeNull();
  });

  it("reads the choice from a cookie header among other cookies", () => {
    const header = `NEXT_LOCALE=es; ${CONSENT_COOKIE}=denied.2026-12-25; ll_session=abc`;
    expect(consentFromCookieHeader(header)?.choice).toBe("denied");
    expect(consentFromCookieHeader("NEXT_LOCALE=es")).toBeNull();
  });

  it("keeps the choice for twelve months", () => {
    expect(CONSENT_MAX_AGE).toBe(365 * 24 * 60 * 60);
  });
});

describe("parent company footer details", () => {
  it("links Adbyrd's social profiles over https and a dialable phone", () => {
    expect(SOCIAL_LINKS.map((s) => s.key)).toEqual([
      "instagram",
      "facebook",
      "linkedin",
      "youtube",
      "tiktok",
    ]);
    for (const s of SOCIAL_LINKS) expect(s.href).toMatch(/^https:\/\//);
    expect(PARENT_COMPANY.phoneHref).toBe("tel:+18887121694");
  });
});
