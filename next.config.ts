import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { securityHeaders } from "./src/contracts/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // e2e uses its own folder so it can run beside `pnpm dev` (see playwright.config.ts).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  poweredByHeader: false,
  // Footer copyright year, fixed at build time (a render-time clock breaks prerendering).
  env: { NEXT_PUBLIC_BUILD_YEAR: String(new Date().getFullYear()) },
  // Security headers on every route (S8); see src/contracts/security-headers.ts.
  async headers() {
    const dev = process.env.NODE_ENV === "development";
    return [{ source: "/:path*", headers: securityHeaders(dev) }];
  },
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
  // Report PDFs (S3): the headless browser is loaded from node_modules at run time, and
  // only the PDF job route ships its binary.
  serverExternalPackages: ["playwright-core", "@sparticuz/chromium"],
  outputFileTracingIncludes: {
    // External packages are loaded from node_modules at run time, so ship them (and the
    // Chromium binary) with the PDF job function explicitly; tracing misses them with pnpm.
    "/api/jobs/report-pdf": [
      "./node_modules/playwright-core/**",
      "./node_modules/.pnpm/playwright-core@*/node_modules/playwright-core/**",
      "./node_modules/@sparticuz/chromium/**",
      "./node_modules/.pnpm/@sparticuz+chromium@*/node_modules/**",
      "./node_modules/.pnpm/modern-tar@*/node_modules/modern-tar/**",
    ],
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
