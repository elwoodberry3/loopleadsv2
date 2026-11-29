import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Reads the real token values so the check cannot drift from tokens.css.
const css = readFileSync(
  new URL("../../src/styles/tokens.css", import.meta.url),
  "utf8",
);
const tokens = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [
    m[1]!,
    m[2]!.toLowerCase(),
  ]),
);

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(fg: string, bg: string) {
  const [a, b] = [luminance(tokens[fg]!), luminance(tokens[bg]!)].sort(
    (x, y) => y - x,
  );
  return (a! + 0.05) / (b! + 0.05);
}

// Every text/background pair used in the UI (AA body text needs 4.5:1).
const TEXT_PAIRS: [fg: string, bg: string][] = [
  ["navy-900", "orange-500"], // primary button
  ["navy-900", "orange-600"], // primary button hover
  ["navy-900", "neutral-0"],
  ["navy-900", "neutral-100"],
  ["navy-900", "orange-100"], // highlighted combobox option
  ["slate-500", "neutral-0"],
  ["slate-500", "neutral-100"],
  ["neutral-0", "navy-900"], // how-it-works cards
  ["orange-700", "orange-100"], // badge
  ["orange-700", "neutral-100"],
  ["bad-700", "neutral-0"],
  ["bad-700", "neutral-100"], // form error
  ["good-700", "neutral-0"], // "Request saved"
];

describe("design token contrast", () => {
  it("finds every token it checks", () => {
    for (const [fg, bg] of TEXT_PAIRS) {
      expect(tokens[fg], fg).toMatch(/^#/);
      expect(tokens[bg], bg).toMatch(/^#/);
    }
  });

  it.each(TEXT_PAIRS)("%s on %s meets WCAG AA (4.5:1)", (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it("white on orange-500 fails, which is why buttons use navy text", () => {
    expect(contrast("neutral-0", "orange-500")).toBeLessThan(4.5);
  });
});
