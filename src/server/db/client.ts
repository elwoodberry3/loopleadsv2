import "server-only";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Runtime connection as the RLS-bound app role (DATABASE_URL). Internal to src/server/db:
 * callers use withOrg() or the named unscoped functions, never this client directly.
 * prepare:false keeps it compatible with Supabase's transaction pooler.
 */
export type Database = PostgresJsDatabase<typeof schema>;

let db: Database | undefined;

export function getDb(): Database {
  if (!db) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set.");
    db = drizzle(postgres(url, { prepare: false, max: 5 }), { schema });
  }
  return db;
}
