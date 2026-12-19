# Release checklist (change request §20.1)

Release approval: Steve Berry (owner), recorded below. Phase 2b gate: passed 2026-12-19 on the
S4/S5 staging runs.

## Accounts and settings (owner)
- [ ] Production Supabase project, PITR on, `reports` bucket private
- [ ] Vercel Pro; production env vars set (the app refuses to start without them, see
      `LAUNCH_REQUIRED` in `src/server/config.ts`); `CRON_SECRET` set; crons visible
- [ ] Resend production domain verified (SPF, DKIM); `EMAIL_FROM` on that domain
- [ ] Stripe live mode approved; live keys, live price, live webhook endpoint with its secret;
      `STRIPE_ALLOW_LIVE=true`
- [ ] Production keys and budgets/alerts for Google Places, OpenAI, Gemini
- [ ] support@loopleads.app mailbox; `ALERT_EMAIL` set; `OWNER_EMAILS` set
- [ ] Legal approval of terms, privacy, consent wording, refund policy (remove draft notices)
- [ ] Sales tax decision (CFO or accountant)
- [ ] Spanish copy reviewer named, or Spanish kept off production (`LOCALE_RELEASE`)

## Database
- [ ] **Actions → DB migrate (production)** from `main`, type `production`, owner approves in
      GitHub; `select count(*) from drizzle.__drizzle_migrations` matches the number of migrations
- [ ] `loopleads_web` login role created; as that user `select count(*) from app.lead` returns 0
- [ ] Backup taken right after

## Switch on
- [ ] `FUNNEL_ENABLED=true` and `LAUNCH_APPROVED=true` on production; redeploy; it starts
      (a missing setting stops it with the list of names)

## Smoke tests (§20.1), on production
- [ ] Landing visitor: form → calculator → sign-up → report in the account; existing identity reused
- [ ] Email arrives with a report link and no attachment; the link asks for sign-in and returns to
      the report
- [ ] PDF download works; another account gets "not found"
- [ ] Website visitor: `/register` → code → calculator → report, tagged `website`
- [ ] Checkout starts; abandoning it starts nothing
- [ ] One real $79.99 purchase: generation starts once, survives closing the browser, no duplicate
      report, PDF stored, "ready" email; then refund it in Stripe and see "Refunded"
- [ ] `/admin/measures` shows the events; `robots.txt` allows the site; `sitemap.xml` lists it
- [ ] Alerts arrive at `ALERT_EMAIL` (replay one dead test event)

## Approval
- [ ] Owner release approval: name, date
