import { isProductionDeployment, type Env } from "./config";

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
}
