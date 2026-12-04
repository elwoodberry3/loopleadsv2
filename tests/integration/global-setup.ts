import { runMigrations } from "../../src/server/db/migrations";
import { ensureAppLogin, recreateDatabase } from "./admin";
import { adminUrl, TEST_DB } from "./db-urls";

// Fresh database per run, migrated as the owner, plus the RLS-bound login user.
export default async function setup() {
  await recreateDatabase(TEST_DB);
  await runMigrations(adminUrl(TEST_DB));
  await ensureAppLogin();
}
