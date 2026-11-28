import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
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
