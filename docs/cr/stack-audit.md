# Stack audit (CR-005 §7.4)

Status: Phase 0 snapshot, 2026-12-03, branch `claude/slice-a-landing` @ 6ca3863.

## Dependencies (`package.json`, lockfile `pnpm-lock.yaml`)

Runtime: next 16.4.6, react / react-dom 19.3.1, drizzle-orm 0.45.4, postgres 3.4.9, zod
4.6.7, server-only. Dev: typescript 6.0.3, eslint 10.16.0 (+ eslint-config-next,
eslint-config-prettier), prettier 3.10.1, tailwindcss + @tailwindcss/turbopack 4.3.5,
drizzle-kit 0.31.11, vitest 5.1.2, vite 8.4.0, @playwright/test 1.65.1,
@axe-core/playwright 4.14.1. Node ≥ 24, pnpm 12.23.0. Seven runtime dependencies in total.

Candidates the CR names (registry, 2026-12-03):

| Package | Version | Peer compatibility | Proposal |
| --- | --- | --- | --- |
| next-intl | 4.16.3 | next ^16, react ^19 | Adopt (ADR-0005), after a spike confirms `proxy.ts` + cacheComponents behaviour |
| recharts | 3.11.3 | react ^19 (needs react-is peer) | Defer; add only when a chart our SVG components cannot draw is scheduled (ADR-0008) |
| @tremor/react, shadcn/ui, framer-motion, react-simple-maps, react-countup | — | — | Not adopted (conflicts X2, X3, X10) |
| resend, @react-email/* | — | — | Slice D (provider APPROVED) |

## Routes and server entry points

| Kind | Path |
| --- | --- |
| Page | `/` (landing or minimal home), `/check`, `/privacy`, `/dev/report-preview` |
| Server Action | `submitLead` in `src/app/actions/submit-lead.ts` |
| Route handler | `GET /api/cron/outbox` (bearer `CRON_SECRET`) |
| Proxy | `src/proxy.ts`, matcher `["/"]`, GET only: sets attribution + first-fill cookies |
| Instrumentation | `src/instrumentation.ts` → `src/server/startup-checks.ts` (refuses `ENABLE_FIXTURE_SCAN` in production) |

## Database

Migrations `0000_init`, `0001_security`, `0002_intake` with hand-written downs; CI runs up
→ down → up and a drift check. Tables: organization, app_user, membership, lead,
attribution, consent, intake_session, category, business, location, report_target,
report_request, scan_run, report_snapshot (immutable), delivery, integration_event
(outbox), rate_limit_bucket. RLS on every org-owned table; runtime role `loopleads_app`
has no BYPASSRLS. Unscoped access only through SECURITY DEFINER functions wrapped in
`src/server/db/unscoped.ts`.

**CR impact (all additive):** lead.locale; attribution channel/host/campaign/placement/
method/confidence/self-reported + extra click ids; campaign, placement, visitor_geo,
app_event, state_transition tables. No destructive change needed.

## Authentication

None. `src/server/auth/README.md` is a placeholder. D20 (Supabase Auth vs library) OPEN.

## Environment (`.env.example`, names only)

DATABASE_URL, DATABASE_MIGRATION_URL, TEST_DATABASE_ADMIN_URL, FUNNEL_ENABLED,
SESSION_SECRET, HASH_SECRET, HUBSPOT_ACCESS_TOKEN, CRON_SECRET, NEXT_PUBLIC_GTM_ID,
LANDING_VIDEO_SRC / _CAPTIONS_SRC / _POSTER_SRC, ENABLE_FIXTURE_SCAN. Proposed additions:
`PRIMARY_HOST` (apex host for campaign redirects), `CAMPAIGN_HOSTS_ENABLED`.

## Integrations

HubSpot contacts batch upsert (`src/integrations/hubspot/`) via the outbox: Zod-validated
responses, 10 s timeout, retry policy up to 8 attempts, dead-letter status. Stripe, Resend,
storage, job service: not integrated.

## Tests

Unit (Vitest): 7 files / 66 tests. Integration (real Postgres): 4 files / 38 tests incl.
migrations, RLS tenancy, intake, outbox. E2E (Playwright + axe): 18 tests at 360/768/1280,
no-JS submit, keyboard, video, PII scan, reduced motion. CI runs all of them on every PR.

## Deployment

Vercel (Hobby plan; daily cron in `vercel.json`). Funnel only on previews
(`FUNNEL_ENABLED`, ignored in production). Preview deployments use the staging database
only (CR-005 §7.6): enforced by separate Supabase projects; production values are set only
in the Production environment.

## Capability assessment (§7.3)

| Capability | Status |
| --- | --- |
| Authentication | Missing (D20) |
| Tenant isolation | Compliant at DB level |
| Authorization and entitlements | Missing (Slice E) |
| Payments / subscriptions | Missing (Slice E / monthly) |
| CRM sync | Compliant (HubSpot outbox) |
| Background jobs | Partial (outbox + cron; D5 PROPOSED) |
| Webhook processing | Missing (Stripe in Slice E) |
| Report generation and storage | Partial (contract, immutable snapshot table) |
| Scheduling | Partial (Vercel Cron, daily on Hobby) |
| Analytics instrumentation | Partial (client events) |
| Error monitoring | Missing: no Sentry or equivalent. Proposed as a separate decision |
| Audit logging | Missing (F4 `state_transition`) |
| Backup and recovery | Unverified (Supabase plan-dependent; RTO/RPO not set, DEC-017) |
| Secret management | Compliant (Vercel env, names-only example, no secrets in repo) |

## Technical debt affecting the CR

- Report components format with fixed `en-US` (I18N-007/009).
- `src/app/layout.tsx` hard-codes `lang="en"`.
- Attribution cookies are host-only (needed for single host; change in F3).
- Daily cron on Hobby: outbox retries for failed `after()` deliveries wait up to 24 h.
  Pro plan or the D5 job service shortens this.
- No error monitoring.
