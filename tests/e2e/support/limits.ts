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

/**
 * The landing form allows 20 submits per address in 10 minutes. The signed-in app tests
 * (account.spec) each start from the landing form, so they give the address its budget back
 * afterwards; the landing tests keep their own limit checks.
 */
export async function resetLandingLimits(): Promise<void> {
  const sql = postgres(e2eAdminUrl(), { max: 1, onnotice: () => {} });
  try {
    await sql`delete from app.rate_limit_bucket where key_hash like 'ip:%'`;
  } finally {
    await sql.end();
  }
}
