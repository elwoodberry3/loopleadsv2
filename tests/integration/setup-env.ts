import { adminUrl, appUrl, TEST_DB } from "./db-urls";

// The app connects as the RLS-bound role, exactly like production.
process.env.DATABASE_URL = appUrl(TEST_DB);
process.env.DATABASE_MIGRATION_URL = adminUrl(TEST_DB);

// Test-only secrets (not real; never used outside tests).
process.env.SESSION_SECRET = "test-session-secret-0123456789abcdef0123456789";
process.env.HASH_SECRET = "test-hash-secret-0123456789abcdef0123456789abcd";
process.env.FUNNEL_ENABLED = "true";
