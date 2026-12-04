# LL-CR-2026-001 traceability

Status: slice order revised by the owner on **2026-12-04**: revenue path first. Order is now
0, A, F1 (all merged) → Phase 2b scan spike → B → C → D → E → F2 → F3 → F4 → later phases.
The table below keeps its original rows; read F2–F4 as coming after E. Maps requirements →
slice → test.

## Slice order

| Order | Slice | Scope | CRs | Gate / blocking decisions |
| --- | --- | --- | --- | --- |
| 0, A | Database, landing | Merged (#7, #8). Compatible with the CR; no rework. | — | — |
| F1 | i18n foundation | next-intl; extract landing/consent/form/category copy into `en` and `es` catalogs; `/es`; language switcher; `lead.locale`; HubSpot `ll_locale`; CI key-parity check; ES axe + layout e2e | 004, 001 (APP-005, APP-009) | Merged (#10). Spanish reviewer named before any Spanish leaves preview |
| F2 | Acquisition v2 | Channel classifier (24 + unknown); `landing_host`, `campaign_id`, `placement_id`, method, confidence, extra click ids; `campaign` + `placement` registry tables; append-only touch history; optional self-reported source on the form; campaign landing variants as config | 002, 001 (APP-002, APP-010) | ADR-0006 |
| F3 | QR, subdomains, geo | `/q/{code}` + `qr.`/`alpha.` host routing in `src/proxy.ts`; Vercel geo headers → approximate visitor geo; parent-domain attribution/locale cookies; HubSpot geo + campaign properties | 001, 003 | ADR-0004, ADR-0006, DEC-001/002/005; DNS for subdomains |
| F4 | Event spine | `app_event` table + v1 envelope; server emitters; client events renamed to catalog names; transition log | §13, §14, SEC-006 | ADR-0007 |
| B | Calculator | As planned, bilingual, emits catalog events | 004, 010 (§12.2 calculator resume) | — |
| C | Scan job, calculating screen, free results | As planned + localized report formatting + visualization state set | 007, 008 (part) | D5, D7, D8, D11 |
| D | Email + download | As planned + bilingual React Email templates | 004 (I18N-006/007) | Storage, D21 |
| E | Checkout, auth, premium | As planned + entitlement table shaped for the §8.3 matrix | 006 | D20, DEC-004, DEC-006/007 |
| Later | Dashboard, value layers, visualization, monthly ops, lifecycle | | 006–010 | DEC-008…018 |

**CR Phase 1 exit gate** ("bilingual acquisition journey preserves campaign and
geographic context through lead creation") moves later with F2–F3; it is met after F1–F3, verified by E2E-001…005
(up to lead creation; the free-report half waits for Slice C).

## Requirement → slice → verification

| Requirement | Slice | Verification |
| --- | --- | --- |
| APP-001, APP-006, APP-007 | E | Protected-route e2e; unauthenticated → 401/redirect; nav renders by entitlement |
| APP-002, APP-010 | F2 | Unit: variant config resolves by campaign; integration: new campaign row needs no code |
| APP-003 | F3 | Architecture: campaign hosts call the same use cases (lint boundary test) |
| APP-004, SEC-012 | F3 | E2E-005 |
| APP-005, I18N-004, I18N-008 | F1 | E2E-016 |
| APP-008 | F3 | Unit: unknown code → 404, never a redirect to a supplied URL |
| APP-009 | F1 | Unit: metadata has canonical + hreflang; noindex on funnel-internal pages |
| QR-001…QR-010 | F2/F3 | E2E-003, E2E-004; integration: geo stored with `approximate=true`; outage → lead still created |
| I18N-001, I18N-002, I18N-010 | F1 | CI key-parity script; lint rule banning string literals in `src/components/landing` JSX text (if feasible without weakening rules) |
| I18N-003 | F1 | e2e: switcher visible without scroll at 360 px |
| I18N-005, I18N-006 | F1, D | Integration: lead.locale stored; email template chosen by locale |
| I18N-007, I18N-009 | C, D | Unit: formatters by locale |
| §4 acquisition | F2 | Unit: classifier table test for all 24 codes + unknown; integration: first touch immutable |
| §13 | F4+ | Unit: transition tables reject invalid transitions |
| §14 | F4 | Integration: duplicate `event_id` ignored; no PII keys in properties (schema test) |
| SEC-001…SEC-012 | see matrix | [capability-matrix.md](capability-matrix.md) |
| VAL-001…VAL-008, VIS-001…VIS-011 | C, Phase 3, monthly | Contract tests + component state tests |

## Mandatory e2e scenarios (CR §20.2)

| Test | Slice | Notes |
| --- | --- | --- |
| E2E-001 | F3 → C | English QR visitor; lead-creation half in F3, report half in C |
| E2E-002 | F3 → C | Spanish QR visitor |
| E2E-003 | F3 | No geo headers → visitor geo `unknown`, placement null, lead created |
| E2E-004 | F3 | Placement QR → registry geo kept even when visitor geo differs |
| E2E-005 | F3 | Campaign host → main host keeps first touch and locale |
| E2E-006 | B | Resume via intake cookie |
| E2E-007 | E | Stripe test mode + mocked signed webhook |
| E2E-008 | E | Replayed webhook is a no-op (dedupe table) |
| E2E-009 | E | Existing account, second product |
| E2E-010 | E | Denied without entitlement |
| E2E-011 | Monthly phase | Blocked on DEC-007 |
| E2E-012 | Monthly phase | Blocked on DEC-012 |
| E2E-013 | Monthly phase | |
| E2E-014 | Monthly phase | |
| E2E-015 | Monthly phase | Blocked on DEC-015 |
| E2E-016 | F1 (done) | `tests/e2e/i18n.spec.ts` (journey) + `tests/integration/intake.test.ts` (one lead, locale updated) |
| E2E-017 | A (exists) | Covered today by `tests/integration/outbox.test.ts` (HubSpot failure still redirects); add an e2e wrapper in F4 |
| E2E-018 | C | Job failure + retry, no duplicate snapshot |
| E2E-019 | Phase 3 | Benchmark hidden with reason when sample too small |
| E2E-020 | E | Cross-tenant attempt denied (RLS already tested at DB level) |
| E2E-021 | Lifecycle phase | Blocked on DEC-014 |
| E2E-022 | Monthly phase | Needs F2 attribution + subscriptions |
| E2E-023 | Phase 3 | Old snapshots keep their methodology version |
| E2E-024 | Phase 3 | Reduced-motion pattern already exists in `tests/e2e/support/a11y.ts` |
