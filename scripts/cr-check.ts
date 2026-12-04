// Checks the LL-CR-2026-001 reconciliation docs. Usage: pnpm cr:check
// - every formal requirement id in the CR appears exactly once as a row in the matrix
// - every E2E scenario id appears exactly once as a row in the traceability doc
// - every backticked repo path in the matrix exists
import { existsSync, readFileSync } from "node:fs";

const CR = "docs/cr/LL-CR-2026-001.md";
const MATRIX = "docs/cr/capability-matrix.md";
const TRACE = "docs/cr/traceability.md";

const read = (path: string) => readFileSync(path, "utf8");
const unique = (values: Iterable<string>) => [...new Set(values)].sort();

const cr = read(CR);
const matrix = read(MATRIX);
const trace = read(TRACE);
const problems: string[] = [];

function rowCount(doc: string, id: string): number {
  const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return doc.match(new RegExp(`^\\| ${escaped} \\|`, "gm"))?.length ?? 0;
}

function checkIds(pattern: RegExp, doc: string, docName: string) {
  const ids = unique(cr.match(pattern) ?? []);
  for (const id of ids) {
    const n = rowCount(doc, id);
    if (n !== 1) problems.push(`${id}: ${n} rows in ${docName} (expected 1)`);
  }
  const extra = unique(doc.match(pattern) ?? []).filter(
    (id) => !ids.includes(id),
  );
  for (const id of extra)
    problems.push(`${id}: in ${docName} but not in the CR`);
  return ids.length;
}

const reqCount = checkIds(
  /\b(?:APP|QR|I18N|SEC|VAL|VIS)-\d{3}\b/g,
  matrix,
  MATRIX,
);
const e2eCount = checkIds(/\bE2E-\d{3}\b/g, trace, TRACE);

const ROOTS = ["src/", "db/", "tests/", "docs/", "scripts/"];
const FILES = new Set(["vercel.json", "package.json", "pnpm-lock.yaml"]);
const paths = unique(
  [...matrix.matchAll(/`([^`\s]+)`/g)]
    .map((m) => m[1]!)
    .filter(
      (p) =>
        (ROOTS.some((r) => p.startsWith(r)) || FILES.has(p)) &&
        !/[{}*]/.test(p),
    ),
);
for (const p of paths) if (!existsSync(p)) problems.push(`missing path: ${p}`);

console.log(
  `CR requirement ids: ${reqCount}; E2E scenarios: ${e2eCount}; evidence paths checked: ${paths.length}`,
);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  "OK: every id appears exactly once and every evidence path exists.",
);
