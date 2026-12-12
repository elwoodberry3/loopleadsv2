import { isProductionDeployment, type Env } from "@/server/config";
import { getSiteUrl } from "@/use-cases/locale";

/**
 * Origin for Stripe's return URLs. Production uses the configured site URL; previews use
 * the request host, accepted only for Vercel and local hosts.
 */
export function checkoutOrigin(
  host: string | null,
  env: Env = process.env,
): string {
  if (isProductionDeployment(env)) return getSiteUrl(env).origin;
  const h = (host ?? "").toLowerCase();
  if (/^[a-z0-9-]+\.vercel\.app$/.test(h)) return `https://${h}`;
  if (/^(localhost|127\.0\.0\.1)(:\d{2,5})?$/.test(h)) return `http://${h}`;
  return getSiteUrl(env).origin;
}

/** Return URLs carry only the outcome, never personal data or anything we trust. */
export function checkoutReturnUrls(origin: string, checkPath: string) {
  return {
    success: `${origin}${checkPath}?checkout=success`,
    cancel: `${origin}${checkPath}?checkout=cancelled`,
  };
}

export type CheckoutReturn = "success" | "cancelled" | "error" | null;

export function parseCheckoutReturn(value: unknown): CheckoutReturn {
  return value === "success" || value === "cancelled" || value === "error"
    ? value
    : null;
}

/** Site origin for links in emails and return URLs (same rules as checkout). */
export const siteOrigin = checkoutOrigin;

/**
 * Site origin when there is no request (background jobs): production uses the site URL,
 * a preview its stable branch URL, local runs localhost.
 */
export function siteOriginFromEnv(env: Env = process.env): string {
  if (isProductionDeployment(env)) return getSiteUrl(env).origin;
  const host = (env.VERCEL_BRANCH_URL || env.VERCEL_URL || "").toLowerCase();
  if (/^[a-z0-9-]+\.vercel\.app$/.test(host)) return `https://${host}`;
  return `http://localhost:${env.PORT || "3000"}`;
}

/**
 * Origin for the app calling itself (PDF jobs and the print page): production uses the
 * site URL; a preview uses this exact deployment, so the job and the page it prints run
 * the same code; local runs use localhost.
 */
export function jobOriginFromEnv(env: Env = process.env): string {
  if (isProductionDeployment(env)) return getSiteUrl(env).origin;
  const host = (env.VERCEL_URL || "").toLowerCase();
  if (/^[a-z0-9-]+\.vercel\.app$/.test(host)) return `https://${host}`;
  return `http://localhost:${env.PORT || "3000"}`;
}
