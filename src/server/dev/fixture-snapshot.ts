import { readFileSync } from "node:fs";
import path from "node:path";
import {
  reportSnapshotSchemaV1,
  type ReportSnapshot,
} from "@/contracts/report-snapshot";

/**
 * Development-only: reads the demonstration snapshot from tests/fixtures on disk.
 * It is read, not imported, so src/ never imports tests/ and the fixture is not
 * bundled. next.config.ts also excludes tests/** from production output traces.
 * Synchronous on purpose: the dev preview is a static server render.
 */
export function loadFixtureSnapshot(): ReportSnapshot {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Fixture snapshots are not available in production.");
  }
  // Dev-only read: tell Turbopack not to trace it (which would pull the whole
  // project, fixtures included, into production server output).
  const file = path.join(
    /*turbopackIgnore: true*/ process.cwd(),
    "tests",
    "fixtures",
    "desoto-hvac.json",
  );
  const snapshot = reportSnapshotSchemaV1.parse(
    JSON.parse(readFileSync(file, "utf8")),
  );
  if (snapshot.dataMode !== "fixture") {
    throw new Error("The dev fixture must have dataMode 'fixture'.");
  }
  return snapshot;
}
