# ADR-0009: Two-tier reports (free baseline, paid deep report)

Date: 2026-12-10. Status: **APPROVED** (owner, 2026-12-10). Replaces funnel decision O10
(2026-11-28: "full report generated once; payment unlocks the same snapshot").

## Context

Generating the full report for every lead puts the deep-scan cost on every free lead. The
measured spike (2026-12-10) puts one ChatGPT answer at about $0.045, and answers vary
between runs, so a credible deep report needs many questions asked several times. At a
5% free-to-paid conversion the old model would cost about $20–$50 per paying customer in
free reports alone. Strategy: Claude Doc "LoopLeads Development Strategy: Free Baseline +
Paid Deep Report" (2026-12-10).

## Decision

1. **Free baseline report** after the calculator: universal checklist (Google profile and
   reviews via Places, website and crawlability checks, website vs Google NAP match) plus
   one question each on ChatGPT and Gemini (API, one run). Cost ceiling **$1** per scan
   (about $0.20 expected).
2. **Paid deep report** ($79.99) generated **only after a verified Stripe webhook**:
   category-specific layer, competitor comparison via Places, about 40 questions × 3 runs ×
   2 assistants, query-style split, question appendix with cited sources, and a self-check
   of other listings (Bing, Apple, Facebook, BBB, Angi) labelled "you told us". Cost ceiling
   **$15** per scan (about $9.50 expected).
3. **Two immutable, versioned snapshots** (baseline, deep) instead of one snapshot with a free
   projection. The free page shows what the paid report adds, never locked real data.
4. **Ceilings are enforced per scan** by the job, which stops and marks the remainder
   "not measured" rather than exceeding the budget.
5. **Failed paid scan:** automatic retry; if the report cannot be delivered within 24 hours,
   a full refund through Stripe.
6. **Google Places API** is approved for matching and profile data for the business and its
   competitors (subject to Maps Platform caching terms).

## Consequences

- Report contract v2 (baseline + deep); `toFreeProjection` is retired for new reports.
- Slice C builds the baseline job and page; Slice E adds the deep-scan job, a progress page
  and a "report ready" email after payment.
- A one-question result is a snapshot, not a verdict: the free report states the date,
  the question and that answers vary.
- Unsourced statistics from the strategy drafts are shown only as "commonly reported"
  guidance until cited.
