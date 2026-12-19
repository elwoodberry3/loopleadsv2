import "server-only";
import { retentionEnabled } from "@/server/config";
import { retentionSweep } from "@/server/events/store";
import { log } from "@/server/log";

/**
 * Daily retention job (DEC-009, ADR-0003 periods, owner 2026-12-19). Counts what is due,
 * and deletes it only when RETENTION_ENABLED=true; otherwise it is a dry run. Leads with no
 * purchase after 24 months are reported for review, never deleted here (their HubSpot
 * contact must be removed too; see docs/runbooks/retention.md).
 */
export async function runRetention(apply = retentionEnabled()) {
  const rows = await retentionSweep(apply);
  const counts = Object.fromEntries(rows.map((r) => [r.item, r.rows]));
  log.info(apply ? "retention.applied" : "retention.dry_run", counts);
  return { applied: apply, counts };
}
