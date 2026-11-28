// Applies pending migrations. Usage: DATABASE_MIGRATION_URL=... pnpm db:migrate
import { runMigrations } from "../src/server/db/migrations.ts";

const url = process.env.DATABASE_MIGRATION_URL;
if (!url) {
  console.error(
    "DATABASE_MIGRATION_URL is not set (owner/migration role connection).",
  );
  process.exit(1);
}
await runMigrations(url);
console.log("Migrations applied.");
