# ADR-0006: Acquisition taxonomy, campaign registry and approximate geography

Date: 2026-12-03. Status: **APPROVED** (owner, 2026-12-03; LL-CR-2026-001 Phase 0). Resolves DEC-005
(design; the registry owner is still to be named). Requirements: LL-CR-002 §4, QR-001…QR-010, SEC-010.

## Context

The `attribution` table stores first and last touch with UTM fields, four click ids,
landing path and referrer host. It has no channel classification, campaign/placement ids,
landing host, method, confidence, self-reported source or explicit unknown. There is no
campaign registry and no geography. The IP is used only as a keyed hash for rate limits.

## Decision (proposed)

### Channel classification

- A pure function `classifyTouch(input) → { channel, method, confidence }` in
  `src/domain/attribution/classify.ts` (new). `channel` is one of the 24 CR codes
  (`ACQ-01`…`ACQ-24`) or `unknown`. `method` is `registry` | `click_id` | `utm` |
  `referrer` | `self_reported` | `none`; `confidence` is `high` | `medium` | `low`.
- Rules in priority order: registry code (QR, events, direct mail) → platform click id
  (gclid/gbraid/wbraid/msclkid → paid search; fbclid/ttclid/li\_fat\_id → paid social) →
  `utm_medium`/`utm_source` mapping table → referrer host lists (search engines, LLM
  hosts, social, communities) → no signal = `unknown` (never "direct" unless the
  classifier has positive evidence; CR §4.8 "unknown is not verified").
- The code list is a versioned TypeScript constant + DB `text` column with a CHECK built
  from it, so adding ACQ-25 is an additive migration, not an enum rewrite.

### Data (all additive)

- `attribution` gains: `landing_host`, `channel`, `classifier_version`, `method`,
  `confidence`, `campaign_id`, `placement_id`, `msclkid`, `ttclid`, `li_fat_id`.
- `attribution_touch` enum gains `touch` (each further landing); first/last stay as is,
  so first touch is never overwritten and history is append-only (capped per lead).
- `lead.self_reported_source` (optional select, code list incl. "other") — never free
  text in v1, so it can't carry PII.
- `campaign` (code, name, channel, default locale, landing variant key, active window) and
  `placement` (code, campaign, city, region, market cluster, method `campaign_registry`)
  — global, owner-managed tables with no personal data; edited by migration or a later
  ops screen.

### Approximate visitor geography

- Source: **Vercel request geo headers** (`x-vercel-ip-city`, `-country-region`,
  `-country`). No new vendor, no extra network call, no added latency, no raw IP stored.
  City values are URL-encoded and validated against a length/charset schema.
- Stored per touch in `visitor_geo` (new): city, region, country, method
  `ip_geolocation`, `approximate = true`, `confidence = null` (Vercel gives none; QR-009).
  Missing headers → row with nulls and reason `unavailable` (QR-008). Local dev and tests
  have no headers, which exercises the unknown path (E2E-003).
- **Three geographies stay separate** (CR §5.3): placement geo lives on `placement`,
  visitor geo on `visitor_geo`, business geo on `location`. No code path copies one into
  another; the report and maps label which one they show.
- Raw IP is never stored; the existing keyed hash for rate limits is unchanged.

### CRM

HubSpot properties (to create in the test portal): `ll_channel`, `ll_campaign`,
`ll_placement`, `ll_placement_city`, `ll_visitor_city_approx`, `ll_locale`. First-touch
values are sent once (as today). Sync stays on the outbox (retryable, idempotent).

## Consequences

- Placement-level QR codes give reliable zone comparison; universal QR gives directional
  data only. Reports must say "approximate" wherever visitor geo appears.
- Privacy notice must mention approximate location from network data (DRAFT copy update).
- Classifier rules need maintenance as referrer hosts change; versioned so old rows keep
  their meaning.

## Alternatives considered

- MaxMind/IPinfo lookup: better accuracy and connection type, but a vendor, a licence and
  sending IPs to a third party or shipping a database. Revisit only if Vercel geo proves
  too coarse for DFW clusters.
- Browser Geolocation API: requires a prompt; CR QR-010 forbids requiring it.
