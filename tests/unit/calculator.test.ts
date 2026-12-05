import { describe, expect, it } from "vitest";
import en from "@/content/messages/en.json";
import es from "@/content/messages/es.json";
import {
  CALCULATOR_ERROR_CODES,
  calculatorSubmissionSchema,
  locationStepSchema,
  normalizeWebsite,
  parseServiceArea,
  serviceStepSchema,
} from "@/contracts/calculator";
import { US_STATES } from "@/contracts/us-states";
import {
  firstIncompleteStep,
  nextStep,
  previousStep,
  resolveStep,
  stepStates,
} from "@/domain/intake/calculator";
import { toBusinessProperties } from "@/integrations/hubspot/contact-properties";

const COMPLETE = {
  businessName: "Example Plumbing",
  city: "Plano",
  region: "TX",
  postalCode: "75024",
  category: "plumbing",
};

describe("calculator fields", () => {
  it.each([
    ["example.com", "https://example.com"],
    ["WWW.Example.com/", "https://www.example.com"],
    ["http://example.com/about/", "https://example.com/about"],
    ["https://sub.example.co.uk/a", "https://sub.example.co.uk/a"],
  ])("normalizes website %s", (input, expected) => {
    expect(normalizeWebsite(input)).toBe(expected);
  });

  it.each([
    "not a website",
    "localhost",
    "ftp://example.com",
    "javascript:alert(1)",
    "https://user:pw@example.com",
    "https://example.com:8080",
    "x".repeat(201),
  ])("rejects website %s", (input) => {
    expect(normalizeWebsite(input)).toBeNull();
  });

  it("splits, trims and de-duplicates the service area", () => {
    expect(parseServiceArea(" Plano,  frisco ;Plano\n75034,, ")).toEqual([
      "Plano",
      "frisco",
      "75034",
    ]);
  });

  it("limits the service area to 5 entries", () => {
    const r = serviceStepSchema.safeParse({
      category: "hvac",
      serviceArea: "a, b, c, d, e, f",
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe("service_area_too_many");
  });

  it("checks state codes and ZIP format", () => {
    expect(
      locationStepSchema.safeParse({
        city: "X",
        region: "TX",
        postalCode: "75024-1234",
      }).success,
    ).toBe(true);
    const bad = locationStepSchema.safeParse({
      city: "X",
      region: "tx",
      postalCode: "7502",
    });
    expect(bad.error?.issues.map((i) => i.message).sort()).toEqual([
      "postal_code_invalid",
      "region_required",
    ]);
    expect(US_STATES).toHaveLength(51);
  });

  it("accepts a complete submission and treats blank optional fields as absent", () => {
    const r = calculatorSubmissionSchema.parse({
      ...COMPLETE,
      website: "  ",
      streetAddress: "",
      serviceArea: "",
    });
    expect(r).toMatchObject({
      website: undefined,
      streetAddress: undefined,
      serviceArea: [],
    });
  });

  it("has a message for every error code in both languages", () => {
    for (const catalog of [en, es])
      for (const code of CALCULATOR_ERROR_CODES)
        expect(catalog.calculator.errors[code]).toBeTruthy();
  });
});

describe("calculator steps", () => {
  it("moves forward and back within bounds", () => {
    expect(nextStep("business")).toBe("location");
    expect(nextStep("review")).toBe("review");
    expect(previousStep("location")).toBe("business");
    expect(previousStep("business")).toBe("business");
  });

  it("never lets a request skip past the first incomplete step", () => {
    expect(firstIncompleteStep({})).toBe("business");
    const partial = { businessName: "Example Plumbing" };
    expect(resolveStep("review", "business", partial)).toBe("location");
    expect(resolveStep("business", "location", partial)).toBe("business");
    expect(resolveStep(null, "service", partial)).toBe("location");
    const full = { ...COMPLETE };
    expect(firstIncompleteStep(full)).toBe("review");
    expect(resolveStep("review", "business", full)).toBe("review");
  });

  it("uses the landing category when the service step has not been saved", () => {
    const draft = {
      businessName: "Example Plumbing",
      city: "Plano",
      region: "TX",
      postalCode: "75024",
      categorySlug: "plumbing",
    };
    expect(firstIncompleteStep(draft)).toBe("review");
  });

  it("marks done, current and upcoming steps", () => {
    expect(
      stepStates("location", { businessName: "Example Plumbing" }).map(
        (s) => s.state,
      ),
    ).toEqual(["done", "current", "upcoming", "upcoming"]);
  });
});

describe("HubSpot business properties", () => {
  it("maps name, city and state to the ll_* properties", () => {
    expect(
      toBusinessProperties("lead-1", {
        name: "Example Plumbing",
        city: "Plano",
        region: "TX",
      }),
    ).toEqual({
      ll_lead_id: "lead-1",
      ll_business_name: "Example Plumbing",
      ll_city: "Plano",
      ll_state: "TX",
    });
  });
});
