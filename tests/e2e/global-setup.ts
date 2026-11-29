import { runMigrations } from "../../src/server/db/migrations";
import { ensureAppLogin, recreateDatabase } from "../integration/admin";
import { E2E_DB, e2eAdminUrl } from "./support/env";

// Fresh, migrated database per run. The web server connects lazily, so this may finish
// after it starts but always before the first test.
export default async function globalSetup() {
  await recreateDatabase(E2E_DB);
  await runMigrations(e2eAdminUrl());
  await ensureAppLogin();
}
