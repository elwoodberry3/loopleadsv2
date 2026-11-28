/**
 * Demonstration snapshot for the report preview and tests. All values are example
 * data from the prototype (Ridgeline Air & Heat, HVAC, DeSoto TX). Names and answer
 * texts the prototype did not provide are obvious placeholders, not simulated output.
 *
 * The data lives in desoto-hvac.json so the dev-only preview can read it from disk
 * without src/ importing tests/ (lint-enforced).
 */
import { reportSnapshotSchemaV1 } from "../../src/contracts/report-snapshot";
import raw from "./desoto-hvac.json" with { type: "json" };

export const desotoHvacRaw: unknown = raw;
export const desotoHvacSnapshot = reportSnapshotSchemaV1.parse(raw);
