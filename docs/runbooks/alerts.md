# Alerts

Alerts go to `ALERT_EMAIL` through the outbox (subject `[LoopLeads alert] …`). Each names the
organization, report and a short detail. One alert per subject: the same stuck report or event
does not alert twice.

| Alert | Raised by | What to do |
| --- | --- | --- |
| An email or sync gave up (`outbox_dead`) | Outbox drain, when an event uses up its retries | Check the provider (Resend, HubSpot, Stripe) status and keys, then [replay-outbox.md](replay-outbox.md) |
| A report scan failed (`scan_failed`) | Free or full scan, on its last attempt | Check the `scan.failed` / `deep.failed` log line for the provider and code. A retired model shows as a provider error: change `OPENAI_SCAN_MODEL` / `GEMINI_SCAN_MODEL` in Vercel and redeploy. Then [rerun-report.md](rerun-report.md). A paid report is retried hourly and refunded at 24 hours automatically |
| A report is late (`report_late`) | Hourly check: free not Ready after 5 minutes, full not delivered 45 minutes after payment (DEC-011) | Open [rerun-report.md](rerun-report.md). The hourly check already restarts paid scans |
| A refund was issued (`refund_issued`) | Hourly check, 24 hours after an undelivered payment | Confirm in Stripe → Payments that the refund succeeded; find why the report failed (logs by `reportRequestId`) |

The late and refund checks run with the hourly `/api/cron/deep-watchdog`, so a late free report
alerts within about an hour. Without `ALERT_EMAIL` set, alerts are only logged (`alert.not_configured`).
