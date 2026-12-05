# Event catalog v1

Status: **APPROVED** (ADR-0007, owner 2026-12-03). Source of truth for analytics events. Every event has an
owner slice and a home: **server** (written to `app_event` by a use case, authoritative)
or **client** (pushed to `window.dataLayer` for GTM, landing pages only).

## Envelope (server events)

| Field | Type | Notes |
| --- | --- | --- |
| `event_id` | uuid | Unique; duplicate inserts are ignored (idempotency) |
| `event_name` | text | From this catalog only |
| `schema_version` | text | `"1.0"` |
| `occurred_at` | timestamptz | |
| `organization_id` | uuid | RLS scope (every row is org-owned) |
| `lead_id`, `business_id`, `customer_id` | uuid, nullable | Ids only |
| `attribution_id` | uuid, nullable | Points at the touch that applies |
| `intake_session_id` | uuid, nullable | CR's `session_id`; never the cookie token |
| `locale` | `en` \| `es` | |
| `environment` | `production` \| `preview` \| `development` \| `test` | Keeps test and prod analytics apart |
| `correlation_id` | text | Request id |
| `properties` | jsonb | Validated per event by a Zod schema; no PII keys allowed |

PII rules: no email, name, phone, free text, raw IP, street address or token in any event
(client or server). Self-reported source is stored on the attribution row, not in events.

## Events

| Event | Home | Trigger | Slice | Today |
| --- | --- | --- | --- | --- |
| acquisition_landed | server | Landing request with a valid touch (proxy → use case) | F4 | — |
| qr_landing_received | server | `/q/{code}` resolved (not proof of a physical scan) | F3/F4 | — |
| language_selected | client + server | Explicit switcher use | F1 | Client event live (F1); server event in F4 |
| lead_submitted | server | Lead created or updated | F4 | Client `lead_form_submit` (rename to `lead_form_submitted` client-side) |
| calculator_started | server (browser dataLayer copy in B) | First step shown | B | — |
| calculator_progress_saved | server (browser dataLayer copy in B) | Step saved with "Save for later"; carries `step` | B | — |
| calculator_completed | server (browser dataLayer copy in B) | Review submitted | B | — |
| free_report_requested | server | Request queued | C | — |
| free_report_generated | server | Snapshot written | C | — |
| free_report_viewed | server | Authorized view | C/D | — |
| premium_offer_viewed | server | Offer block rendered for a session | C | — |
| checkout_started | server | Checkout session created | E | — |
| payment_succeeded | server | Verified webhook only | E | — |
| payment_failed | server | Verified webhook only | E | — |
| entitlement_granted | server | Entitlement row created | E | — |
| account_activated | server | First successful sign-in | E | — |
| premium_report_viewed | server | Authorized view | E | — |
| monthly_service_interest | server | "Hire us" request | Monthly | — |
| subscription_activated | server | Verified webhook | Monthly | — |
| onboarding_completed | server | Required steps done | Monthly | — |
| meeting_booked | server | Provider confirmation | Monthly | — |
| service_work_completed | server | Work item → Completed | Monthly | — |
| monthly_report_delivered | server | Delivery record sent | Monthly | — |
| subscription_renewed | server | Verified webhook | Monthly | — |
| subscription_cancelled | server | Verified webhook | Monthly | — |
| referral_converted | server | Verified conversion | Later | — |

Existing client events (PII-free, tested in `tests/e2e/landing.spec.ts`):
`lead_form_view` (locale), `lead_form_submit` (locale + category slug) and, since F1,
`language_selected` (locale).

## Delivery

- Server events are rows; reporting reads them. Forwarding to GTM server-side / ad
  platforms is a later decision and would go through the outbox (failed delivery
  detectable and retryable, §14.5).
- Financial events come only from verified webhooks; `event_id` derives from the provider
  event id so duplicates collapse.
