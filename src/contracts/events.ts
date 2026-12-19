/**
 * Application events (S8, change request §17.1). Each is written by the server when the
 * step really happens; payloads hold ids and labels only, never email or names.
 */
export const APP_EVENTS = [
  "account.registration.started",
  "account.registration.completed",
  "account.authentication.completed",
  "report.free.requested",
  "report.upgrade.selected",
  "payment.checkout.started",
  "payment.succeeded",
  "payment.failed",
  "report.generation.queued",
  "report.generation.started",
  "report.generation.completed",
  "report.generation.failed",
  "report.notification.sent",
  "report.notification.failed",
  "report.viewed",
  "report.downloaded",
] as const;
export type AppEvent = (typeof APP_EVENTS)[number];

/** Which report a generation or view event is about. */
export type ReportKind = "free" | "full";
