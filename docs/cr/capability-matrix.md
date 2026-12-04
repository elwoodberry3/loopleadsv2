# LL-CR-2026-001 capability matrix

Status: Phase 0 output, APPROVED 2026-12-03; rows updated as slices land (last: F1). Repository baseline: branch
`claude/slice-a-landing` at 6ca3863 (Slice 0 + Slice A, draft PRs #7 and #8, not merged).

Classifications (CR §7.4): **Compliant** · **Partial** · **Missing** · **Conflicting** ·
**Unverified**. "Planned" names the existing funnel slice or the proposed Foundation
slice (F1–F4, see [traceability.md](traceability.md)) that closes the gap.

Rules for this file:

- Every formal requirement ID in the CR (APP-, QR-, I18N-, SEC-, VAL-, VIS-) appears
  exactly once as a table row. `scripts/cr-check.ts` verifies this.
- Evidence paths in backticks exist in the repo (also checked). Paths that do not exist
  yet are written without backticks and marked "(new)".

## Summary

| CR | Overall | Main gap |
| --- | --- | --- |
| LL-CR-001 Application taxonomy | Partial | No campaign hosts, no protected namespace, no auth |
| LL-CR-002 Acquisition taxonomy | Partial | No channel classification, touch history, self-reported source |
| LL-CR-003 QR geo | Missing | No campaign registry or visitor geo |
| LL-CR-004 Bilingual | Partial (F1 done for landing, form, `/check`, privacy) | Email (D), report (C), dashboard still to localize; Spanish copy unreviewed |
| LL-CR-005 Stack | Compliant with 3 recorded conflicts | Neon, shadcn/Tremor, Framer Motion |
| LL-CR-006 Authenticated journey | Missing (planned Slice E + later) | Auth, entitlements, dashboard |
| LL-CR-007 Value layers | Partial (contract only) | No live data (D7, D8, D11 OPEN) |
| LL-CR-008 Visualization | Partial | SVG/CSS components exist; no state set, no charts |
| LL-CR-009 Monthly DFY | Missing | Not started (build plan Phase 6) |
| LL-CR-010 Recovery and retention | Partial | Consent + outbox exist; no lifecycle comms |
| §13 State model | Partial | Report-side states exist; commercial states missing |
| §14 Events | Partial | Client events exist; no server catalog |
| §17 Security | Partial | Strong on tenancy/PII; no auth, audit or admin yet |

## LL-CR-001 Application taxonomy

| ID | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| APP-001 | Partial | Public routes only: `src/app/[locale]/page.tsx`, `src/app/[locale]/check/page.tsx`, `src/app/[locale]/privacy/page.tsx`; dev route `src/app/dev/report-preview/page.tsx` is blocked in production. No protected namespace. Proposed `/app/*` in [route-registry.md](route-registry.md). | ADR-0004, Slice E |
| APP-002 | Missing | Landing copy is one message set per language in `src/content/messages/en.json`; no per-campaign variants. | F2 (campaign variants as config) |
| APP-003 | Compliant (by design) | Single deployment, shared use cases in `src/use-cases/intake/submit-lead.ts`; ADR-0004 keeps campaign hosts on the same app. | ADR-0004 |
| APP-004 | Partial | Attribution cookies set by `src/proxy.ts` via `src/use-cases/intake/landing-cookies.ts` are host-only. No subdomain handoff. | F3 |
| APP-005 | Partial (F1) | `ll_locale` cookie (1 year) via `src/i18n/routing.ts`; `<html lang>` per locale in `src/app/[locale]/layout.tsx`. Host-only until campaign hosts exist. | F3 (parent-domain cookie) |
| APP-006 | Partial | Tenant isolation is server-side (`src/server/db/scoped.ts`, RLS in `db/migrations/0001_security.sql`); no authentication exists yet. `/check` is gated by the httpOnly intake cookie. | Slice E |
| APP-007 | Missing | No entitlements or authenticated navigation. | Slice E, dashboard phase |
| APP-008 | Partial | `/check` redirect is a constant in `src/app/actions/submit-lead.ts` (no user-supplied destinations). Campaign destinations do not exist yet. | F3 (registry-only destinations) |
| APP-009 | Partial (F1) | Canonical + hreflang on `/` and `/privacy` (`src/i18n/metadata.ts`); `noindex` on `/check` and dev. No sitemap or robots file yet. | Later (sitemap, robots) |
| APP-010 | Missing | No campaign registry. | F2/F3 |

## LL-CR-002 Acquisition taxonomy (no formal IDs; tracked by section)

| Section | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| §4.2 24 channels representable | Missing | `attribution` table in `src/server/db/schema/index.ts` has no channel column. | F2 (`acquisition_channel` text + check against a versioned code list, not a PG enum, so new vectors need no destructive change) |
| §4.3 Fields | Partial | Present: utm\_source/medium/campaign/term/content, gclid, gbraid, wbraid, fbclid, landing\_path, referrer\_host, captured\_at. Missing: landing\_host, campaign\_id, placement\_id, self\_reported\_source, method, confidence, anonymous session id, msclkid/ttclid/li\_fat\_id. | F2 |
| §4.4 First touch never overwritten; last touch separate | Compliant | `attribution_touch` enum (first/last) and `recordLeadSubmission` in `src/server/intake/store.ts`; HubSpot first touch sent only for a new lead (`src/integrations/hubspot/contact-properties.ts`). Tested in `tests/integration/intake.test.ts`. | — |
| §4.4 Explicit unknown | Missing | Absent params are stored as nulls, not an explicit `unknown` channel. | F2 |
| §4.5 Context-aware landing | Missing | | F2 |
| §4.6 Agentic discovery readiness | Missing | No JSON-LD, llms.txt or canonical URLs. MCP/ACP: out of scope until separately evaluated (CR says so). | Later |
| §4.7 Multi-touch history, self-reported | Missing | Only first + last rows. | F2 |
| §4.8 Attribution failure never blocks | Compliant | Attribution parse errors are dropped by `src/domain/attribution/allowlist.ts`; submit still succeeds. | — |

## LL-CR-003 QR geographic attribution

| ID | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| QR-001 | Missing | No QR routes. | F3 (`/q/{code}` and `qr.` host) |
| QR-002 | Missing | No campaign or placement registry. | F2 (tables) / F3 |
| QR-003 | Missing | Server sees the IP only to hash it for rate limits (`src/server/security/rate-limit.ts`). | F3 (Vercel geo headers) |
| QR-004 | Missing | | F3 |
| QR-005 | Missing | | F3 |
| QR-006 | Missing | HubSpot properties are defined in `src/integrations/hubspot/schemas.ts`; no geo/campaign properties. | F3 |
| QR-007 | Compliant (by pattern) | Lead submit never depends on external calls (outbox in `src/server/outbox/store.ts`). Geo must follow the same rule. | F3 test E2E-003 |
| QR-008 | Compliant (rule) | CLAUDE.md "never store unknown as 0"; ADR-0006 extends it to geo. | F3 |
| QR-009 | Missing | | F3 |
| QR-010 | Compliant | No browser geolocation used anywhere. | — |

## LL-CR-004 Bilingual

| ID | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| I18N-001 | Compliant (F1) | next-intl 4.16.2: `src/i18n/routing.ts`, `src/i18n/request.ts`, catalogs in `src/content/messages/es.json` and English. | — |
| I18N-002 | Partial (F1) | Landing, form, consent, `/check`, privacy and 404 copy in the catalogs; form errors are codes (`src/contracts/lead-form.ts`). Report components (dev preview only) still hold inline English. | Slice C (report) |
| I18N-003 | Compliant (F1) | Switcher in the header (`src/components/ui/language-switcher.tsx`), visible without scrolling at 360/768/1280 (`tests/e2e/i18n.spec.ts`). | — |
| I18N-004 | Partial (F1) | Persists on the main host via `ll_locale`. | F3 (parent-domain cookie) |
| I18N-005 | Compliant (F1) | `lead.locale` (`db/migrations/0003_locale.sql`), latest language wins; HubSpot `ll_locale`. Tested in `tests/integration/intake.test.ts`. | — |
| I18N-006 | Missing | No email yet. | Slice D |
| I18N-007 | Missing | Report formatting hard-coded `en-US` in `src/components/report/format.ts`. | Slice C |
| I18N-008 | Compliant (F1) | Switching keeps the intake session and never creates a second lead (E2E-016 in `tests/e2e/i18n.spec.ts`). | — |
| I18N-009 | Partial | F1 pages show no dates or numbers; report components still fixed to `en-US` (`src/components/report/report-view.tsx`). | Slice C |
| I18N-010 | Compliant (F1) | `tests/unit/i18n.test.ts` fails CI on missing keys, empty strings or mismatched placeholders. | — |

## LL-CR-005 Stack governance

Full audit: [stack-audit.md](stack-audit.md).

| Layer | Status | Note |
| --- | --- | --- |
| Next.js App Router | Compliant | 16.4.6 |
| Vercel | Compliant | `vercel.json` |
| Tailwind | Compliant | 4.3.5, token-locked in `src/styles/tokens.css` |
| shadcn/ui | Conflicting | Own components in `src/components/ui/button.tsx` etc. Keep ours (X3). |
| Neon | Conflicting | Supabase APPROVED (`docs/decisions/ADR-0002-database.md`). Keep (X1). |
| Drizzle | Compliant | 0.45.4 |
| Zod | Compliant | 4.6.7 |
| Server Actions | Compliant | `src/app/actions/submit-lead.ts` |
| next-intl | Missing | ADR-0005 |
| Resend + React Email | Unverified | APPROVED provider; not integrated yet (Slice D). |
| IP geo provider | Missing | ADR-0006 proposes Vercel request headers. |
| Recharts / Tremor | Missing / Conflicting | ADR-0008: Recharts only if a chart needs it; no Tremor (X3). |
| React Simple Maps | Missing | Deferred until VIS-003 is scheduled. |
| Framer Motion | Conflicting | CSS-only animation APPROVED (X2). |

## LL-CR-006 Authenticated journey (no formal IDs)

| Section | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| §8.2 Segmentation | Partial | `org_kind` prospect/customer and `membership_role` owner/member exist; no internal/admin roles. | Slice E, ops phase |
| §8.3 Entitlement matrix | Missing | DEC-006 OPEN; tiers OPEN. | Slice E |
| §8.4 Conversion flow | Missing (planned) | Funnel decisions O8–O9 APPROVED. | Slice E |
| §8.5 Magic link; webhook-only grants | Missing (rule exists) | CLAUDE.md: only a verified Stripe webhook grants access. Auth provider D20 OPEN. | Slice E |
| §8.6 Dashboard IA | Missing | | Dashboard phase |
| §8.7 Cross-tenant denial | Partial | RLS tests in `tests/integration/tenancy.test.ts`; no user-level tests yet. | Slice E |

## LL-CR-007 Value intelligence

| ID | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| VAL-001 | Partial | Contract has score + benchmark with evidence labels (`src/contracts/report-snapshot.ts`); cohort/sample-size fields missing. Scoring OPEN (D8). | Contract v2 |
| VAL-002 | Partial | Anonymised leaderboard in the contract and `src/components/report/leaderboard.tsx`. | Slice C + Phase 3 |
| VAL-003 | Missing | Strong/Weak/Missing/Unknown status not modelled. | Contract v2 |
| VAL-004 | Partial | `gaps` section exists (`src/components/report/gaps.tsx`). | Phase 3 |
| VAL-005 | Partial | Representative Q&A only; no versioned prompt library. | Phase 3 (D7) |
| VAL-006 | Missing | | Phase 3 |
| VAL-007 | Missing | Needs repeated scans (monthly). | Monthly phase |
| VAL-008 | Partial | `premiumPreviews` placeholders in the contract. | Slice C |

## LL-CR-008 Visualization

| ID | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| VIS-001 | Partial | Score display in `src/components/report/score-summary.tsx`; no gauge with state set. | Slice C |
| VIS-002 | Partial | `src/components/report/leaderboard.tsx` (server-rendered widths). | Slice C |
| VIS-003 | Missing | | Later (ADR-0008) |
| VIS-004 | Missing | | Phase 3 |
| VIS-005 | Missing | | Monthly phase |
| VIS-006 | Missing | | Phase 3 |
| VIS-007 | Missing | | Dashboard phase |
| VIS-008 | Missing | | Monthly phase |
| VIS-009 | Missing | | Monthly phase |
| VIS-010 | Missing | | Monthly phase |
| VIS-011 | Missing | | Phase 3 |

Cross-cutting: `src/components/report/metric-value.tsx` already renders `UNAVAILABLE` as
text, never 0 (Compliant with §10.5's zero rule). Loading/empty/insufficient/stale/partial/
error/restricted states are not defined (ADR-0008).

## LL-CR-009 Monthly service (no formal IDs)

All sections **Missing**. Blocked on DEC-007, DEC-012, DEC-013, DEC-015 and staffing
(build plan Phase 6 gate). Credential collection rule (§11.3) is recorded as a standing
rule for the onboarding design.

## LL-CR-010 Recovery and retention

| Section | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| §12.2 Recovery matrix | Missing | Calculator resume is planned via the intake cookie (Slice B). | B, D, later |
| §12.3 Anonymous recovery | Partial | First-party attribution cookie only; no retargeting. | Later |
| §12.4 Lifecycle rules | Partial | Marketing vs transactional consent stored separately (`consent` table with per-language `CONSENT_TEXT_VERSION` in `src/content/locales.ts`). No sequences. | DEC-014 |
| §12.5 Onboarding comms | Missing | | Slice E |
| §12.6–12.10 | Missing | | Later |

## §13 State model, §14 events, §15–16 data and reliability

| Section | Status | Evidence / gap |
| --- | --- | --- |
| §13 Separate state dimensions | Partial | Separate enums exist: `intake_status`, `report_request_status`, `scan_run_status`, `delivery_status`, `outbox_status`. Purchase/account/subscription/service/engagement/risk missing. See [state-model.md](state-model.md). |
| §13.3 Transition audit | Missing | No transition log table. |
| §14.1–14.3 Event catalog + envelope | Partial | Client events `lead_form_view`, `lead_form_submit` in `src/components/landing/analytics.ts`; no server events. See [event-catalog.md](event-catalog.md). |
| §15.2 Integrity | Partial | UUIDs, same-org FKs, immutable snapshots (trigger in `db/migrations/0001_security.sql`), versioned migrations with downs in `db/migrations/down/`. Retention PROPOSED in `docs/decisions/ADR-0003-retention.md`. |
| §15.3 CRM not a prerequisite | Compliant | Outbox; tested in `tests/integration/outbox.test.ts`. |
| §16.1 Integration standards | Partial | HubSpot: Zod-validated responses, timeout, bounded retries (`src/domain/outbox/retry-policy.ts`), idempotent dedupe key. No correlation ids or alerting. |
| §16.2 Async processing | Partial | Outbox + cron (`src/app/api/cron/outbox/route.ts`); durable job service D5 PROPOSED. |

## §17 Security

| ID | Status | Evidence / gap | Planned |
| --- | --- | --- | --- |
| SEC-001 | Partial | Server-side checks only; no auth yet. | Slice E |
| SEC-002 | Compliant (prospect level) | RLS via `withOrg` (`src/server/db/scoped.ts`), tested in `tests/integration/tenancy.test.ts`. Business-level ownership arrives with memberships. | Slice E |
| SEC-003 | Compliant | DB and integration modules import `server-only` (e.g. `src/server/db/client.ts`); only `NEXT_PUBLIC_GTM_ID` is public. | — |
| SEC-004 | Partial | Cron route verifies a bearer secret with constant-time compare (`src/use-cases/outbox/cron.ts`). No inbound webhooks yet (Stripe in Slice E). | Slice E |
| SEC-005 | Compliant | Zod on form input (`src/contracts/lead-form.ts`) and attribution params. | — |
| SEC-006 | Missing | No audit log. | F4 (`app_event`) + Slice E audit table |
| SEC-007 | Compliant | Honeypot, minimum fill time, Postgres rate limits (`src/use-cases/intake/submit-lead.ts`). | — |
| SEC-008 | Missing (planned) | Private storage + signed URLs planned in Slice D. | Slice D |
| SEC-009 | Missing | No admin surface. Runtime DB role has no BYPASSRLS (`docs/decisions/ADR-0002-database.md`). | Ops phase |
| SEC-010 | Compliant | `src/server/log.ts` redacts emails; integration tests assert no email in logs. | — |
| SEC-011 | Partial | All report text is rendered as React text (no raw HTML injection anywhere in `src/`). AI-generated content not ingested yet. | Slice C |
| SEC-012 | Missing | No cross-domain identity yet; ADR-0004 keeps session cookies host-only and never moves identity across hosts. | F3 |

## Conflicts with APPROVED decisions

| # | CR says | Approved / rule | Recommendation |
| --- | --- | --- | --- |
| X1 | Neon Postgres | Supabase (ADR-0002, APPROVED 2026-11-28) | Keep Supabase; CR §1.3 forbids needless replacement. |
| X2 | Framer Motion | CSS-only animation (APPROVED) | Keep CSS-only; ADR if a visual truly needs JS motion. |
| X3 | shadcn/ui, Tremor | Own token-locked components; default Tailwind palette removed | Keep ours; Tremor ships its own palette and would fight tokens. |
| X4 | SMS/RCS flows | No phone number field | SMS out of scope until DEC-014 + compliance approval. |
| X5 | $80 Advanced Report | Tiers and prices OPEN | Price only from the Stripe Price ID; never hard-coded. |
| X6 | Recurring scans | No free monthly re-scan promise | Compatible: paid monthly entitlement only. |
| X7 | Spanish legal/consent copy | Consent/privacy text DRAFT | Spanish ships DRAFT until a named reviewer approves. |
| X8 | Campaign subdomains live | Funnel preview-only (`FUNNEL_ENABLED`) | Subdomains also flag-gated. |
| X9 | Source doc examples `loopleads.com/r/{zone}` | `/r/{token}` reserved for 24-hour report links (Slice D); domain is `loopleads.app` | QR paths use `/q/{code}` (ADR-0004). |
| X10 | Source doc: animated counters (react-countup) | No numeric count-ups (funnel plan C4) | Final values server-rendered; no count-ups. |
| X11 | Source doc: "real prompts people are typing", "bottom 40%" | CR §9.3/§9.6 and the no-fabrication rule | Prompts labelled "plausible" unless volume data exists; percentiles only with cohort + sample size. |
| X12 | Acquisition source: `?cid=` CRM id pass-through, IP deanonymization vendors | No PII in URLs; no raw IP retained | Only opaque, non-reversible ids in URLs; no deanonymization vendors. |
