# LoopLeads build plan

Status as of 2026-11-28. Source: Engineering Readiness Assessment (Phase 0),
https://claude.ai/artifact/9qWBogxLxWkigzoR5Sx9Hf

Each phase is a testable vertical slice. A phase starts only when its gate is met.
Labels: APPROVED, PROPOSED, OPEN. Nothing here decides an OPEN item.

## Open decisions that gate work

| ID | Decision | Blocks | Status |
| --- | --- | --- | --- |
| D1 | One name for the free product | Phase 2a (landing copy) | OPEN ("Free Local Visibility Report" placeholder in `src/content/product.ts`) |
| D2 | Database host | Phase 1 slice 1.3 | APPROVED: Supabase Postgres |
| D3 | ORM and migration tool | Phase 1 slice 1.3 | APPROVED (2026-11-28): Drizzle |
| D4 | n8n in or out of the scan pipeline | Phase 2b | OPEN |
| D5 | Durable job service | Funnel Slice C | PROPOSED: Inngest |
| D6 | Category list source | Phase 2 gate | APPROVED as interim (2026-11-28): curated list; final source OPEN |
| D20 | Auth: Supabase Auth vs a separate library | Phase 4 | APPROVED (ADR-0010): Supabase Auth, email code |
| — | File storage: Supabase Storage vs another private store | Phase 3 | OPEN |
| D7 | Which AI surfaces the free report measures, and how | Phase 2b | OPEN |
| D11 | Cost ceiling per free and paid report | Phase 2b | OPEN |
| D8 | Scoring spec v0 | Phase 3 | OPEN |
| D12–D14 | Launch tiers, prices, entitlement matrix | Phase 4 | OPEN |
| D15 | Account before or after payment | Phase 4 | Superseded by ADR-0010: account before payment |

The full list (D1–D24) is in section 13 of the assessment.

## Funnel owner decisions (APPROVED 2026-11-28)

| # | Decision | Funnel slice |
| --- | --- | --- |
| O1–O2 | Landing = short VSL + form; capture GTM/campaign source; email required, category optional | A |
| O3 | Create or update the HubSpot contact on submit (outbox; never blocks the visitor) | A |
| O4 | Stepped calculator next, with no payment step | B |
| O5–O6 | Honest calculating screen (real progress), then free results with locked paid sections | C |
| O7 | ~~Free report emailed as a 24-hour download link~~ Replaced 2026-12-11 by ADR-0010 (account-based delivery) | D |
| O8–O9 | ~~Stripe unlock; account setup, then premium report shown and emailed~~ Replaced 2026-12-11 by ADR-0010 (account before payment) | E |
| O10 | ~~Full report generated once; payment unlocks the same snapshot~~ Replaced 2026-12-10 by ADR-0009 (two-tier reports) | C, E |
| O11 | Premium Tailwind look with CSS animation | A–E |

Also approved 2026-11-28: funnel on preview deploys only until the Phase 2b gate
(`FUNNEL_ENABLED`); one prospect organization per lead with an httpOnly cookie session;
honeypot + timing + Postgres rate limits (no Turnstile); interim category list (D6); landing
at `/`; HubSpot outbox via `after()` + Vercel Cron (daily sweep).

Funnel slices: 0 database (merged), A landing (merged), B calculator, C job +
calculating screen + free results, D email + download, E checkout + activation + premium.

## Owner decisions 2026-12-10 (APPROVED): two-tier reports

See [ADR-0009](decisions/ADR-0009-two-tier-reports.md). Free baseline report (≤ $1 per scan)
after the calculator; paid deep report (≤ $15 per scan) only after verified payment, at
$79.99; Google Places approved for matching and profile data; failed paid scan = automatic
retry, then full refund if not delivered within 24 hours; ads scale only above 5% free-to-paid
conversion at about $2 per lead.

Revised order: scan spike round 2 (Gemini) → C free baseline report → D email → E payment +
deep report job → ad conversion tracking → F2–F4 and later phases.

## Change request LL-CR-2026-1211-001: accounts and report delivery (2026-12-11)

Decisions in [ADR-0010](decisions/ADR-0010-accounts-and-delivery.md) (APPROVED 2026-12-11):
reports live in the signed-in account; sign-up right after the calculator; Supabase Auth with
a one-time email code; email links never sign anyone in; one free report per business per
month; checkout for signed-in customers only. Supersedes O7, O8–O9, D15 and D20.

Slice plan (APPROVED 2026-12-11), from the Claude Doc "LoopLeads Slice Plan"
(https://claude.ai/artifact/XCTksp295MHsqfaWP6cMYH):

| Slice | Scope | Exit gate |
| --- | --- | --- |
| E1 | Stripe test checkout + signed webhook (PR #21, merged 2026-12-11) | Test purchase marks the purchase paid and queues the deep scan once (passed 2026-12-11) |
| R0 | Plan + ADR-0010 sign-off | Owner approves the plan and ADR-0010 (approved 2026-12-11) |
| S1 | Accounts and sign-in; Resend on loopleads.app; account email | Sign up, sign out, sign back in on another device to the same account |
| S2 | Sign-up checkpoint after the calculator; free report page behind sign-in; report-ready email; free limit | Registered customer gets a free report in the account and an email leading back to it |
| S3 | PDF from the snapshot in a background job; private storage; owner-only links | Only the owner can download; a failed save keeps the report out of ready |
| S4 | Deep report spec + engine (alongside S1–S3); Gemini spike round 2; $15 ceiling | Deep scan on staging under $15 with an immutable snapshot |
| S5 | Paid delivery: sign-in to buy, generating acknowledgement, ready email, retry then refund at 24 h | Pay, close the browser, later find the paid report with no second charge |
| S6 | Signed-in app: overview, library, report detail, account settings | Email links return customers to the right report; cross-account access refused |
| S7 | Public website + attribution through sign-up (alongside S5–S6) | Website and landing visitors reach the same account flow |
| S8 | Production accounts, security review, event spine (F4), NFR checks, release checklist | Acceptance criteria pass; leadership approves release |

F3 (QR, campaign subdomains, approximate geo) stays deferred; no CR requirement depends on it.

## Change request LL-CR-2026-001 (order and ADRs APPROVED 2026-12-03)

The owner supplied a platform-expansion change request (`docs/cr/LL-CR-2026-001.md`).
Phase 0 reconciliation: [capability matrix](cr/capability-matrix.md),
[traceability and proposed order](cr/traceability.md), [stack audit](cr/stack-audit.md),
[risk register](cr/risk-register.md), [route registry](cr/route-registry.md),
[event catalog](cr/event-catalog.md), [state model](cr/state-model.md), ADR-0004 to
ADR-0008. `pnpm cr:check` verifies the matrix covers every requirement id.

Order (revised by the owner 2026-12-04, revenue path first): Slices 0, A and **F1** i18n
(merged) → **Phase 2b scan spike** → funnel Slices B–E built bilingual → **F2** acquisition
v2 → **F3** QR, campaign hosts, approximate geo → **F4** event spine → dashboard, value layers, monthly service, lifecycle (gated by
DEC-004…018). Nothing in the CR changes an APPROVED decision without a new ADR; conflicts
are listed in the capability matrix (X1–X12).

## Phase 1 — Foundation and contracts

Goal: a scaffolded app with tokens, CI, the versioned report contract and a database
connection, with no external services and no product features.

### Slice 1.1 — Scaffold, tokens, CI (done, PR #2)

- Next.js (latest stable, App Router, strict TypeScript, `src/`), pnpm, ESLint, Prettier.
- Tailwind theme from the approved tokens in `src/styles/`; proposed extensions
  (orange.600, orange.100, good, bad) marked PROPOSED in comments.
- Inter and Inter Tight via `next/font`.
- Folder layout and import rule from `CLAUDE.md`, enforced by lint.
- GitHub Actions: install, lint, typecheck, test (Vitest), build.
- `.env.example` with names only.

Acceptance: all four checks pass locally and in CI; empty home page passes an axe check.

### Slice 1.2 — Report contract and fixtures (done, PR #2)

- `src/contracts/report-snapshot.ts`: Zod schema v1 for the canonical snapshot (metadata,
  scope, methodology version, score and benchmark, mention and first-choice frequency,
  engine coverage, review metrics, engine breakdown, representative Q&A, anonymized
  leaderboard, comparative signals, gaps, premium previews, limitations).
- Every metric: evidence label (`OBSERVED` | `ESTIMATED` | `UNAVAILABLE`), source,
  timestamp, nullable value.
- `src/domain/report/project.ts`: `toFreeProjection` and `toPremiumProjection`.
- `tests/fixtures/desoto-hvac.ts`: prototype values, `dataMode: "fixture"`.
- `/dev/report-preview` page (disabled in production) rendering the free projection with
  server components only.

Acceptance: unit tests prove the fixture validates, nulls stay null, and the free
projection contains no premium keys (deep key scan). Preview reads correctly with
JavaScript off and at 360 px width.

### Slice 1.3 — Database foundation (funnel Slice 0, in review)

- Supabase projects for local/preview and production (separate).
- ORM and migrations per D3. First migration: `organization`, `user`, `membership`,
  `lead`, `intake_session`, `business`, `location`, `category`, `report_target`.
- Query helpers that require an `organization_id` scope.
- Row Level Security policy decision recorded in an ADR (Supabase-specific).

Acceptance: migrations apply and roll back cleanly on a fresh database; a test proves a
query without an organization scope is rejected.

### Slice 1.4 — Decision records (funnel Slice 0, in review)

- `docs/decisions/ADR-0001-stack.md` (approved vs proposed choices).
- `docs/decisions/ADR-0002-database.md` (Supabase, ORM, RLS approach).

**Gate to Phase 2:** slices 1.1–1.4 merged; retention rules drafted (ADR-0003, PROPOSED,
awaiting approval); category list source chosen (D6: interim list approved).

## Phase 2a — Landing and intake

Status: landing page and lead capture = funnel Slice A (merged, staging QA passed
2026-12-05). Calculator = Slice B (in review). Business matching (Google Places) is not in
Slice B: details are entered by hand until Places is approved.

Landing page with video and form (email required, category optional); multi-step
calculator with server validation, resume, Back and duplicate prevention; business
matching with ambiguity handling; lead stored with consent flags; HubSpot sync retried
independently; bot check and rate limits.

Acceptance: end-to-end test from landing to stored request on mobile width; duplicate
submissions reuse one request; HubSpot failure does not block the user.

## Phase 2b — Scan spike (in parallel with 2a)

Time-boxed research, not production code. Confirm legitimate access, terms, location
control, answer variability and cost per call for each candidate surface (ChatGPT via
API, Gemini via API, Google Places, a search-results provider). Output: a written
findings report with measured costs. No AI Overviews scraping.

Desk findings (2026-12-05, no measurements yet): [docs/research/scan-spike-desk-findings.md](research/scan-spike-desk-findings.md).

**Gate to Phase 3:** spike accepted (D7), cost ceiling set (D11), scoring spec v0
approved (D8), n8n decision made (D4).

## Phase 3 — Evidence pipeline and free report

Durable scan workflow with idempotency, timeouts, bounded retries and a per-scan budget;
provider adapters with capability metadata; evidence storage; deterministic scoring with
fixture tests; immutable snapshots; free report page; PDF from the same projection;
Resend delivery with resend-without-rescan; truthful status page.

Acceptance: partial and failed provider runs produce labelled "not measured" sections;
no premium data in HTML, JSON, PDF or logs (automated test).

**Gate to Phase 4:** tiers, prices, entitlement matrix and refund policy approved
(D12–D14, D18); ads revised to match the product.

## Phase 4 — Checkout and activation

Stripe Checkout in test mode from approved price IDs; signed, deduplicated webhooks;
purchase and entitlement records; account creation per D15 and D20; linking of report,
business and purchase; edge cases (existing account, email mismatch, expired link,
duplicate purchase).

**Gate to Phase 5:** end-to-end test from ad click to paid access passes.

## Phase 5 — Dashboard and entitlements

Report history, businesses, locations and categories kept separate; new reports and
extra profiles gated by entitlements; cross-tenant denial tests.

**Gate to Phase 6:** staffing and fulfilment workflow for human services approved.

## Phase 6 — Recurring and human services

Re-scans, Autopilot automation, Done-With-You and Fully Managed fulfilment tasks. Only
the tiers leadership approves.
