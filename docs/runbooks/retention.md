# Retention

Periods: `docs/decisions/ADR-0003-retention.md` (approved as DEC-009 on 2026-12-19).

The daily job `/api/cron/retention` (07:30 UTC, production only) calls `app.retention_sweep`. It
counts and logs (`retention.dry_run`) until `RETENTION_ENABLED=true`, then deletes:

- calculator sessions 30 days after they expired
- rate-limit counters older than 24 hours
- delivered outbox events after 30 days, dead ones after 90
- attribution touches older than 24 months

Turn it on after reviewing a few dry-run log lines.

`stale_lead_review` counts leads with no purchase and no activity for 24 months. They are not
deleted automatically, because the HubSpot contact must be deleted too. Until that is automated,
delete them by hand: remove the contact in HubSpot, then delete the organization's rows. The first
such leads appear in late 2028.

Customer requests to close an account come to support@loopleads.app (S6); handle them the same way.
