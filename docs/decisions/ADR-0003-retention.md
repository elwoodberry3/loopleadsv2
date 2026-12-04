# ADR-0003: Personal data retention

Date: 2026-11-28. Status: **PROPOSED** — owner (and legal, if used) to approve before any
production deploy of the funnel. Nothing here is implemented as automatic deletion yet.

## Context

Funnel Slice A stores personal data: the lead's email, an optional business category,
consent answers, campaign attribution, a hashed session token and hashed rate-limit keys.
HubSpot receives the email and non-sensitive properties. The build plan's Phase 2 gate
requires retention rules to be drafted.

## Proposed periods

| Data | Where | Proposed retention | Why |
| --- | --- | --- | --- |
| Lead email (no purchase) | `app.lead` | 24 months after last activity, then delete the prospect organization and its rows | Follow-up on a free report has a long tail; two years is a common B2B norm |
| Lead email (customer) | `app.lead`, `app.app_user` | Life of the account + 6 years | Tax and payment records |
| Consent records | `app.consent` | As long as the lead exists, then 6 years | Proof of consent outlives the marketing relationship |
| Attribution touches | `app.attribution` | 24 months | Campaign analysis; no personal data in the values |
| Intake sessions | `app.intake_session` | Expire after 7 days (cookie lifetime); delete 30 days after expiry | Only needed to resume the calculator |
| Rate-limit buckets | `app.rate_limit_bucket` | Delete windows older than 24 hours | Keys are keyed hashes; only the current window matters |
| Outbox events (done) | `app.integration_event` | Delete 30 days after `processed_at` | Payload holds ids only, but rows are noise after delivery |
| Outbox events (dead) | `app.integration_event` | 90 days, then delete after review | Time to diagnose and replay |
| Report snapshots | `app.report_snapshot` | Same as the owning lead or account | Immutable; removed only with the organization |
| Server logs | Vercel | Platform default (no email or name is logged) | Redacted by `src/server/log.ts` |
| HubSpot contact | HubSpot | Follows HubSpot's own deletion when we delete the lead | Deletion must be sent to HubSpot too |

## Deletion on request

A person can ask for deletion at any time. The proposed process: delete the prospect
organization and every row that belongs to it (this runs as the owner role in a
maintenance job: the app role has no DELETE, and snapshots and consent are immutable by
trigger) and send a HubSpot contact deletion. To be
built with a purge job once the job service (D5) exists.

## Open questions for the owner

1. Are 24 months (prospects) and 6 years (customers) acceptable?
2. Do we expect EU/UK visitors? If so, a consent banner and a stricter review are needed.
3. Who handles deletion requests, and through which address?
