import postgres from "postgres";
import { e2eAdminUrl } from "./env";

/**
 * Every e2e test signs in from the same address, so the per-address sign-in limit (10 in
 * 15 minutes) would trip partway through the suite. Tests that sign in start from a clean
 * sign-in bucket; the limit itself is covered by its own tests.
 */
export async function resetSignInLimits(): Promise<void> {
  const sql = postgres(e2eAdminUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`delete from app.rate_limit_bucket where key_hash like 'signin%'`;
  } finally {
    await sql.end();
  }
}
