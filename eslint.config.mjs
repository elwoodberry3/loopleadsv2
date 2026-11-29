import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

/**
 * Import boundaries from CLAUDE.md:
 *   app → use-cases → domain | server | integrations
 *   contracts are shared by everyone; domain is pure (no I/O).
 * Paths are relative to the repo root. `import/no-restricted-paths` resolves
 * both relative and `@/` imports, so aliases cannot bypass a zone.
 */
const boundaryZones = [
  {
    target: "./src",
    from: "./tests",
    message:
      "src/ must never import from tests/ (fixtures stay out of the app).",
  },
  {
    target: "./src/contracts",
    from: "./src",
    except: ["./contracts"],
    message: "contracts may only depend on other contracts.",
  },
  {
    target: "./src/content",
    from: "./src",
    except: ["./content", "./contracts"],
    message: "content is copy only: it may only import content and contracts.",
  },
  {
    target: "./src/domain",
    from: "./src",
    except: ["./domain", "./contracts"],
    message: "domain is pure: it may only import domain and contracts.",
  },
  {
    target: "./src/use-cases",
    from: ["./src/app", "./src/components"],
    message: "use-cases must not depend on routes or UI.",
  },
  {
    target: ["./src/server", "./src/integrations"],
    from: ["./src/app", "./src/use-cases", "./src/components"],
    message:
      "server and integrations must not depend on routes, use-cases or UI.",
  },
  {
    target: "./src/components",
    from: [
      "./src/app",
      "./src/use-cases",
      "./src/server",
      "./src/integrations",
      "./src/domain",
    ],
    message:
      "components may only import contracts, styles and other components.",
  },
  {
    target: "./src/app",
    from: ["./src/domain", "./src/server", "./src/integrations"],
    message:
      "routes reach domain, server and integrations only through use-cases.",
  },
  {
    target: [
      "./src/app",
      "./src/use-cases",
      "./src/components",
      "./src/domain",
      "./src/contracts",
      "./src/integrations",
      "./src/styles",
      "./src/content",
    ],
    from: "./src/server/db",
    message:
      "only src/server may use the database layer; call a server function instead.",
  },
];

/** Database drivers stay inside src/server (RLS scoping lives in src/server/db). */
const dbDriverImports = {
  group: ["drizzle-orm", "drizzle-orm/*", "postgres"],
  message: "database drivers are only used inside src/server.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    rules: {
      "import/no-restricted-paths": ["error", { zones: boundaryZones }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [dbDriverImports] }],
    },
  },
  {
    files: ["src/domain/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "node:*",
                "fs",
                "fs/*",
                "path",
                "child_process",
                "http",
                "https",
                "next",
                "next/*",
                "react",
                "react/*",
                "react-dom",
                "react-dom/*",
              ],
              message: "domain has no I/O and no framework imports.",
            },
            dbDriverImports,
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    ".next/**",
    ".next-e2e/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "test-results/**",
    "playwright-report/**",
    "blob-report/**",
  ]),
]);

export default eslintConfig;
