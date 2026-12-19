import "server-only";
import type { AppEvent, ReportKind } from "@/contracts/events";
import { tables, withOrg, type ScopedTx } from "@/server/db";
import { log } from "@/server/log";

export type EventInput = {
  reportRequestId?: string | null;
  kind?: ReportKind | null;
  /** Ids and short labels only; never email, names or free text. */
  data?: Record<string, string | number | boolean | null>;
};

/** Writes an event inside the caller's transaction, so it commits with the step it records. */
export async function recordEvent(
  tx: ScopedTx,
  organizationId: string,
  name: AppEvent,
  input: EventInput = {},
): Promise<void> {
  await tx.insert(tables.appEvent).values({
    organizationId,
    name,
    reportRequestId: input.reportRequestId ?? null,
    kind: input.kind ?? null,
    data: input.data ?? {},
  });
}

/**
 * Writes an event on its own, after the step already happened (page views, downloads,
 * provider callbacks). A failed write is logged and never breaks the customer's request.
 */
export async function trackEvent(
  organizationId: string,
  name: AppEvent,
  input: EventInput = {},
): Promise<void> {
  try {
    await withOrg(organizationId, (tx) =>
      recordEvent(tx, organizationId, name, input),
    );
  } catch (error) {
    log.warn("event.write_failed", {
      name,
      reportRequestId: input.reportRequestId ?? null,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

export {
  eventMeasures,
  funnelMeasures,
  generationLatency,
  lateReports,
  retentionSweep,
} from "@/server/db";
