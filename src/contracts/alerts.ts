import { z } from "zod";

/**
 * Operational alerts (S8, NFR-009/010): emailed to ALERT_EMAIL through the outbox, ids only.
 * One alert per subject (dedupe key), so a stuck report or event alerts once.
 */
export const ALERT_KINDS = [
  "outbox_dead",
  "scan_failed",
  "report_late",
  "refund_issued",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const alertPayloadSchema = z.object({
  alert: z.enum(ALERT_KINDS),
  reportRequestId: z.uuid().nullable(),
  /** Short machine labels: an event kind, an error code, "free" or "full". */
  detail: z.string().max(120).nullable(),
});
export type AlertPayload = z.infer<typeof alertPayloadSchema>;
