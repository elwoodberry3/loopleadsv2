import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // CLAUDE.md is the agent instruction file; stop `next dev` from generating AGENTS.md.
  agentRules: false,
  partialPrefetching: true,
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

export default nextConfig;
