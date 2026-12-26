# Deploying LoopLeads (staging)

Goal: a working **staging** site on Vercel preview deployments, where the landing page,
lead capture and HubSpot sync run against a staging Supabase database. Production
(`loopleads.app`) keeps showing the minimal home page until the Phase 2b gate passes
(`FUNNEL_ENABLED` is ignored when `VERCEL_ENV=production`).

Secrets go into Vercel or GitHub settings only. Never paste them into chat, issues, PRs,
commits or this file.

## 1. Supabase (staging project)

1. **Owner connection for migrations.** Supabase dashboard -> project -> **Connect** ->
   **Session pooler** (port 5432, IPv4). User `postgres.<project-ref>`. This is
   `DATABASE_MIGRATION_URL`. (The direct connection is IPv6-only and fails from GitHub
   Actions.)
2. **Apply migrations.** Either locally (`DATABASE_MIGRATION_URL=... pnpm db:migrate`,
   Node 24) or from GitHub: create a GitHub environment `staging` with the secret
   `STAGING_DATABASE_MIGRATION_URL`, then run **Actions -> DB migrate (staging) -> Run
   workflow** and type `staging`. Migrations create the private `app` schema and the
   `loopleads_app` role (NOLOGIN, RLS-bound). See ADR-0002.
   **When a PR adds a migration**, set **Use workflow from** to that PR's branch before
   testing its preview; run from `main`, the workflow only knows `main`'s migrations and
   "succeeds" without applying the new one.
3. **Create the app's login user** in the SQL editor, after step 2. Use a long random
   password with letters and digits only (no URL escaping needed):

   ```sql
   create role loopleads_web login password '<long-random-password>';
   grant loopleads_app to loopleads_web;
   ```

4. **Runtime connection.** **Connect** -> **Transaction pooler** (port 6543), with user
   `loopleads_web.<project-ref>` and the password above. This is `DATABASE_URL`. The app
   uses `prepare: false`, which the transaction pooler needs.
5. Check: connected as `loopleads_web`, `select count(*) from app.lead;` returns 0 (RLS
   with no org scope), not a permission error.

## 2. Vercel

Plan: **Pro**. Hobby is for personal, non-commercial use only.

1. **Add New -> Project -> Import** `elwoodberry3/loopleadsv2`. Framework: Next.js. Leave
   build and install commands at their defaults (pnpm is detected from the lockfile and
   `packageManager`). Node.js version: 24.x.
2. Production branch: `main`. Every PR gets a preview deployment; previews sit behind
   Vercel Authentication by default, which is right for staging.
3. Environment variables (Settings -> Environments). **Preview** gets the full set;
   **Production** gets only what the minimal page needs.

| Variable | Preview (staging) | Production (now) | Notes |
| --- | --- | --- | --- |
| `FUNNEL_ENABLED` | `true` | leave unset | Ignored in production anyway |
| `DATABASE_URL` | staging transaction pooler | unset | Section 1, step 4 |
| `SESSION_SECRET` | 32+ random chars | unset | `openssl rand -base64 48` |
| `HASH_SECRET` | 32+ random chars | unset | different value |
| `CRON_SECRET` | 32+ random chars | set (any random) | Vercel sends it to the cron route |
| `HUBSPOT_ACCESS_TOKEN` | test portal Service Key | unset | Section 3 |
| `NEXT_PUBLIC_SITE_URL` | optional | `https://loopleads.app` | Canonical + hreflang |
| `NEXT_PUBLIC_GTM_ID` | staging container, optional | unset | |
| `LANDING_VIDEO_SRC`, `LANDING_VIDEO_CAPTIONS_SRC`, `LANDING_VIDEO_POSTER_SRC` | optional | unset | Video shows only with MP4 + captions |
| `LANDING_VIDEO_CAPTIONS_SRC_ES` | optional | unset | Spanish captions |
| `ENABLE_FIXTURE_SCAN` | unset | **never** | Startup check refuses it in production |

`DATABASE_MIGRATION_URL` is **not** a Vercel variable: the deployed app never runs
migrations. `TEST_DATABASE_ADMIN_URL` is for CI/local tests only.

4. Domain: add `loopleads.app` to the project when you are ready for the minimal page to be
   public. Optional later: a `staging` branch with `staging.loopleads.app` assigned to it,
   for a stable staging URL.

**Known limit:** Vercel Cron runs only on production deployments, and the funnel is off in
production. So on staging the HubSpot send happens right after each submit (`after()`),
but failed sends are not retried by the daily sweep. A failed send stays queued in
`app.integration_event` and goes out once the sweep runs where the funnel is enabled.

## 3. HubSpot (test portal)

Follow `docs/integrations/hubspot.md`: create the 12 `ll_*` contact properties (including
`ll_locale` and, from Slice B, `ll_business_name`, `ll_city`, `ll_state`), then a Service Key with the `crm.objects.contacts.write` scope, and put it in
Vercel as `HUBSPOT_ACCESS_TOKEN` (Preview only).

## 4. Verify a preview deployment

1. Open the preview URL: the landing page loads; `/es` loads (Spanish is preview-only).
2. Submit the form with a test email: you land on `/check`, and the URL has no email.
3. In Supabase (table editor, as the owner): one row in `app.lead`, two in `app.consent`
   (report + marketing), and up to two in `app.attribution` (first and last touch).
4. Submit the same email again: still one lead.
5. In HubSpot: the contact exists with `ll_lead_id` set. If not, check
   `app.integration_event` for `last_error_code`.
6. Production URL: only the minimal home page; `/es` returns 404.

## Rollback

Vercel: **Deployments -> Promote** a previous deployment (instant). Database:
`pnpm db:rollback [n]` with the owner connection; each migration has a hand-written down
file in `db/migrations/down/`. Never roll back a production migration without the owner's
approval.

## Stripe Checkout (test mode)

- Stripe sandbox objects: product "LoopLeads Full Visibility Report" ($79.99 one-time),
  a restricted key (`rk_test_`) with Checkout Sessions: Write, Prices: Read, Payment
  Intents: Read, Events: Read, and a webhook destination (snapshot payload) for
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed` and `charge.refunded`.
- Webhook URL: `https://<branch preview host>/api/stripe/webhook`. If preview deployments
  use Vercel Authentication, append `?x-vercel-protection-bypass=<automation bypass secret>`.
- Vercel Preview variables: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
  `STRIPE_PRICE_DEEP_REPORT`. Checkout stays hidden until all three are valid.
- Only a verified webhook marks a purchase paid. Live keys are refused unless
  `STRIPE_ALLOW_LIVE=true`, which needs owner approval.
- Test card: 4242 4242 4242 4242, any future date, any CVC, any ZIP.

## Customer sign-in (S1, ADR-0010)

- Supabase Auth (staging project): Email provider on, 6-digit code, 600-second expiry; custom
  SMTP through Resend (`smtp.resend.com`, port 465, user `resend`); both the "Magic link or
  OTP" and "Confirm sign up" templates show `{{ .Token }}` and contain no link.
- Vercel Preview: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`.
- Migration 0006 (`app.ensure_account`, `app.resolve_account`): run **DB migrate (staging)**
  from the PR branch before testing its preview.
- Sign-in pages (`/sign-in`, `/sign-in/verify`, `/account`) follow `FUNNEL_ENABLED` and stay
  off in production until go-live.
- `AUTH_TEST_MODE=true` (fixed code 000000) is for local and CI test runs only; the server
  refuses to start with it on any Vercel deployment.

## Free report in the account (S2)

- Migration 0007 (`report_request.business_key`, `app.recent_free_report`): run **DB migrate
  (staging)** from the PR branch before testing its preview.
- Report-ready emails link to `/account/reports/<id>` on the deployment's own URL
  (`VERCEL_BRANCH_URL` on previews, `NEXT_PUBLIC_SITE_URL` in production).

## Report PDFs (S3)

- Migration 0008 (`report_file`, `app.claim_report_files`, a backfill that queues a PDF for
  every existing free report): run **DB migrate (staging)** from the PR branch first.
- Supabase (staging): Storage → New bucket `reports`, **Public off**, file size limit 10 MB,
  allowed type `application/pdf`. No storage policies: only the server's secret key reads or
  writes it, and customers get 60-second signed links after the ownership check.
- Vercel Preview: `SUPABASE_SECRET_KEY` (Supabase → Project Settings → API Keys → a secret
  key, `sb_secret_…`). Optional `REPORTS_BUCKET` (default `reports`). Never in chat or git.
- PDFs are printed by headless Chromium (`@sparticuz/chromium`) in the
  `/api/jobs/report-pdf` function, which loads the report's print page from the same
  deployment. If Vercel Deployment Protection is on for previews, turn on **Protection
  Bypass for Automation** (Vercel sets `VERCEL_AUTOMATION_BYPASS_SECRET`), or the job can't
  reach its own preview.
- A report counts as ready (Ready label, "report is ready" email) only once its PDF is
  stored (ADR-0010). Without storage configured, PDFs wait in the queue and the page says
  "Preparing your PDF…".
- `STORAGE_TEST_MODE=true` is for local and CI test runs only; the server refuses to start
  with it on any Vercel deployment.

## Deep report engine (S4)

- Migration 0009 (`scan_answer`, cost columns on `scan_run`, `app.start_deep_scan`, kind-aware
  `app.claim_scan_runs`): run **DB migrate (staging)** from the PR branch first.
- A paid purchase alone does not start spending: a deep run is claimable only once
  `app.start_deep_scan` sets its ceiling. In S4 that happens by hand: GitHub → Actions →
  **Deep scan (staging)** with the report id (the part after `/account/reports/`), budget 15,
  confirm `spend`. It refuses a report without a paid purchase.
- Then open the report page while signed in: that hands the scan to `/api/jobs/deep-scan`,
  which keeps answering, 24 questions per claim, inside one function call until done (about 10 to 15 minutes; up to 800 seconds per call, so it needs Fluid compute, the default on Pro).
  Reopening the page restarts a stalled scan.
- Keys: the existing `OPENAI_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_MAPS_API_KEY`. Gemini Maps uses
  the same key and model (`GEMINI_SCAN_MODEL`). Keep enough prepaid Gemini credit for a run
  (spike round 2: about $0.03 to $0.04 per Gemini answer at list price, 240 Gemini answers).
- Logs: `deep.planned`, `deep.chunk`, `deep.budget_reached`, `deep.completed`, `deep.failed`.

## Paid delivery (S5)

- Migration 0010 (`purchase.refund_requested_at`, `purchase.stripe_refund_id`,
  `app.undelivered_paid_reports`): run **DB migrate (staging)** from the PR branch first.
- A verified `checkout.session.completed` now starts the deep scan by itself (no SQL or
  workflow step) and queues a "we're building your full report" email.
- Stripe key: add **Refunds: Write** to the restricted test key (keep the others). The webhook
  endpoint must also send `charge.refunded`.
- Vercel Cron runs `/api/cron/deep-watchdog` every hour on production (Pro plan). It needs
  `CRON_SECRET`. On previews there is no cron: opening the report page restarts a stalled scan,
  and the refund check can be run by calling the route with the cron secret.
- Delivered = deep snapshot with its PDF stored. 24 hours after payment without that, the
  check stops the scan, asks Stripe for a full refund (idempotency key `refund:<purchase id>`)
  and emails the customer; Stripe's `charge.refunded` then marks the purchase refunded.


## Signed-in app (S6)

- Migration 0011 (`business_listing` with row-level security, `app_user.locale_chosen_at`,
  `app.set_account_locale`, `app.ensure_account` keeps a chosen email language): run
  **DB migrate (staging)** from the PR branch first. Rollback: `pnpm db:rollback 1` drops the
  listing answers and chosen languages.
- No new keys. "Sign out on all devices" calls Supabase Auth `logout?scope=global`; access
  tokens already issued stay valid until they expire (about an hour), refresh tokens end at once.
- `support@loopleads.app` appears on failed and refunded reports and in Settings: the mailbox
  must exist before go-live (S8).
- Stripe webhook on previews: set the general Preview `STRIPE_WEBHOOK_SECRET` to the test
  endpoint's secret, keep one active endpoint, and point its URL (with the Vercel bypass
  parameter) at the branch being tested.
- Logs: `account.new_report`, `account.new_report_no_lead`, `account.listings_saved`,
  `account.locale_chosen`, `auth.signed_out` (with `scope`).

## Public website (S7)

- Migration 0012 (`intake_session.channel`, `report_request.acquisition_channel` and
  `report_request.acquisition`, with checks): run **DB migrate (staging)** from the PR branch
  first. Rollback: `pnpm db:rollback 1` drops the per-report acquisition data only.
- **Ad links change:** the landing page moved from `/` to `/free-report`. Point campaign URLs
  (and any QR codes) at `/free-report?utm_…`. `/` is now the company home.
- Campaign cookies are now set on every public page, so UTM tags on links to `/pricing` or
  `/about` are kept too. Nothing personal is stored in them.
- Social proof (design partners, beta figures, backers) comes only from
  `src/content/proof.ts`; empty lists hide the section. Add an entry only with the partner's
  permission and a real, dated number.
- Legal pages (`/legal/*`) and `/privacy` carry a "draft, under legal review" notice until
  counsel approves them (S8).
- Still preview-only: production `/` keeps the holding page until go-live.

## Production hardening (S8a)

- Migration 0013 (`app_event` with RLS; `app.event_measures`, `app.generation_latency`,
  `app.late_reports`, `app.retention_sweep`): run **DB migrate (staging)** from the PR branch.
- New settings (names only, values in Vercel): `ALERT_EMAIL`, `OWNER_EMAILS`, `RETENTION_ENABLED`
  (leave empty for a dry run), `LAUNCH_APPROVED` (production only, after release approval).
- New cron: `/api/cron/retention` daily at 07:30 UTC (production only, like the others).
- Production with `LAUNCH_APPROVED=true` refuses to start when a required setting is missing, a
  secret is short, a test switch is on, or live Stripe keys aren't approved; the error lists the
  setting names only. List: `LAUNCH_REQUIRED` in `src/server/config.ts`.
- Security headers (CSP and others) apply to every route; Vercel's preview toolbar is allowed.
- Runbooks and the release checklist: `docs/runbooks/`.

## Production database (S8)

Same steps as section 1, on the production Supabase project, plus point-in-time recovery
(Database → Backups) and the private `reports` bucket. Migrations run only through
**Actions → DB migrate (production)**: from `main`, type `production`, then the owner approves
the run in GitHub (environment `production`, required reviewer, `main` only, secret
`PRODUCTION_DATABASE_MIGRATION_URL`). Create `loopleads_web` after the first run. Take a backup
after each production migration.

Migration 0014 (`app.funnel_measures`): cohort rates for `/admin/measures`. Run **DB migrate
(staging)** from the PR branch before testing its preview.

## Landing video (media bucket)

Video, poster and captions live together in a **public** Supabase Storage bucket `media`
(production), one folder per version (`landing/2027-01/video.mp4`, `captions-en.vtt`,
`captions-es.vtt`, `poster.jpg`). The player requests them with `crossOrigin="anonymous"`, so
the host must send CORS headers (Supabase public objects do). To change the video: upload a new
folder, point the four `LANDING_VIDEO_*` settings at it, redeploy. Never put customer files in
`media`.

## Business categories (LL-CR-2026-1226-001)

Migration 0015 adds Google's 4,032 Business Profile categories to `app.category` (source
`gbp`). Run **DB migrate (staging)** from the PR branch, and **DB migrate (production)** after
merge (owner approval). To update the list: replace the CSV in `db/seed/`, run
`node scripts/gbp-categories.ts db/seed/<file>.csv`, and add a migration that inserts new rows;
the integration test fails until the database and `src/contracts/gbp-categories.ts` match.
