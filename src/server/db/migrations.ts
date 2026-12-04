/**
 * Apply and roll back migrations. Shared by scripts/db-*.ts and the integration tests.
 * Self-contained (no path aliases) so Node can run it directly with type stripping.
 *
 * Up: drizzle's migrator applies db/migrations/*.sql in journal order and records each
 * in drizzle.__drizzle_migrations (created_at = the journal's `when`).
 * Down: drizzle-kit has no down migrations, so each one has a hand-written
 * db/migrations/down/<tag>.down.sql. Rollback runs it and deletes the bookkeeping row.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const MIGRATIONS_DIR = path.join(process.cwd(), "db", "migrations");
const MIGRATIONS_SCHEMA = "drizzle";
const MIGRATIONS_TABLE = "__drizzle_migrations";
const BREAKPOINT = "--> statement-breakpoint";

type JournalEntry = { idx: number; when: number; tag: string };

function readJournal(): JournalEntry[] {
  const raw = readFileSync(
    path.join(MIGRATIONS_DIR, "meta", "_journal.json"),
    "utf8",
  );
  const journal = JSON.parse(raw) as { entries: JournalEntry[] };
  return journal.entries;
}

function connect(url: string) {
  return postgres(url, { max: 1, onnotice: () => {} });
}

export async function runMigrations(url: string): Promise<void> {
  const client = connect(url);
  try {
    await migrate(drizzle(client), {
      migrationsFolder: MIGRATIONS_DIR,
      migrationsSchema: MIGRATIONS_SCHEMA,
      migrationsTable: MIGRATIONS_TABLE,
    });
  } finally {
    await client.end();
  }
}

/** Rolls back the most recent `steps` applied migrations ("all" for every one). */
export async function rollbackMigrations(
  url: string,
  steps: number | "all",
): Promise<string[]> {
  const byWhen = new Map(readJournal().map((e) => [e.when, e]));
  const client = connect(url);
  const rolledBack: string[] = [];
  try {
    const [bookkeeping] = await client<{ exists: boolean }[]>`
      select to_regclass(${`${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`}) is not null as exists`;
    if (!bookkeeping?.exists) return rolledBack;

    const applied = await client<{ id: number; created_at: string }[]>`
      select id, created_at from ${client(MIGRATIONS_SCHEMA)}.${client(MIGRATIONS_TABLE)}
      order by created_at desc`;
    const targets = steps === "all" ? applied : applied.slice(0, steps);

    for (const row of targets) {
      const entry = byWhen.get(Number(row.created_at));
      if (!entry) {
        throw new Error(
          `Applied migration ${row.created_at} is not in the journal.`,
        );
      }
      const downSql = readFileSync(
        path.join(MIGRATIONS_DIR, "down", `${entry.tag}.down.sql`),
        "utf8",
      );
      await client.begin(async (tx) => {
        for (const stmt of downSql.split(BREAKPOINT)) {
          if (stmt.trim()) await tx.unsafe(stmt);
        }
        await tx`delete from ${tx(MIGRATIONS_SCHEMA)}.${tx(MIGRATIONS_TABLE)} where id = ${row.id}`;
      });
      rolledBack.push(entry.tag);
    }
    return rolledBack;
  } finally {
    await client.end();
  }
}
