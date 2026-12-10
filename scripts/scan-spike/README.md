# Scan spike (Phase 2b)

Research harness, not product code. It asks the same local questions on each AI surface,
matches the businesses named against Google Places, and reports how often each business
is named, how much answers change between runs, and what each call cost.

Context and decisions: `docs/research/scan-spike-desk-findings.md` (D7 approved 2026-12-05:
OpenAI API with web search and Gemini with Google Search/Maps grounding; no AI Overviews).

## What it runs (defaults)

5 questions × 2 categories (HVAC, plumbing) × 3 markets (Frisco, Plano, Coppell) × 3 runs
× 3 surfaces = 270 AI requests, plus 6 Places searches. Worst-case estimate ≈ $14; the run
stops if estimated spend passes `--max-usd`.

## Run it

Locally (keys in `.env.local`, Node 24):

```bash
pnpm spike --dry-run          # plan and worst-case cost, no calls
pnpm spike --runs 3 --max-usd 15
```

From GitHub (keys stored as secrets in the `spike` environment): **Actions → Scan spike →
Run workflow**, type `spend` in the confirm box. The summary appears on the run page and
the full results are attached for 7 days.

## Output

`spike-results/<timestamp>/`: `summary.md`, `results.jsonl` (every answer with usage and
matches) and `places.json`. Places content is kept only for this analysis: delete the
folder when done (GitHub deletes the artifact after 7 days).

## Reading the numbers

- Costs marked ESTIMATED are search fees at list prices only; compare with the OpenAI and
  Google Cloud billing pages for the real total including tokens.
- A failed call is listed as an error, never as "not named".
- Matching is by business name against the Places list (and Gemini's own place ids). A
  business not in the Places top 20 for that query is not counted.
