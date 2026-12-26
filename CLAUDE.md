# CLAUDE.md — LoopLeads

LoopLeads gives local service businesses (HVAC, plumbing, contractors) a free Local
Visibility Report on how they show up in Google and AI assistants, then sells optional
paid analysis and help. Read `docs/build-plan.md` for the phase you are working in.

## Current state

- Merged to `main` (2026-12-04): Phase 1 (scaffold, report contract), Slice 0 (database),
  Slice A (landing, lead capture, HubSpot outbox), LL-CR-2026-001 Phase 0 reconciliation and
  F1 (English + Spanish).
- **Next (owner decision 2026-12-04): revenue path first.** The Phase 2b scan spike, then
  funnel Slices B–E. Foundation slices F2–F4 are deferred until after Slice E.
- Staging (Vercel preview + Supabase staging + HubSpot test portal) is live and passed manual
  QA for Slice A on 2026-12-05. Slice B (calculator) is merged and owner-tested (2026-12-05).
- **Account-based MVP (2026-12-11, ADR-0010):** change request LL-CR-2026-1211-001 makes reports
  belong to signed-in accounts. Slice plan (APPROVED 2026-12-11): R0 sign-off → S1 accounts → S2 free report
  in the account → S3 PDFs → S5 paid delivery → S6 signed-in app → S8 go-live, with S4 (deep
  report engine) and S7 (public website) alongside. Plan: Claude Doc "LoopLeads Slice Plan"
  (https://claude.ai/artifact/XCTksp295MHsqfaWP6cMYH).
- S1 accounts merged 2026-12-12 (PR #23, migration 0006): sign-in with Supabase one-time email
  codes, httpOnly session cookies, `/account`, welcome email via Resend outbox. Owner-tested.
- S2 free report in the account merged 2026-12-12 (PR #24, migration 0007): sign-up after the
  calculator (code to the landing-form email), `/account/reports/[id]` behind sign-in with
  server ownership checks, report-ready email, one free report per business per month (name +
  ZIP key, across accounts), checkout from the signed-in report page. Owner-tested.
- S3 report PDFs merged 2026-12-12 (PR #25, migration 0008): headless Chromium prints the
  report's own page (token-gated `/print/report-files/[id]`) in the `/api/jobs/report-pdf`
  function; `report_file` job queue; private `reports` bucket; `/api/reports/[id]/pdf` signs a
  60-second link after sign-in + ownership. Ready label and report-ready email wait for the PDF.
- S4 deep report engine merged 2026-12-12 (PR #26, migration 0009): spec approved 2026-12-12
  (Claude Doc "LoopLeads Deep Report Specification (S4)",
  https://claude.ai/artifact/GazuCLf7wcmz2bQ4oZTJnt). About 40 questions x 3 runs x 3 assistants,
  answers in `scan_answer`, claims of 24 answers run back to back inside one `/api/jobs/deep-scan` call, $15
  ceiling enforced per call, immutable deep snapshot + PDF. First live run: 342 answers, $11.02
  ESTIMATED, about 14 minutes. Owner-tested.
- S5 paid delivery merged 2026-12-12 (PR #27, migration 0010): the verified webhook starts the
  deep scan ($15 ceiling) and queues a "we're building it" email; "full report ready" email once
  the deep PDF is stored (= delivered); hourly `/api/cron/deep-watchdog` restarts stalled runs and,
  24 hours after payment, refunds undelivered reports through the outbox (Stripe idempotency key).
  Owner-tested on staging (paid 6:08 PM, delivered 6:18 PM, one charge).
- Report fixes merged 2026-12-17 (PR #28): questions use trade words (`deep-2026-12-v2`,
  "electricians" not "electrical companies"), same-name Google listings told apart (LLC/Inc
  ignored), Gemini sources show the real site, report times name the time zone, generic-name
  guard on matching. Owner-tested (Raven Electric, Anchorage).
- S6 signed-in app merged 2026-12-17 (PR #29, migration 0011): `/account` overview,
  `/account/reports` library (CR §9.2 statuses), settings, listings card ("you told us"),
  "Start a new report" straight to the calculator. Owner-tested.
- S7 public website merged 2026-12-19 (PR #30, migration 0012): company site at `/`, landing at
  `/free-report`, sign-up at `/register`, per-report acquisition (FR-ACQ-001 to 004). Owner-tested.
- S8a production hardening (branch `claude/s8a-hardening`, migration 0013): §17 events in
  `app_event` (ids only) and the owner's `/admin/measures` (OWNER_EMAILS); alerts to `ALERT_EMAIL`
  through the outbox (dead events, final scan failures, late reports, refunds); daily
  `/api/cron/retention` (dry run until `RETENTION_ENABLED=true`); security headers (CSP),
  dependency overrides; sitemap/robots only for launched production; go-live switch
  `LAUNCH_APPROVED` (production refuses to start if `launchProblems()` finds anything);
  runbooks in `docs/runbooks/`. Phase 2b gate passed 2026-12-19; release approver: Steve Berry.
- LL-CR-2026-1225-001 public site look and feel (APPROVED 2026-12-25; Claude Doc
  https://claude.ai/artifact/1PzfoZmoZrLszneT59wjM2), branch `claude/s9-public-theme`: Adbyrd
  theme on every public page (dark sticky header with language bar and mobile menu, dark hero
  bands, code-drawn pin-and-mesh hero, branded footer with Adbyrd's socials and HQ), cookie
  banner (`ll_consent`; Tag Manager and campaign attribution cookies only after Accept, removed
  after Reject; Consent Mode). New banner/footer/privacy copy approved 2026-12-25 (owner,
  counsel; Spanish by Marisol Ortiz-Rivera).
- LL-CR-2026-1226-001 business categories for any business (APPROVED 2026-12-26; Claude Doc
  https://claude.ai/artifact/8ABLcBRbWKGBZjEfcP6s2u), branch `claude/gbp-categories`, migration
  0015: Google's category list in the picker, report wording for any category, site copy for
  any local business (EN + ES approved).
- Production database migrated 2026-12-19 (all 15 migrations, DB migrate (production) run
  50555214477).
- Merged 2026-12-11: Slice C free baseline report (PR #20, migration 0004) and Stripe test-mode
  checkout + webhook (PR #21, migration 0005). Staging has both migrations.
- **Product model changed 2026-12-10 (ADR-0009):** free baseline report + paid deep report run
  after payment, $79.99. Strategy doc: "LoopLeads Development Strategy: Free Baseline + Paid Deep
  Report" (Claude Doc, 2026-12-10).
- Phase 2b: desk findings in `docs/research/scan-spike-desk-findings.md`; measured spike harness
  in `scripts/scan-spike/` (`pnpm spike`, or the manual "Scan spike" GitHub workflow).
- The funnel runs on Vercel preview deployments only (`FUNNEL_ENABLED=true`; ignored when
  `VERCEL_ENV=production`) until the Phase 2b gate passes. Production `/` is the minimal page.
- Deploying: `docs/deploy.md`. Database rules and the RLS model: `docs/decisions/ADR-0002-database.md`.
- Full assessment: Engineering Readiness Assessment (Claude Doc, 2026-11-28), linked from `docs/build-plan.md`.
- Change request LL-CR-2026-001 (platform expansion): reconciliation in `docs/cr/`;
  ADR-0004 to ADR-0008 APPROVED 2026-12-03. The CR document itself is still marked
  "Proposed — Pending Leadership Approval".

## Decisions

Labels: APPROVED (owner decided), PROPOSED (recommended, not approved), OPEN (undecided).
Never treat PROPOSED or OPEN as settled. If a task depends on an OPEN item, stop and ask.

| Area | Choice | Status |
| --- | --- | --- |
| Framework | Next.js, TypeScript, Tailwind CSS | APPROVED |
| Hosting | Vercel | APPROVED |
| Email / CRM / payments | Resend / HubSpot / Stripe | APPROVED |
| Database host | Supabase Postgres | APPROVED (2026-11-28) |
| Next.js mode | App Router, strict TypeScript | PROPOSED |
| ORM and migrations | Drizzle + drizzle-kit, hand-written down migrations | APPROVED (2026-11-28) |
| Tenant model | One prospect organization per lead; RLS via `withOrg` | APPROVED (2026-11-28) |
| Funnel: landing | Short VSL + form; GTM and campaign attribution; email required, category optional; landing at `/free-report` (company site at `/`) | APPROVED (2026-11-28; moved 2026-12-17) |
| Funnel: CRM | HubSpot contact upsert on submit, through the outbox (never blocks the visitor) | APPROVED (2026-11-28) |
| Funnel: calculator | Stepped calculator after the landing form; no payment step | APPROVED (2026-11-28) |
| Funnel: results | Honest calculating screen (real progress only), then free baseline results with a "what the full report adds" section (no locked real data) | APPROVED (2026-11-28; adjusted 2026-12-10) |
| Report delivery (ADR-0010) | Reports live in the signed-in account (view + PDF download). Email only notifies; never an attachment | APPROVED (2026-12-11; replaces 2026-11-28 "emailed 24-hour link") |
| Sign-up placement (DEC-003) | Landing funnel: right after the calculator, before results show. Website: sign up before the free report | APPROVED (2026-12-11) |
| Sign-in (DEC-007) | Supabase Auth, one-time email code, no passwords | APPROVED (2026-12-11) |
| Email links (CR 14.1) | Notification links open the report page, which requires sign-in and an ownership check; no link signs anyone in | APPROVED (2026-12-11) |
| Free report limit (DEC-008) | One free report per business per month; rate limits stay | APPROVED (2026-12-11) |
| Payment and paid delivery | Signed-in customers only; Stripe Checkout; paid report generated after the verified webhook and shown in the account | APPROVED (2026-12-11; replaces 2026-11-28 "account setup after payment") |
| Funnel: generation | **Two-tier** (ADR-0009): free baseline report after the calculator; paid deep report generated only after verified payment. Two separate immutable snapshots | APPROVED (2026-12-10; replaces 2026-11-28 "generate once") |
| Funnel: look | Premium Tailwind look with CSS-only animation; reduced motion respected | APPROVED (2026-11-28) |
| Public site theme (LL-CR-2026-1225-001) | Follows adbyrd.com: Inter Variable, Adbyrd palette (`ink-*` tokens), dark header/hero/footer, sticky header + mobile menu, code-drawn hero, branded footer (Adbyrd socials + HQ), cookie banner gating Tag Manager and campaign attribution cookies. Public pages only; signed-in pages unchanged. No AI logo row | APPROVED (2026-12-25) |
| Funnel exposure | Previews: `FUNNEL_ENABLED`. Production also needs `LAUNCH_APPROVED=true`, set only after the owner's release approval. Phase 2b gate passed 2026-12-19 | APPROVED (2026-11-28; switch 2026-12-19) |
| Intake session | httpOnly cookie holding a random token; only its hash is stored; never in a URL | APPROVED (2026-11-28) |
| Bot protection | Honeypot + minimum fill time + Postgres rate limits; no Turnstile (keeps no-JS posts) | APPROVED (2026-11-28) |
| Outbox runner | `after()` on submit + Vercel Cron sweep (daily; Cron runs on production deployments only) | APPROVED (2026-11-28) |
| Paid delivery (S5) | Webhook starts the deep scan; delivered = deep snapshot + stored PDF; hourly check restarts, refunds at 24 h; listings form moved to S6 | APPROVED (2026-12-12) |
| Vercel plan | Pro (Hobby is non-commercial only); hourly cron for the paid-delivery check | APPROVED (2026-12-12, with the S5 hourly check) |
| Calculator (Slice B) | 4 steps: business name + website; street (optional), city, state, ZIP; confirm category + up to 5 service cities/ZIPs; review. Manual entry today; Google Places matching to be added | APPROVED (2026-12-05) |
| Google Places API | Business matching and profile data, for the business and its competitors | APPROVED (2026-12-10) |
| HubSpot business fields | `ll_business_name`, `ll_city`, `ll_state` sent after the calculator | APPROVED (2026-12-05) |
| Category list (D6, LL-CR-2026-1226-001) | Google Business Profile categories (4,032, US English) from the owner-supplied export `db/seed/gbp-categories-us-en-2026-12-25.csv` → `src/contracts/gbp-categories.ts` (generated) + migration 0015; primary category only; server-side type-ahead `/api/categories`. The 34 interim categories stay for existing rows and are the tuned trades (Google ids alias to them); every other category gets neutral, singular report wording with no emergency questions (`deep-2026-12-v3`). Google's Business Profile API list to replace the export when access is granted | APPROVED (2026-12-26; replaces 2026-11-28 interim) |
| LL-CR-2026-001 sequencing | Revenue path first: scan spike + Slices B–E, then F2–F4 (`docs/cr/traceability.md`) | APPROVED (2026-12-04; replaces 2026-12-03 order) |
| Domains, i18n, acquisition/geo, events, visualization | ADR-0004 to ADR-0008 | APPROVED (2026-12-03) |
| Languages | English at `/`, Spanish at `/es` (next-intl). Spanish copy reviewer: Marisol Ortiz-Rivera; Spanish launches with English | APPROVED (2026-12-03; Spanish release 2026-12-19) |
| Production address | `loopleads.app` for the site and email (`NEXT_PUBLIC_SITE_URL`, `EMAIL_FROM`) | APPROVED (2026-12-19) |
| Sales tax | Not collected for the paid report (owner's accountant, 2026-12-19); no Stripe Tax | APPROVED (2026-12-19) |
| CR decisions DEC-001, DEC-002, DEC-005 | Resolved by ADR-0004 and ADR-0006 (campaign registry owner still to be named) | APPROVED (2026-12-03) |
| LL-CR-2026-001 decisions DEC-003, DEC-004, DEC-006 to DEC-018 | Listed in `docs/cr/LL-CR-2026-001.md` §25 (a different CR from LL-CR-2026-1211-001) | OPEN |
| Data retention (DEC-009) | Periods in `docs/decisions/ADR-0003-retention.md`; daily job, dry run until enabled; stale leads reviewed by hand (HubSpot too) | APPROVED (2026-12-19) |
| Consent, privacy and legal wording | Text in `src/content/messages/{en,es}.json`; consent versions `2026-12-19` / `es-2026-12-19` | APPROVED (2026-12-19, owner and counsel, EN and ES) |
| File storage | Private Supabase Storage bucket, short-lived signed links after an ownership check; ready only once the PDF is stored | APPROVED (2026-12-11, ADR-0010) |
| PDF method (S3) | Headless Chromium prints the real report page (tagged PDF); results show at once, Ready label and email wait for the stored PDF | APPROVED (2026-12-12) |
| Background jobs | Postgres job table (`scan_run` leases, `app.claim_scan_runs`) | APPROVED (2026-12-10; replaces the Inngest/Trigger.dev proposal) |
| n8n | Not in the core scan pipeline | OPEN |
| Free product name | "Free Local Visibility Report" | APPROVED (2026-12-17) |
| Paid deep report price | $79.99, one product | APPROVED (2026-12-10) |
| Other tiers (monthly service etc.) | Prototype $297 / $149 mo / $497 mo | OPEN (draft only) |
| Failed paid scan | Automatic retry, then a full refund if not delivered within 24 hours | APPROVED (2026-12-10) |
| Ad target | Cost per lead about $2 at 5% free-to-paid conversion; scale ads only above 5% | APPROVED (2026-12-10) |
| Scoring formula | None approved | OPEN |
| AI surfaces measured (D7) | OpenAI Responses API + web search; Gemini with Google Search grounding; Places API for review data. Deep report adds Gemini with Maps grounding as a separate third assistant. No AI Overviews (no official API). Label as API, never "what customers see" | APPROVED (2026-12-05; Maps added 2026-12-12) |
| Deep report spec (S4) | 7 question styles, ~40 questions x 3 runs; "named in X of N", no overall score; competitors matched against Google's top 20; rule-based action plan (max 8); other listings entered by the customer (form in S5); free checklist rerun | APPROVED (2026-12-12) |
| Signed-in app (S6) | Overview, My reports, Settings; listings saved per business and shown as "you told us" in later full reports; new report skips the landing form; support email support@loopleads.app; account deletion through support until S8 | APPROVED (2026-12-12) |
| Public website (S7) | Site at `/`, landing at `/free-report`, sign-up at `/register`; pricing shows free and $79.99, done-for-you priced on request; legal pages approved 2026-12-19; proof shown only from real, approved data | APPROVED (2026-12-17) |
| Delivery targets (DEC-011) | Alert if a free report isn't Ready in 5 minutes or a full report isn't delivered 45 minutes after payment; refund at 24 hours unchanged | APPROVED (2026-12-19) |
| Release approval | Steve Berry (owner) signs off go-live; each S8c step needs explicit approval | APPROVED (2026-12-19) |
| Cost ceiling per report (D11) | $1 per free report, $15 per paid report, enforced per scan | APPROVED (2026-12-10) |

## Commands

```bash
pnpm install
pnpm dev               # local dev server
pnpm lint              # eslint + prettier --check
pnpm typecheck         # next typegen + tsc --noEmit, strict
pnpm test              # unit tests (Vitest)
pnpm test:integration  # Postgres tests; needs TEST_DATABASE_ADMIN_URL (pnpm db:test:up)
pnpm test:e2e          # Playwright + axe against next dev (own .next-e2e folder and DB; needs TEST_DATABASE_ADMIN_URL)
pnpm build             # production build
pnpm db:generate       # schema.ts -> db/migrations/*.sql (then write the .down.sql by hand)
pnpm db:migrate        # apply migrations (DATABASE_MIGRATION_URL)
pnpm db:rollback [n|all]
```

Lint, typecheck, test, test:integration, build and test:e2e must pass before a PR is ready.
Never disable a rule, skip a test or loosen `tsconfig` to make a check pass.

## Architecture rules

Modular monolith. Layout:

```
src/app/            routes and pages only; localized pages live under app/[locale]/
src/components/ui/  shared UI (button, field, card, gauge, table, dialog, status)
src/components/*/   feature UI (e.g. report/, landing/)
src/content/        user-facing copy: messages/{en,es}.json (same keys), locales.ts (release gate)
src/domain/         pure logic: scoring, entitlements, report projections (no I/O)
src/use-cases/      orchestration: intake, start scan, fulfil purchase
src/server/         db/ (withOrg, schema, migrations), security/, intake/, outbox/, log.ts, dev/ (dev-only)
src/proxy.ts        request proxy (Next 16's name for middleware): language routing + landing cookies
src/i18n/           next-intl routing, request config, locale-aware Link/getPathname
src/integrations/   one folder per provider (stripe, resend, hubspot, places, ai-surfaces/*)
src/contracts/      Zod schemas shared by server and client
src/styles/         design tokens
db/migrations/      generated SQL + hand-written security SQL; down/ holds rollbacks
scripts/            CLI scripts (Node type stripping; relative .ts imports)
tests/              unit/, integration/, e2e/, fixtures/
docs/decisions/     architecture decision records
docs/cr/            change requests and their reconciliation (requirements as data)
```

- Imports flow `app → use-cases → domain | server | integrations`. `domain` has no side effects.
- Only `src/server/**` may import `src/server/db` or a database driver. Organization-owned
  queries go through `withOrg(orgId, fn)`; never add a new unscoped path without a test.
- Server components by default; client components only for real interaction.
- Validate every external input and provider response with Zod.
- Long work (scans, PDFs) runs in durable jobs, never inside a web request.
- Calls to third parties from a request go through the `integration_event` outbox.
- Pages that read cookies or headers set `export const instant = false` and read them outside
  `<Suspense>`, so they render fully on the server and work with JavaScript off.
- Every user-facing string lives in `src/content/messages/en.json` and `es.json` with the
  same keys (unit test enforces it). Pages use `getTranslations`; client components get
  translated strings as props. Links between pages use `@/i18n/navigation`, never a
  hard-coded `/path`. Format dates and numbers with the active locale.
- Personal data (email, name) never goes in a URL, an analytics event or a log line. Use
  `src/server/log.ts`, which redacts.

## Never do

- Never send premium report data to a browser that is not entitled to it. CSS blur is not access control. Build the free projection on the server.
- Never hardcode prototype values (Ridgeline Air & Heat, DeSoto, score 23, leader 78, 4.6 stars, 38 reviews). They live only in `tests/fixtures/`.
- Never fabricate or simulate AI answers, mentions, citations, reviews or provider results, and never present an estimate as an observation.
- Never store an unknown value as 0. Use `null` plus a reason. A failed request is not a "not mentioned".
- Never trust prices, entitlements or payment status from the client or a return URL. Only a verified Stripe webhook grants access.
- Never commit secrets or `.env` files, or put secrets in logs, prompts or memory. Keep `.env.example` names-only.
- Never guarantee rankings, leads, revenue or AI recommendations in UI copy.

## Data and evidence

- Every report metric carries an evidence label: `OBSERVED`, `ESTIMATED` or `UNAVAILABLE`, plus source and timestamp.
- Report snapshots are immutable and versioned; web and PDF render from the same snapshot.
- Every customer-owned row has an `organization_id`; every protected query is scoped by verified membership. Deny by default.

## Design

- Public pages also use the Adbyrd `ink-*` tokens (LL-CR-2026-1225-001); the logo sits on a
  light plate on dark surfaces (its grey half is 1.5:1 on ink).
- Tokens from the approved palette: navy.900 #121627, navy.700 #1C2333, slate.500 #38434F, orange.500 #E07A40, ivory.500 #DAD4BE, neutral.200 #E9ECEA, neutral.100 #F6F4EF, neutral.0 #FFFFFF. Define them once in `src/styles/`.
- Do not recolor the logo SVG (#E07A3F, #38434F).
- White text on #E07A40 is 2.99:1 and fails WCAG AA. Use navy text on orange (6.01:1).
- Target WCAG 2.2 AA, mobile-first, visible focus, reduced motion. Report numbers must render without JavaScript.

## Workflow

- Work on a `claude/` branch and open a PR. Never push to `main`.
- Use plan mode for anything touching scoring, payments, auth or the database schema, and get approval first.
- Ask for explicit permission before: merging, production deploys, live Stripe keys, emailing real customers, destructive migrations, or any external write.
- Finish each task with a readout: files changed, exact check output, what was not verified, what is blocked.
