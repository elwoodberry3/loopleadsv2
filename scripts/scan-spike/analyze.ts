// Pure analysis for the spike: name matching, run-to-run variability and cost estimates.
import { LIST_PRICES, type Surface } from "./config.ts";
import type { Answer, Place } from "./providers.ts";

const SUFFIXES = new Set([
  "llc",
  "inc",
  "co",
  "company",
  "corp",
  "ltd",
  "the",
  "and",
  "of",
  "services",
  "service",
]);

/** Lower-case words without punctuation or common company suffixes. */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !SUFFIXES.has(w))
    .join(" ");
}

/**
 * Places named in an answer: the provider's own place ids (Maps grounding), or the
 * normalized business name appearing as whole words in the answer. Names shorter than two
 * words and 6 letters are skipped, so generic words never count as a mention.
 */
export function matchPlaces(
  answer: Answer,
  places: readonly Place[],
): string[] {
  const found = new Set<string>();
  const known = new Set(places.map((p) => p.id));
  for (const id of answer.placeIds) if (known.has(id)) found.add(id);
  const text = ` ${normalizeName(answer.text)} `;
  for (const p of places) {
    const n = normalizeName(p.name);
    if (n.length < 6 && !n.includes(" ")) continue;
    if (text.includes(` ${n} `)) found.add(p.id);
  }
  return [...found].sort();
}

/** Mean pairwise Jaccard similarity of the sets named across runs (1 = identical). */
export function meanJaccard(
  sets: readonly (readonly string[])[],
): number | null {
  if (sets.length < 2) return null;
  let total = 0;
  let pairs = 0;
  for (let i = 0; i < sets.length; i++)
    for (let j = i + 1; j < sets.length; j++) {
      const a = new Set(sets[i]);
      const b = new Set(sets[j]);
      const union = new Set([...a, ...b]).size;
      const inter = [...a].filter((x) => b.has(x)).length;
      total += union === 0 ? 1 : inter / union;
      pairs += 1;
    }
  return total / pairs;
}

/** ESTIMATED search-fee cost of one answer at list prices (tokens excluded). */
export function searchFee(surface: Surface, answer: Answer): number {
  return surface === "openai"
    ? answer.usage.searchCalls * LIST_PRICES.openaiWebSearchPerCall
    : answer.usage.searchCalls * LIST_PRICES.geminiGroundingPerQuery;
}

/** ESTIMATED cost of one answer at list prices: search fees plus input and output tokens. */
export function answerCost(surface: Surface, answer: Answer): number {
  const open = surface === "openai";
  const tokens =
    (answer.usage.inputTokens ?? 0) *
      (open ? LIST_PRICES.openaiInputToken : LIST_PRICES.geminiInputToken) +
    (answer.usage.outputTokens ?? 0) *
      (open ? LIST_PRICES.openaiOutputToken : LIST_PRICES.geminiOutputToken);
  return searchFee(surface, answer) + tokens;
}

export type Row = {
  surface: Surface;
  category: string;
  market: string;
  question: number;
  run: number;
  answer: Answer;
  matched: string[];
};

type Group = { key: string; rows: Row[] };

function groupBy(rows: readonly Row[], key: (r: Row) => string): Group[] {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    const k = key(r);
    map.set(k, [...(map.get(k) ?? []), r]);
  }
  return [...map].map(([k, rs]) => ({ key: k, rows: rs }));
}

const pct = (n: number, d: number) =>
  d ? `${Math.round((100 * n) / d)}%` : "n/a";
const avg = (xs: number[]) =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
const fmt = (n: number | null, digits = 2) =>
  n === null ? "n/a" : n.toFixed(digits);

/** Markdown summary. Every number here is observed in this run, except labelled estimates. */
export function summarize(
  rows: readonly Row[],
  places: ReadonlyMap<string, readonly Place[]>,
  meta: { startedAt: string; runs: number; models: Record<string, string> },
): string {
  const out: string[] = [];
  out.push(`# Scan spike results`, ``);
  out.push(`Started ${meta.startedAt}. Runs per question: ${meta.runs}.`);
  out.push(
    `Models: ${Object.entries(meta.models)
      .map(([s, m]) => `${s} = ${m}`)
      .join("; ")}.`,
  );
  out.push(
    ``,
    `Costs marked ESTIMATED use list prices: search fees plus tokens (Gemini thinking tokens counted as output). Compare with each provider's billing dashboard. Gemini's first 5,000 grounding requests a month are free; the estimate charges them anyway.`,
    ``,
  );

  out.push(`## Per surface`, ``);
  out.push(
    `| Surface | Answers | Failed | Answers naming ≥1 local business | Avg businesses named | Avg search calls | Avg input / output tokens | Avg seconds | ESTIMATED search fees per answer | ESTIMATED total per answer | ESTIMATED total |`,
    `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
  );
  for (const g of groupBy(rows, (r) => r.surface)) {
    const ok = g.rows.filter((r) => r.answer.ok);
    out.push(
      `| ${g.key} | ${g.rows.length} | ${g.rows.length - ok.length} | ${pct(ok.filter((r) => r.matched.length).length, ok.length)} | ${fmt(avg(ok.map((r) => r.matched.length)), 1)} | ${fmt(avg(ok.map((r) => r.answer.usage.searchCalls)), 1)} | ${fmt(avg(ok.flatMap((r) => (r.answer.usage.inputTokens === null ? [] : [r.answer.usage.inputTokens]))), 0)} / ${fmt(avg(ok.flatMap((r) => (r.answer.usage.outputTokens === null ? [] : [r.answer.usage.outputTokens]))), 0)} | ${fmt(avg(g.rows.map((r) => r.answer.ms / 1000)), 1)} | $${fmt(avg(ok.map((r) => searchFee(r.surface as Surface, r.answer))), 4)} | $${fmt(avg(ok.map((r) => answerCost(r.surface as Surface, r.answer))), 4)} | $${fmt(
        g.rows.reduce(
          (t, r) => t + answerCost(r.surface as Surface, r.answer),
          0,
        ),
        2,
      )} |`,
    );
  }

  out.push(``, `## Run-to-run variability`, ``);
  out.push(
    `Same question, same market, repeated. Similarity is mean pairwise Jaccard of the businesses named (1.00 = identical every run).`,
    ``,
    `| Surface | Questions compared | Mean similarity | Questions with identical results every run |`,
    `| --- | --- | --- | --- |`,
  );
  for (const g of groupBy(rows, (r) => r.surface)) {
    const sims: number[] = [];
    let identical = 0;
    let compared = 0;
    for (const q of groupBy(
      g.rows,
      (r) => `${r.category}|${r.market}|${r.question}`,
    )) {
      const sets = q.rows.filter((r) => r.answer.ok).map((r) => r.matched);
      const s = meanJaccard(sets);
      if (s === null) continue;
      compared += 1;
      sims.push(s);
      if (s === 1) identical += 1;
    }
    out.push(
      `| ${g.key} | ${compared} | ${fmt(avg(sims))} | ${identical} of ${compared} |`,
    );
  }

  out.push(
    ``,
    `## Most-named businesses (share of answers that named them)`,
    ``,
  );
  for (const g of groupBy(rows, (r) => `${r.category}|${r.market}`)) {
    const list = places.get(g.key) ?? [];
    out.push(
      `### ${g.key.replace("|", " in ")} (${list.length} businesses from Places)`,
      ``,
    );
    out.push(
      `| Business | Google rating (reviews) | ${[...new Set(g.rows.map((r) => r.surface))].join(" | ")} |`,
    );
    out.push(
      `| --- | --- | ${[...new Set(g.rows.map((r) => r.surface))].map(() => "---").join(" | ")} |`,
    );
    const surfaces = [...new Set(g.rows.map((r) => r.surface))];
    const scored = list
      .map((p) => ({
        p,
        shares: surfaces.map((s) => {
          const answers = g.rows.filter((r) => r.surface === s && r.answer.ok);
          return {
            n: answers.filter((r) => r.matched.includes(p.id)).length,
            d: answers.length,
          };
        }),
      }))
      .filter((x) => x.shares.some((s) => s.n > 0))
      .sort(
        (a, b) =>
          b.shares.reduce((t, s) => t + s.n, 0) -
          a.shares.reduce((t, s) => t + s.n, 0),
      )
      .slice(0, 10);
    for (const { p, shares } of scored)
      out.push(
        `| ${p.name} | ${p.rating ?? "n/a"} (${p.reviews ?? "n/a"}) | ${shares.map((s) => `${s.n} of ${s.d}`).join(" | ")} |`,
      );
    if (!scored.length) out.push(`| (none matched) | | |`);
    out.push(``);
  }

  const errors = rows.filter((r) => !r.answer.ok);
  if (errors.length) {
    out.push(`## Errors (first 10)`, ``);
    for (const r of errors.slice(0, 10))
      out.push(
        `- ${r.surface} ${r.category}/${r.market} q${r.question} run ${r.run}: ${r.answer.error}`,
      );
  }
  return out.join("\n") + "\n";
}
