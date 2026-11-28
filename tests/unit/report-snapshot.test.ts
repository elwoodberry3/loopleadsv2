import { describe, expect, it } from "vitest";
import {
  metric,
  reportSnapshotSchemaV1,
} from "../../src/contracts/report-snapshot";
import { z } from "zod";
import { desotoHvacRaw, desotoHvacSnapshot } from "../fixtures/desoto-hvac";

const countMetric = metric(z.int().min(0));
const base = { source: "test", observedAt: "2026-11-26T00:00:00Z" };

describe("report snapshot v1", () => {
  it("validates the DeSoto HVAC fixture", () => {
    const result = reportSnapshotSchemaV1.safeParse(desotoHvacRaw);
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
    expect(desotoHvacSnapshot.schemaVersion).toBe(1);
    expect(desotoHvacSnapshot.dataMode).toBe("fixture");
  });

  it("keeps an unavailable metric null with its reason after parsing", () => {
    const { reviewAnalysis } = desotoHvacSnapshot;
    expect(reviewAnalysis.value).toBeNull();
    expect(reviewAnalysis.evidence).toBe("UNAVAILABLE");
    expect(reviewAnalysis.unavailableReason).toEqual(expect.any(String));
  });

  it("accepts null with UNAVAILABLE and a reason, and keeps it null", () => {
    const parsed = countMetric.parse({
      ...base,
      value: null,
      evidence: "UNAVAILABLE",
      unavailableReason: "Provider request failed",
    });
    expect(parsed.value).toBeNull();
    expect(parsed.unavailableReason).toBe("Provider request failed");
  });

  it("rejects null without a reason", () => {
    expect(
      countMetric.safeParse({ ...base, value: null, evidence: "UNAVAILABLE" })
        .success,
    ).toBe(false);
  });

  it("rejects null presented as an observation", () => {
    expect(
      countMetric.safeParse({
        ...base,
        value: null,
        evidence: "OBSERVED",
        unavailableReason: "x",
      }).success,
    ).toBe(false);
  });

  it("rejects 0 standing in for an unavailable value", () => {
    expect(
      countMetric.safeParse({
        ...base,
        value: 0,
        evidence: "UNAVAILABLE",
        unavailableReason: "x",
      }).success,
    ).toBe(false);
  });

  it("accepts an observed 0 (measured, not mentioned)", () => {
    expect(
      countMetric.parse({ ...base, value: 0, evidence: "OBSERVED" }).value,
    ).toBe(0);
  });

  it("rejects unknown keys anywhere in the snapshot", () => {
    const tampered = structuredClone(desotoHvacRaw) as Record<string, unknown>;
    (tampered.subject as Record<string, unknown>).ownerPhone = "x";
    expect(reportSnapshotSchemaV1.safeParse(tampered).success).toBe(false);
  });

  it("rejects more than three gaps", () => {
    const tampered = structuredClone(desotoHvacSnapshot);
    const first = tampered.gaps[0]!;
    tampered.gaps.push({ ...first, id: "extra-gap" });
    expect(reportSnapshotSchemaV1.safeParse(tampered).success).toBe(false);
  });
});
