import { isProductionDeployment, launchProblems, type Env } from "./config";

/**
 * Fails fast on configurations that must never reach production.
 * Called from src/instrumentation.ts when the server starts.
 */
export function assertSafeRuntimeConfig(env: Env = process.env): void {
  if (isProductionDeployment(env) && env.ENABLE_FIXTURE_SCAN === "true") {
    throw new Error(
      "ENABLE_FIXTURE_SCAN is set on a production deployment. Fixture (example) data must never be served in production.",
    );
  }
  if (
    env.AUTH_TEST_MODE === "true" &&
    (env.VERCEL_ENV || isProductionDeployment(env))
  ) {
    throw new Error(
      "AUTH_TEST_MODE is set on a deployed environment. The fixed test sign-in code is for local and CI test runs only.",
    );
  }
  if (
    env.STORAGE_TEST_MODE === "true" &&
    (env.VERCEL_ENV || isProductionDeployment(env))
  ) {
    throw new Error(
      "STORAGE_TEST_MODE is set on a deployed environment. Local file storage is for local and CI test runs only.",
    );
  }
  // Go-live (S8): production that serves customers refuses to start with a missing
  // setting, a short secret, a test switch or unapproved live Stripe keys.
  if (isProductionDeployment(env) && env.LAUNCH_APPROVED === "true") {
    const problems = launchProblems(env);
    if (problems.length)
      throw new Error(
        `Production launch settings are incomplete: ${problems.join(", ")}. See docs/runbooks/release-checklist.md.`,
      );
  }
}
