/**
 * Environment for the e2e web server. It uses its own build folder (.next-e2e), so it
 * can run next to a developer's `pnpm dev`, and its own disposable database.
 * Secrets here are test-only values, never real ones.
 */
import { adminUrl, appUrl } from "../../integration/db-urls";

export const E2E_DB = "loopleads_e2e";
export const E2E_MEDIA = {
  src: "/e2e-media/clip.mp4",
  captions: "/e2e-media/clip.vtt",
};

export function e2eServerEnv(): Record<string, string> {
  return {
    NEXT_DIST_DIR: ".next-e2e",
    FUNNEL_ENABLED: "true",
    DATABASE_URL: appUrl(E2E_DB),
    SESSION_SECRET: "e2e-session-secret-0123456789abcdef012345",
    HASH_SECRET: "e2e-hash-secret-0123456789abcdef0123456789",
    CRON_SECRET: "e2e-cron-secret-0123456789abcdef01234567",
    // No HubSpot token: outbox events stay pending (delivery is covered by integration tests).
    HUBSPOT_ACCESS_TOKEN: "",
    // Scans use labelled example data: no provider calls from tests.
    ENABLE_FIXTURE_SCAN: "true",
    GOOGLE_MAPS_API_KEY: "",
    OPENAI_API_KEY: "",
    GEMINI_API_KEY: "",
    // Shows the checkout button; e2e never submits it (no Stripe calls from tests).
    // Fixed-code test sign-in (refused on any Vercel deployment); no email is sent.
    AUTH_TEST_MODE: "true",
    SUPABASE_URL: "",
    SUPABASE_PUBLISHABLE_KEY: "",
    // Report PDFs: printed by a real headless Chrome, stored on local disk (refused on
    // any Vercel deployment). PDF_CHROMIUM_PATH picks a local Chrome; CI uses Playwright's.
    STORAGE_TEST_MODE: "true",
    SUPABASE_SECRET_KEY: "",
    PDF_CHROMIUM_PATH: process.env.PDF_CHROMIUM_PATH ?? "",
    RESEND_API_KEY: "",
    STRIPE_SECRET_KEY: "rk_test_e2e_not_a_real_key",
    STRIPE_WEBHOOK_SECRET: "whsec_e2e_not_a_real_secret",
    STRIPE_PRICE_DEEP_REPORT: "price_e2e",
    LANDING_VIDEO_SRC: E2E_MEDIA.src,
    LANDING_VIDEO_CAPTIONS_SRC: E2E_MEDIA.captions,
    LANDING_VIDEO_POSTER_SRC: "",
    // Tag Manager id for the consent tests; requests to Google are stubbed there.
    NEXT_PUBLIC_GTM_ID: "GTM-E2ETEST",
    // The owner's Measures page (S8) opens for this address only.
    OWNER_EMAILS: E2E_OWNER_EMAIL,
  };
}

export const E2E_OWNER_EMAIL = "e2e-owner@example.test";

export const e2eAdminUrl = () => adminUrl(E2E_DB);
