import "server-only";
import type { AlertKind } from "@/contracts/alerts";
import { tables, withOrg } from "@/server/db";
import { log } from "@/server/log";

/**
 * Queues one alert email (outbox, provider "resend", kind "resend.email.alert"). The
 * dedupe key makes repeats for the same subject a no-op. Never throws.
 */
export async function queueAlert(
  organizationId: string,
  alert: AlertKind,
  subject: string,
  payload: { reportRequestId?: string | null; detail?: string | null } = {},
): Promise<string | null> {
  try {
    const [row] = await withOrg(organizationId, (tx) =>
      tx
        .insert(tables.integrationEvent)
        .values({
          organizationId,
          provider: "resend",
          kind: "resend.email.alert",
          dedupeKey: `alert.${alert}:${subject}`,
          payload: {
            alert,
            reportRequestId: payload.reportRequestId ?? null,
            detail: payload.detail?.slice(0, 120) ?? null,
          },
        })
        .onConflictDoNothing({ target: tables.integrationEvent.dedupeKey })
        .returning({ id: tables.integrationEvent.id }),
    );
    if (row) log.warn("alert.queued", { alert, subject });
    return row?.id ?? null;
  } catch (error) {
    log.error("alert.queue_failed", { alert, error });
    return null;
  }
}
