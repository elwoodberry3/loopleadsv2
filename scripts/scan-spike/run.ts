// Phase 2b measured spike. Research only: asks the same local questions on each AI surface,
// matches named businesses against Google Places, and writes results + a summary.
//
//   pnpm spike --dry-run                      # plan and worst-case cost, no calls
//   pnpm spike --runs 3 --max-usd 15          # real run (keys from env or .env.local)
//   pnpm spike --surfaces openai,gemini-search --runs 2
//
// Keys: OPENAI_API_KEY, GEMINI_API_KEY, GOOGLE_MAPS_API_KEY. Models: SPIKE_OPENAI_MODEL,
// SPIKE_GEMINI_MODEL. Output: spike-results/<timestamp>/ (git-ignored).
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { matchPlaces, searchFee, summarize, type Row } from "./analyze.ts";
import {
  CATEGORIES,
  LIST_PRICES,
  MARKETS,
  QUESTIONS,
  QUESTION_VERSION,
  SURFACES,
  WORST_CASE_PER_REQUEST,
  type Surface,
} from "./config.ts";
import {
  askGemini,
  askOpenAI,
  searchPlaces,
  type Answer,
  type Place,
} from "./providers.ts";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const { values: args } = parseArgs({
  options: {
    runs: { type: "string", default: "3" },
    surfaces: { type: "string", default: SURFACES.join(",") },
    "max-usd": { type: "string", default: "15" },
    "dry-run": { type: "boolean", default: false },
    out: { type: "string", default: "spike-results" },
  },
});

const runs = Number(args.runs);
const maxUsd = Number(args["max-usd"]);
const surfaces = (args.surfaces ?? "").split(",").filter(Boolean) as Surface[];
if (!Number.isInteger(runs) || runs < 1 || runs > 10)
  throw new Error("--runs must be 1..10");
if (!(maxUsd > 0)) throw new Error("--max-usd must be positive");
for (const s of surfaces)
  if (!(SURFACES as readonly string[]).includes(s))
    throw new Error(`unknown surface: ${s}`);

// `||`, not `??`: an unset GitHub variable arrives as an empty string.
const openaiModel = process.env.SPIKE_OPENAI_MODEL || "gpt-5.4-mini";
const geminiModel = process.env.SPIKE_GEMINI_MODEL || "gemini-3.5-flash";

type Task = {
  surface: Surface;
  category: number;
  market: number;
  question: number;
  run: number;
};
const tasks: Task[] = [];
for (let run = 1; run <= runs; run++)
  for (const surface of surfaces)
    for (let category = 0; category < CATEGORIES.length; category++)
      for (let market = 0; market < MARKETS.length; market++)
        for (let question = 0; question < QUESTIONS.length; question++)
          tasks.push({ surface, category, market, question, run });

const placesCalls = CATEGORIES.length * MARKETS.length;
const worstCase =
  tasks.reduce((t, k) => t + WORST_CASE_PER_REQUEST[k.surface], 0) +
  placesCalls * LIST_PRICES.placesTextSearchPerCall;

console.log(
  `Plan: ${tasks.length} AI requests (${surfaces.join(", ")}; ${runs} runs × ${CATEGORIES.length} categories × ${MARKETS.length} markets × ${QUESTIONS.length} questions) + ${placesCalls} Places searches.`,
);
console.log(
  `Models: openai=${openaiModel}, gemini=${geminiModel}. Questions ${QUESTION_VERSION}.`,
);
console.log(
  `Worst-case ESTIMATED cost: $${worstCase.toFixed(2)} (limit $${maxUsd}).`,
);
if (worstCase > maxUsd) {
  console.error(
    "Over the limit. Lower --runs or --surfaces, or raise --max-usd.",
  );
  process.exit(1);
}
if (args["dry-run"]) process.exit(0);

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}
const mapsKey = need("GOOGLE_MAPS_API_KEY");
const openaiKey = surfaces.includes("openai") ? need("OPENAI_API_KEY") : "";
const geminiKey = surfaces.some((s) => s.startsWith("gemini"))
  ? need("GEMINI_API_KEY")
  : "";

/**
 * Fails early, before any paid call, if a model does not exist (404) or the key is rejected
 * (401). A 403 can mean the key may not list models, so it only warns.
 */
async function checkModel(
  name: string,
  url: string,
  headers: Record<string, string>,
) {
  const r = await fetch(url, { headers });
  if (r.status === 200) return;
  const hint = `Set ${name === "OpenAI" ? "SPIKE_OPENAI_MODEL" : "SPIKE_GEMINI_MODEL"}.`;
  if (r.status === 403) {
    console.warn(`${name}: model check not permitted (http 403); continuing.`);
    return;
  }
  throw new Error(`${name} model check failed (http ${r.status}). ${hint}`);
}

async function checkModels() {
  if (openaiKey)
    await checkModel(
      "OpenAI",
      `https://api.openai.com/v1/models/${encodeURIComponent(openaiModel)}`,
      { authorization: `Bearer ${openaiKey}` },
    );
  if (geminiKey)
    await checkModel(
      "Gemini",
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}`,
      { "x-goog-api-key": geminiKey },
    );
}

const startedAt = new Date().toISOString();
const dir = join(args.out ?? "spike-results", startedAt.replace(/[:.]/g, "-"));
mkdirSync(dir, { recursive: true });
const resultsFile = join(dir, "results.jsonl");

async function main() {
  await checkModels();

  const places = new Map<string, Place[]>();
  for (const c of CATEGORIES)
    for (const m of MARKETS) {
      const found = await searchPlaces(
        mapsKey,
        `${c.placesQuery} in ${m.city}, ${m.region}`,
      );
      if (found.error) console.warn(`Places ${c.id}/${m.id}: ${found.error}`);
      places.set(`${c.id}|${m.id}`, found.places);
    }
  // Short-lived research file; deleted with the results folder (see README).
  writeFileSync(
    join(dir, "places.json"),
    JSON.stringify(Object.fromEntries(places), null, 2),
  );

  const rows: Row[] = [];
  let spent = placesCalls * LIST_PRICES.placesTextSearchPerCall;
  let next = 0;

  async function worker() {
    while (next < tasks.length) {
      const t = tasks[next++]!;
      const category = CATEGORIES[t.category]!;
      const market = MARKETS[t.market]!;
      const question = QUESTIONS[t.question]!(category, market);
      const answer: Answer =
        t.surface === "openai"
          ? await askOpenAI(openaiKey, openaiModel, question, market)
          : await askGemini(
              geminiKey,
              geminiModel,
              question,
              market,
              t.surface === "gemini-maps" ? "maps" : "search",
            );
      const matched = matchPlaces(
        answer,
        places.get(`${category.id}|${market.id}`) ?? [],
      );
      const row: Row = {
        surface: t.surface,
        category: category.id,
        market: market.id,
        question: t.question + 1,
        run: t.run,
        answer,
        matched,
      };
      rows.push(row);
      appendFileSync(
        resultsFile,
        JSON.stringify({ ...row, questionText: question }) + "\n",
      );
      spent += searchFee(t.surface, answer);
      process.stdout.write(answer.ok ? "." : "x");
      if (spent > maxUsd) {
        console.error(
          `\nStopped: estimated spend $${spent.toFixed(2)} passed the limit.`,
        );
        next = tasks.length;
      }
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  console.log(
    `\nDone: ${rows.length} answers. ESTIMATED search fees $${spent.toFixed(2)}.`,
  );

  const summary = summarize(rows, places, {
    startedAt,
    runs,
    models: { openai: openaiModel, gemini: geminiModel },
  });
  writeFileSync(join(dir, "summary.md"), summary);
  console.log(`Wrote ${join(dir, "summary.md")}`);
}

main().catch((e: unknown) => {
  console.error((e as Error).message);
  process.exit(1);
});
