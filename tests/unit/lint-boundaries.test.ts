import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// Proves the import rule from CLAUDE.md is enforced by lint, not just documented.
const eslint = new ESLint({ cwd: process.cwd() });

async function boundaryErrors(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).filter(
    (m) =>
      m.ruleId === "import/no-restricted-paths" ||
      m.ruleId === "no-restricted-imports",
  );
}

describe("import boundaries", () => {
  it("blocks src/ from importing tests/ (relative path)", async () => {
    const errors = await boundaryErrors(
      "src/app/example.ts",
      'import "../../tests/fixtures/desoto-hvac";\n',
    );
    expect(errors).toHaveLength(1);
  });

  it("blocks domain from importing server via the @/ alias", async () => {
    const errors = await boundaryErrors(
      "src/domain/example.ts",
      'import "@/server/db/README.md";\n',
    );
    expect(errors.length).toBeGreaterThan(0);
  });

  it("blocks app from importing domain directly", async () => {
    const errors = await boundaryErrors(
      "src/app/example.ts",
      'import "@/domain/report/project";\n',
    );
    expect(errors).toHaveLength(1);
  });

  it("blocks I/O modules inside domain", async () => {
    const errors = await boundaryErrors(
      "src/domain/example.ts",
      'import "node:fs";\n',
    );
    expect(errors).toHaveLength(1);
  });

  it("blocks use-cases from importing the database layer directly", async () => {
    const errors = await boundaryErrors(
      "src/use-cases/example.ts",
      'import "@/server/db/scoped";\n',
    );
    expect(errors).toHaveLength(1);
  });

  it("blocks database drivers outside src/server", async () => {
    const errors = await boundaryErrors(
      "src/use-cases/example.ts",
      'import { sql } from "drizzle-orm";\nimport postgres from "postgres";\nexport { sql, postgres };\n',
    );
    expect(errors).toHaveLength(2);
  });

  it("allows src/server to use the database layer", async () => {
    const errors = await boundaryErrors(
      "src/server/example.ts",
      'import "@/server/db/scoped";\nimport "drizzle-orm";\n',
    );
    expect(errors).toHaveLength(0);
  });

  it("allows app to import use-cases and contracts", async () => {
    const errors = await boundaryErrors(
      "src/app/example.ts",
      'import "@/use-cases/report/get-report-preview";\nimport "@/contracts/report-snapshot";\n',
    );
    expect(errors).toHaveLength(0);
  });
});
