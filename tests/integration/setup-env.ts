import { adminUrl, appUrl, TEST_DB } from "./db-urls";

// The app connects as the RLS-bound role, exactly like production.
process.env.DATABASE_URL = appUrl(TEST_DB);
process.env.DATABASE_MIGRATION_URL = adminUrl(TEST_DB);
