import { describe, expect, it } from "vitest";
import type { ReportSnapshot } from "../../src/contracts/report-snapshot";
import {
  toFreeProjection,
  toPremiumProjection,
} from "../../src/domain/report/project";
import { desotoHvacSnapshot } from "../fixtures/desoto-hvac";

/** Every key at any depth. */
function allKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, out));
  else if (value !== null && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      out.add(k);
      allKeys(v, out);
    }
  }
  return out;
}

/** Every string at any depth. */
function allStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => allStrings(v, out));
  else if (value !== null && typeof value === "object")
    Object.values(value).forEach((v) => allStrings(v, out));
  return out;
}

const { premium, ...freeSnapshot } = desotoHvacSnapshot;
// Keys that exist only in the premium section (e.g. competitorIdentities, lockedSignals).
const premiumOnlyKeys = [...allKeys({ premium })].filter(
  (k) => !allKeys(freeSnapshot).has(k),
);
// Premium text that must never reach a free viewer.
const premiumValues = [
  ...premium.competitorIdentities.map((c) => c.businessName),
  ...premium.additionalAnswers.flatMap((a) => [a.answerExcerpt, a.question]),
  ...premium.lockedSignals.flatMap((s) => [s.id, s.label]),
];

describe("toFreeProjection", () => {
  const free = toFreeProjection(desotoHvacSnapshot);

  it("has no premium section, not even an empty one", () => {
    expect(Object.keys(free)).not.toContain("premium");
    expect(premiumOnlyKeys).toEqual(
      expect.arrayContaining([
        "premium",
        "competitorIdentities",
        "additionalAnswers",
        "lockedSignals",
      ]),
    );
  });

  it("contains no premium key at any depth", () => {
    const keys = allKeys(free);
    for (const key of premiumOnlyKeys) expect(keys, key).not.toContain(key);
  });

  it("contains no competitor names, other answers or locked signals at any depth", () => {
    expect(premiumValues.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(free);
    const strings = allStrings(free);
    for (const secret of premiumValues) {
      expect(serialized, secret).not.toContain(secret);
      expect(
        strings.some((s) => s.includes(secret)),
        secret,
      ).toBe(false);
    }
  });

  it("keeps the subject's own data and anonymized labels", () => {
    expect(free.projection).toBe("free");
    expect(free.subject).toEqual(desotoHvacSnapshot.subject);
    expect(free.leaderboard).toEqual(desotoHvacSnapshot.leaderboard);
    expect(free.reviewAnalysis.value).toBeNull();
  });

  it("drops unknown top-level fields (allowlist, not denylist)", () => {
    const withExtra = {
      ...desotoHvacSnapshot,
      internalNotes: "secret",
    } as ReportSnapshot;
    expect(allKeys(toFreeProjection(withExtra))).not.toContain("internalNotes");
  });

  it("fails closed when a nested free section carries an unknown key", () => {
    const leaky = structuredClone(desotoHvacSnapshot);
    Object.assign(leaky.leaderboard[0]!, { businessName: "leak" });
    expect(() => toFreeProjection(leaky)).toThrow();
  });
});

describe("toPremiumProjection", () => {
  it("keeps every snapshot field", () => {
    const { projection, ...rest } = toPremiumProjection(desotoHvacSnapshot);
    expect(projection).toBe("premium");
    expect(rest).toEqual(desotoHvacSnapshot);
  });
});
