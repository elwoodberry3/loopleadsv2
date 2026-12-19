/**
 * Server configuration from environment variables. No `server-only` import: src/proxy.ts
 * uses these helpers too. Secrets are read lazily so builds do not need them.
 */
const MIN_SECRET_LENGTH = 32;

/** Any environment-shaped map (process.env, or a partial one in tests). */
export type Env = Readonly<Partial<Record<string, string>>>;

function secret(name: "SESSION_SECRET" | "HASH_SECRET"): string {
  const value = process.env[name];
  if (!value || value.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `${name} must be set to at least ${MIN_SECRET_LENGTH} random characters.`,
    );
  }
  return value;
}

export const sessionSecret = () => secret("SESSION_SECRET");
export const hashSecret = () => secret("HASH_SECRET");

export function isProductionDeployment(env: Env = process.env): boolean {
  return env.VERCEL_ENV === "production" || env.APP_ENV === "production";
}

/**
 * Whether the site and funnel are served. Previews: FUNNEL_ENABLED=true. Production also
 * needs LAUNCH_APPROVED=true, set only after the owner's release approval (S8 go-live
 * switch; the Phase 2b gate passed 2026-12-19). Until then production shows the holding
 * page.
 */
export function isFunnelEnabled(env: Env = process.env): boolean {
  if (env.FUNNEL_ENABLED !== "true") return false;
  return !isProductionDeployment(env) || env.LAUNCH_APPROVED === "true";
}

/**
 * Settings production must have before it serves customers (S8). Each name is reported
 * when missing or invalid; values are never returned.
 */
export const LAUNCH_REQUIRED = [
  "DATABASE_URL",
  "SESSION_SECRET",
  "HASH_SECRET",
  "CRON_SECRET",
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SECRET_KEY",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "HUBSPOT_ACCESS_TOKEN",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_PRICE_DEEP_REPORT",
  "GOOGLE_MAPS_API_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "ALERT_EMAIL",
  "NEXT_PUBLIC_SITE_URL",
] as const;

const TEST_SWITCHES = [
  "AUTH_TEST_MODE",
  "STORAGE_TEST_MODE",
  "ENABLE_FIXTURE_SCAN",
] as const;

/** Problems that keep production from launching: missing settings or test switches on. */
export function launchProblems(env: Env = process.env): string[] {
  const problems: string[] = LAUNCH_REQUIRED.filter(
    (name) => !env[name]?.trim(),
  ).map((name) => `missing:${name}`);
  for (const name of ["SESSION_SECRET", "HASH_SECRET"] as const)
    if (env[name] && env[name]!.length < MIN_SECRET_LENGTH)
      problems.push(`short:${name}`);
  for (const name of TEST_SWITCHES)
    if (env[name] === "true") problems.push(`test_switch:${name}`);
  if (
    env.STRIPE_SECRET_KEY?.startsWith("sk_live_") &&
    env.STRIPE_ALLOW_LIVE !== "true"
  )
    problems.push("stripe_live_not_approved");
  return problems;
}

export const hubspotAccessToken = () =>
  process.env.HUBSPOT_ACCESS_TOKEN || undefined;
export const cronSecret = () => process.env.CRON_SECRET || undefined;
/** Where operational alerts go (S8); without it alerts are logged only. */
export const alertEmailAddress = () =>
  process.env.ALERT_EMAIL?.trim() || undefined;
/** Daily retention job deletes only when this is "true"; otherwise it counts (dry run). */
export const retentionEnabled = () => process.env.RETENTION_ENABLED === "true";
/** Emails allowed to open the owner's Measures page (S8). */
export const ownerEmails = () =>
  (process.env.OWNER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
export const isSecureCookieEnv = () => process.env.NODE_ENV === "production";

/** Example data instead of provider calls (tests and demos). Refused in production. */
export function isFixtureScan(env: Env = process.env): boolean {
  return env.ENABLE_FIXTURE_SCAN === "true" && !isProductionDeployment(env);
}

/** Provider keys for the baseline scan. A missing key makes that check UNAVAILABLE. */
export const scanProviderConfig = (env: Env = process.env) => ({
  googleMapsApiKey: env.GOOGLE_MAPS_API_KEY?.trim() || undefined,
  openAiApiKey: env.OPENAI_API_KEY?.trim() || undefined,
  openAiModel: env.OPENAI_SCAN_MODEL || "gpt-5.4-mini",
  geminiApiKey: env.GEMINI_API_KEY?.trim() || undefined,
  geminiModel: env.GEMINI_SCAN_MODEL || "gemini-3.5-flash",
});

/**
 * Stripe settings, or null when checkout is off. Live keys are refused unless
 * STRIPE_ALLOW_LIVE=true (owner approval required before going live).
 */
export function stripeConfig(env: Env = process.env) {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  const priceId = env.STRIPE_PRICE_DEEP_REPORT?.trim();
  if (!secretKey || !webhookSecret || !priceId) return null;
  if (!priceId.startsWith("price_") || !webhookSecret.startsWith("whsec_"))
    return null;
  const live = /^(sk|rk)_live_/.test(secretKey);
  if (!live && !/^(sk|rk)_test_/.test(secretKey)) return null;
  if (live && env.STRIPE_ALLOW_LIVE !== "true") return null;
  return { secretKey, webhookSecret, priceId, live };
}

/**
 * Test sign-in (fixed code) for automated tests only. Off on every Vercel deployment,
 * whatever the variable says; startup-checks refuses the combination outright.
 */
export function isAuthTestMode(env: Env = process.env): boolean {
  return (
    env.AUTH_TEST_MODE === "true" &&
    !env.VERCEL_ENV &&
    !isProductionDeployment(env)
  );
}

/** Supabase Auth settings, or null when sign-in is not configured. */
export function supabaseAuthConfig(env: Env = process.env) {
  const url = env.SUPABASE_URL?.trim();
  const publishableKey = env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (
    !url ||
    !publishableKey ||
    !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)
  )
    return null;
  return { url, publishableKey };
}

/** Resend settings for app emails (welcome, report ready), or null. */
export function resendConfig(env: Env = process.env) {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();
  if (!apiKey || !from || !apiKey.startsWith("re_") || !from.includes("@"))
    return null;
  return { apiKey, from };
}

/**
 * Local file storage for report PDFs (automated tests only). Off on every Vercel
 * deployment, whatever the variable says; startup-checks refuses the combination outright.
 */
export function isStorageTestMode(env: Env = process.env): boolean {
  return (
    env.STORAGE_TEST_MODE === "true" &&
    !env.VERCEL_ENV &&
    !isProductionDeployment(env)
  );
}

/**
 * Supabase Storage for report PDFs (private bucket), or null when not configured. The
 * secret key is server-only: a new-style secret key (sb_secret_) or the legacy
 * service_role key.
 */
export function storageConfig(env: Env = process.env) {
  const url = env.SUPABASE_URL?.trim();
  const secretKey = env.SUPABASE_SECRET_KEY?.trim();
  const bucket = env.REPORTS_BUCKET?.trim() || "reports";
  if (
    !url ||
    !secretKey ||
    !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url) ||
    !(secretKey.startsWith("sb_secret_") || secretKey.startsWith("eyJ")) ||
    !/^[a-z0-9-]{3,63}$/.test(bucket)
  )
    return null;
  return { url: url.replace(/\/$/, ""), secretKey, bucket };
}

/** A Chrome or Chromium binary for printing PDFs (local runs); unset elsewhere. */
export const pdfChromiumPath = (env: Env = process.env) =>
  env.PDF_CHROMIUM_PATH?.trim() || undefined;

/**
 * Vercel's "Protection Bypass for Automation" secret, so background jobs can call their
 * own (protected) preview deployment. Vercel sets it when the bypass is turned on.
 */
export const vercelBypassSecret = (env: Env = process.env) =>
  env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim() || undefined;
