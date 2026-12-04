# ADR-0008: Visualization components

Date: 2026-12-03. Status: **APPROVED** (owner, 2026-12-03; LL-CR-2026-001 Phase 0). Requirements:
VIS-001…VIS-011, CR §10.4–10.7.

## Context

The CR's reference stack is Recharts + Tremor + React Simple Maps + Framer Motion. The repo
already renders report visuals as server-side SVG/CSS (`src/components/report/*`), with
token-locked colours, CSS-only animation (APPROVED), and an evidence label on every metric.
The approved rules forbid numeric count-ups and rendering unknown as 0.

## Decision (proposed)

1. **Default: server-rendered SVG components** in `src/components/ui/` (gauge, bars,
   sparkline, status pills, timeline, before/after card, progress tracker, impact/effort
   grid). They render final values without JavaScript, work in the PDF path, and cost no
   bundle.
2. **Recharts only when needed:** for an interactive chart our SVG cannot reasonably do
   (e.g. a multi-series trend with tooltips on desktop). One library only; no Tremor (its
   palette and components duplicate ours, conflict X3). Must pass the bundle budget below.
3. **Maps:** deferred until VIS-003 is scheduled. Then a static SVG map (React Simple Maps
   or pre-built SVG) first; MapLibre only with a recorded reason.
4. **Data contract in, no maths in components.** Each visualization takes a typed,
   Zod-validated view model from a domain function; components never compute business
   metrics (§10.4).
5. **Mandatory states** as a discriminated union every component handles: `loading`,
   `ready`, `empty`, `insufficient` (with reason), `stale` (with as-of date), `partial`,
   `error`, `restricted`. `restricted` renders placeholders only — no real values sent to
   the browser.
6. **Integrity:** status never by colour alone (icon + text); axes start at zero for bars;
   timestamps and "approximate"/"estimated" labels shown; method changes marked on trends.
7. **Motion:** CSS only, disabled under reduced motion; no count-ups.
8. **Budget:** dashboard route client JS for charts ≤ 60 kB gzip; checked in CI with the
   Next build output once the dashboard exists.

## Consequences

- Visuals stay consistent between web, email images and PDF.
- Fewer dependencies; richer interaction is added deliberately per chart.
