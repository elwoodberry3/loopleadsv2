// Rolls back migrations. Usage: pnpm db:rollback [steps|all]   (default: 1)
import { rollbackMigrations } from "../src/server/db/migrations.ts";

const url = process.env.DATABASE_MIGRATION_URL;
if (!url) {
  console.error(
    "DATABASE_MIGRATION_URL is not set (owner/migration role connection).",
  );
  process.exit(1);
}
const arg = process.argv[2] ?? "1";
const steps = arg === "all" ? "all" : Number.parseInt(arg, 10);
if (steps !== "all" && (!Number.isInteger(steps) || steps < 1)) {
  console.error(`Invalid steps: ${arg}`);
  process.exit(1);
}
const done = await rollbackMigrations(url, steps);
console.log(
  done.length ? `Rolled back: ${done.join(", ")}` : "Nothing to roll back.",
);
