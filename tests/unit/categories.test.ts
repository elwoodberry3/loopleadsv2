import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  categoryName,
  isKnownCategory,
  resolveCategoryInput,
  searchCategories,
} from "@/contracts/category-catalog";
import { INTERIM_CATEGORIES } from "@/contracts/categories";
import { GBP_CATEGORIES } from "@/contracts/gbp-categories";
import { neutralBaselineQuestion } from "@/domain/baseline/build";
import { buildDeepQuestions, coreServices } from "@/domain/deep/questions";
import {
  TUNED_ALIAS_IDS,
  tradeNoun,
  tunedCategory,
} from "@/domain/report/trade";

describe("Google category catalogue (LL-CR-2026-1226-001)", () => {
  it("holds the owner's 4,032-row list exactly, ids unique", () => {
    const csv = readFileSync(
      "db/seed/gbp-categories-us-en-2026-12-25.csv",
      "utf8",
    )
      .trim()
      .split(/\r?\n/)
      .slice(1);
    expect(GBP_CATEGORIES).toHaveLength(csv.length);
    expect(GBP_CATEGORIES).toHaveLength(4032);
    expect(new Set(GBP_CATEGORIES.map(([id]) => id)).size).toBe(4032);
    for (const [id] of GBP_CATEGORIES) expect(id).toMatch(/^gcid:[a-z0-9_]+$/);
  });

  it("knows the owner's five example businesses' categories", () => {
    for (const name of [
      "Software company",
      "Funeral home",
      "Drinking water fountain",
      "Coffee wholesaler",
      "Tour operator",
    ])
      expect(resolveCategoryInput(name)).toMatchObject({ ok: true });
    expect(categoryName("gcid:funeral_home")).toBe("Funeral home");
  });

  it("matches anywhere in a name, best matches first", () => {
    const food = searchCategories("food").map((c) => c.name);
    expect(food).toContain("Fast food restaurant");
    expect(food.length).toBeLessThanOrEqual(20);
    expect(searchCategories("plumber")[0]?.name).toBe("Plumber");
    expect(searchCategories("FUNERAL").map((c) => c.name)).toContain(
      "Funeral home",
    );
    expect(searchCategories("  ")).toEqual([]);
  });

  it("accepts ids and exact names, and suggests close names otherwise", () => {
    expect(resolveCategoryInput("gcid:plumber")).toEqual({
      ok: true,
      id: "gcid:plumber",
    });
    expect(resolveCategoryInput("  tour OPERATOR ")).toEqual({
      ok: true,
      id: "gcid:tour_operator",
    });
    expect(resolveCategoryInput("hvac")).toEqual({ ok: true, id: "hvac" });
    const near = resolveCategoryInput("funeral parlour");
    expect(near.ok).toBe(false);
    if (!near.ok) expect(near.suggestions).toContain("Funeral home");
    expect(resolveCategoryInput("spaceships zzz")).toMatchObject({ ok: false });
    expect(isKnownCategory("gcid:not_a_category")).toBe(false);
  });
});

describe("report wording for any category (C4)", () => {
  it("maps Google ids of the tuned trades to existing ids only", () => {
    const interim = new Set<string>(INTERIM_CATEGORIES.map((c) => c.slug));
    for (const id of TUNED_ALIAS_IDS) {
      expect(categoryName(id), id).not.toBeNull();
      expect(interim.has(tunedCategory(id)!), id).toBe(true);
    }
    expect(tunedCategory("gcid:plumber")).toBe("plumbing");
    expect(tunedCategory("gcid:funeral_home")).toBeNull();
    expect(tradeNoun("gcid:electrician", "electrical").many).toBe(
      "electricians",
    );
  });

  it("keeps tuned questions for a Google plumber, emergency ones included", () => {
    const q = buildDeepQuestions({
      categorySlug: "gcid:plumber",
      service: "plumbing",
      city: "Frisco",
      region: "TX",
      serviceCities: [],
    });
    expect(q.some((x) => x.style === "emergency")).toBe(true);
    expect(q.map((x) => x.text)).toContain(
      "What are the top-rated plumbers in Frisco, TX?",
    );
  });

  it("asks neutral, singular questions with no emergency style for other categories", () => {
    const q = buildDeepQuestions({
      categorySlug: "gcid:funeral_home",
      service: "funeral home",
      city: "Kalamazoo",
      region: "MI",
      serviceCities: ["Portage"],
    });
    expect(q.length).toBeGreaterThanOrEqual(30);
    expect(q.some((x) => x.style === "emergency")).toBe(false);
    expect(q[0]?.text).toBe("Who is the best funeral home in Kalamazoo, MI?");
    expect(q.map((x) => x.text).join(" ")).not.toMatch(
      /funeral homes|companies|repair|24\/7/,
    );
    expect(new Set(q.map((x) => x.id)).size).toBe(q.length);
    expect(coreServices("gcid:funeral_home", "funeral home")).toEqual([
      "funeral home",
    ]);
    expect(
      neutralBaselineQuestion("software company", "Grand Rapids", "MI"),
    ).toBe(
      "Which software company would you recommend in Grand Rapids, MI? Please name specific local businesses.",
    );
  });
});
