import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Database } from "./client";

export type ScopedTx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const orgIdSchema = z.uuid();

/**
 * The only way to run organization-owned queries. Opens a transaction scoped to one
 * organization; Postgres RLS (app.current_org_id()) hides every other tenant's rows and
 * rejects writes for them. Without this scope, queries see nothing (deny by default).
 */
export async function withOrg<T>(
  orgId: string,
  fn: (tx: ScopedTx) => Promise<T>,
): Promise<T> {
  const scopedOrgId = orgIdSchema.parse(orgId);
  return getDb().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.org_id', ${scopedOrgId}, true)`,
    );
    return fn(tx);
  });
}
