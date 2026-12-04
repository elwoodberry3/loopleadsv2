# Risk register (CR §23 reconciled)

Status: **PROPOSED**. CR risks R-001…R-017 cross-referenced to the funnel plan risks
(R1–R12, approved plan of 2026-11-28) and to controls already in code.

| CR risk | Severity | Existing control | Gap / mitigation | Slice |
| --- | --- | --- | --- | --- |
| R-001 Context lost between domains | High | First/last touch cookies + rows | Parent-domain attribution cookie; campaign hosts never hold sessions (ADR-0004) | F3 |
| R-002 IP geo read as placement | High | — | Three separate geo records; `approximate=true`; placement only from registry (ADR-0006) | F3 |
| R-003 Incomplete Spanish | High | — | CI key-parity check; ES e2e + axe; Spanish reviewer before release | F1 |
| R-004 Unauthorized premium access | Critical | Free projection built server-side (`src/domain/report/project.ts`); deep-key tests | Entitlement check per request | E |
| R-005 Duplicate payment processing | Critical | Funnel rule: only a verified webhook grants | Stripe event dedupe table | E |
| R-006 Misleading benchmarks | High | Evidence labels on every metric | Cohort/sample/method fields; hide below minimum (DEC-009) | Phase 3 |
| R-007 Unnecessary migration | High | This audit; X1–X3 keep the stack | ADR required for any swap | — |
| R-008 Visualization performance | Medium | Server-rendered SVG/CSS, no chart lib | Bundle budget in ADR-0008 | Phase 3 |
| R-009 CRM sync failure | High | Outbox, bounded retries, dead status (funnel R3, R8) | Alerting on dead rows | F4 |
| R-010 Service capacity | High | — | Owner per cycle; capacity in booking (DEC-012) | Monthly |
| R-011 Unauthorized marketing | High | Separate consent rows; marketing unticked by default; only opt-in sent to HubSpot | Suppression table + exit rules (DEC-014) | Lifecycle |
| R-012 AI results fluctuate | High | Dated, labelled observations in contract | Prompt execution records | C, Phase 3 |
| R-013 Provider access limits | High | Phase 2b spike gate (D7) | DEC-010 | 2b |
| R-014 Cross-business leakage | Critical | RLS + tenancy tests | User/membership tests | E |
| R-015 Uncontrolled agent scope | High | Plan mode + approval gates; this traceability | PR template lists CR ids | All |
| R-016 Incomparable history | High | Snapshot `schema_version` + methodology version; immutable snapshots | Trend charts disclose method changes | Phase 3 |
| R-017 Processing cost > revenue | High | D11 cost ceiling OPEN | Per-scan budget in job | C |

New risks found in Phase 0:

| ID | Risk | Mitigation |
| --- | --- | --- |
| P0-1 | `/r/` path collision (source doc QR examples vs Slice D report links) | QR uses `/q/{code}` |
| P0-2 | Subdomains cannot be exercised on `*.vercel.app` previews | `/c/{host}/…` preview alias; real hosts tested on a staging domain |
| P0-3 | next-intl prefix routing vs approved landing at `/` | `localePrefix: "as-needed"` keeps English at `/` |
| P0-4 | Machine-translated Spanish reaching users | Spanish strings carry a DRAFT flag; production build refuses DRAFT locales unless approved |
| P0-5 | Owner source folder holds plaintext credentials (`stand-up.txt`) | Not committed; owner to rotate and move them to a password manager |
| P0-6 | Daily cron on Hobby slows CRM retry | Pro plan or job service (D5) |
