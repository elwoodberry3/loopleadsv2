import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReportPreviewPage from "../../src/app/dev/report-preview/page";
import { desotoHvacSnapshot } from "../fixtures/desoto-hvac";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/dev/report-preview", () => {
  it("renders final numbers and the example-data label as static HTML", () => {
    const html = renderToStaticMarkup(ReportPreviewPage());
    expect(html).toContain("Example data");
    expect(html).toContain(`${desotoHvacSnapshot.score.value.value} / 100`);
    const mentions = desotoHvacSnapshot.visibility.mentionFrequency.value!;
    expect(html).toContain(`${mentions.count} of ${mentions.total}`);
    expect(html).toContain(desotoHvacSnapshot.reviewAnalysis.unavailableReason);
    expect(html).not.toMatch(/<script/i);
  });

  it("contains no premium data in the HTML", () => {
    const html = renderToStaticMarkup(ReportPreviewPage());
    const { premium } = desotoHvacSnapshot;
    const secrets = [
      ...premium.competitorIdentities.map((c) => c.businessName),
      ...premium.additionalAnswers.map((a) => a.answerExcerpt),
      ...premium.lockedSignals.map((s) => s.label),
    ];
    for (const secret of secrets) {
      expect(html, secret).not.toContain(escapeHtml(secret));
      expect(html, secret).not.toContain(secret);
    }
  });

  it("returns 404 in production before touching data", () => {
    vi.stubEnv("NODE_ENV", "production");
    let error: unknown;
    try {
      ReportPreviewPage();
    } catch (e) {
      error = e;
    }
    expect((error as { digest?: string } | undefined)?.digest).toMatch(/404/);
  });
});

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}
