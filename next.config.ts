import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // e2e uses its own folder so it can run beside `pnpm dev` (see playwright.config.ts).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  // CLAUDE.md is the agent instruction file; stop `next dev` from generating AGENTS.md.
  agentRules: false,
  partialPrefetching: true,
  experimental: {
    // The root layout is app/[locale]/layout.tsx, so unmatched URLs need a global 404
    // (app/global-not-found.tsx). See ADR-0005.
    globalNotFound: true,
  },
  // Fixtures are read from disk by the dev-only report preview. Keep them out of
  // production output traces so demonstration data never ships.
  outputFileTracingExcludes: {
    "*": ["tests/**"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
