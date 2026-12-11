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
 * The funnel stays off in production until the Phase 2b gate passes (owner decision,
 * 2026-11-28): FUNNEL_ENABLED is ignored on production deployments.
 */
export function isFunnelEnabled(env: Env = process.env): boolean {
  return env.FUNNEL_ENABLED === "true" && !isProductionDeployment(env);
}

export const hubspotAccessToken = () =>
  process.env.HUBSPOT_ACCESS_TOKEN || undefined;
export const cronSecret = () => process.env.CRON_SECRET || undefined;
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
