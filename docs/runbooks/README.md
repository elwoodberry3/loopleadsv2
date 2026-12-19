# Runbooks

Step-by-step procedures for running LoopLeads in production (S8, change request §16 and §20).
Each assumes access to Vercel, Supabase, Stripe, Resend and GitHub for this project. Never paste
keys into tickets, chat or logs.

| When | Runbook |
| --- | --- |
| An alert email arrives | [alerts.md](alerts.md) |
| A report is stuck or failed | [rerun-report.md](rerun-report.md) |
| An email or HubSpot sync gave up | [replay-outbox.md](replay-outbox.md) |
| A migration has to be undone | [rollback-migration.md](rollback-migration.md) |
| Data was lost or damaged | [restore-database.md](restore-database.md) |
| The retention job, and deleting old leads | [retention.md](retention.md) |
| Going live, and every release after | [release-checklist.md](release-checklist.md) |

Logs: Vercel → project → Logs. Every line is JSON with an `event` name and ids only (no email or
names; `src/server/log.ts` redacts). Search by `reportRequestId`, `scanRunId`, `purchaseId` or
`eventId` to follow one report through payment, scan, PDF and email (NFR-009).
