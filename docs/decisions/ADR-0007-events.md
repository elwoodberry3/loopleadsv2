# ADR-0007: Server-side event spine

Date: 2026-12-03. Status: **APPROVED** (owner, 2026-12-03; LL-CR-2026-001 Phase 0). Requirements: CR §13.3,
§14, SEC-006, §16.1 correlation ids.

## Context

Today only two client events exist (`lead_form_view`, `lead_form_submit`, PII-free, in
GTM's dataLayer on the landing page). The CR asks for a versioned catalog of 26 events,
an envelope, server-verified financial events, deduplication and test/prod isolation.

## Decision (proposed)

1. `app.app_event` table (org-scoped, RLS like every other table) holding the envelope in
   [docs/cr/event-catalog.md](../cr/event-catalog.md). `event_id` is unique; inserts use
   `ON CONFLICT DO NOTHING`, so retries never double count. Provider-driven events derive
   `event_id` from the provider's event id.
2. Events are written **inside the same transaction** as the state change they describe
   (e.g. lead upsert + `lead_submitted`), so an event exists if and only if the change
   committed.
3. `app.state_transition` (same migration) records every lifecycle transition for audit
   (see [docs/cr/state-model.md](../cr/state-model.md)).
4. Each event has a Zod schema for `properties` that rejects PII keys; a unit test walks
   every schema.
5. `environment` comes from `VERCEL_ENV` (or `test`), so preview and test data never mix
   with production reporting.
6. Client dataLayer events stay landing-only and PII-free; they are a mirror for ad
   platforms, not the source of truth.
7. Forwarding server events to external analytics is a later decision, through the outbox.
8. Retention: follows ADR-0003 (events hold ids only; proposed 24 months).

## Consequences

- KPIs (§14.4) can be computed with SQL over one table, segmented by locale, channel and
  campaign via `attribution_id`.
- Write volume is small (a handful of rows per visitor) and fits Postgres comfortably.
