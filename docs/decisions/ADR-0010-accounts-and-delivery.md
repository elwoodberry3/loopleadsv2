# ADR-0010: Customer accounts and account-based report delivery

Date: 2026-12-11. Status: **APPROVED** (owner, 2026-12-11), including decision 7 (file
storage) and the slice order in the slice plan.

Source: change request LL-CR-2026-1211-001 "User Account Creation & Report Delivery System"
(owner-supplied, 2026-12-11; the CR itself is marked "Pending Leadership & Engineering
Approval"). Reconciliation and slice plan: Claude Doc "LoopLeads Slice Plan: Built Work
Merged with the Account-Based MVP", https://claude.ai/artifact/XCTksp295MHsqfaWP6cMYH

Supersedes: funnel decisions **O7** (free report emailed as a 24-hour download link) and
**O8–O9** (account setup after payment, premium report emailed); build-plan **D15** (account
before or after payment) and **D20** (auth provider); the 2026-12-11 choice of an "emailed
secure link" for paid-report access.

## Context

The funnel was built as a transactional flow: the visitor sees the free report through an
anonymous, httpOnly intake cookie, and the paid report was to be emailed. The owner's
direction (LL-CR-2026-1211-001) is one account-based platform: every report belongs to a
customer account and is viewed and downloaded there; email notifies, it does not deliver.

## Decision

1. **Reports live in the account.** Free and paid reports are shown and downloaded only to a
   signed-in customer who owns them. No report or PDF is sent as an email attachment.
2. **Sign-up placement (DEC-003):** in the landing funnel, sign-up comes **right after the
   calculator, before the free results are shown**. The email captured on the landing form is
   pre-filled. On the public website, visitors sign up before starting a free report.
3. **Sign-in method (DEC-007):** **Supabase Auth with a one-time email code**. No passwords are
   stored. Other methods (for example Google) need a new decision.
4. **Email links (CR 14.1):** notification emails link to the report page. That page requires
   sign-in (a fresh code) and checks ownership on the server. **No email link signs anyone in
   or grants access by itself.**
5. **Free-report limit (DEC-008):** **one free report per business per month**. Existing rate
   limits stay. How "the same business" is recognized (Google place match, else name + ZIP) is
   settled in slice S2.
6. **Account before payment:** checkout requires a signed-in customer. The paid report is
   generated in the background after the verified Stripe webhook (unchanged from ADR-0009) and
   appears in the account; a report-ready email links back to it.
7. **File storage:** PDFs in a private Supabase Storage bucket, downloaded through
   short-lived signed links issued after an ownership check. A report is ready only once its
   PDF is stored.
8. **PDF method (owner decision, 2026-12-12, slice S3):** headless Chromium prints the
   report's own page from the immutable snapshot, so the PDF matches the site and is tagged
   for screen readers. The results show on the report page as soon as the scan finishes; the
   "Ready" label and the report-ready email wait until the PDF is stored. Download links last
   60 seconds.

## Kept from earlier decisions

- One prospect organization per lead (ADR-0002): at sign-up the user becomes the owner member
  of their lead's organization. Revisit only if DEC-012 allows several businesses per account.
- The intake cookie still carries the funnel draft; at sign-up the session's report is linked
  to the new account.
- Two immutable snapshots per report request, baseline and deep (ADR-0009); the library lists
  them as two reports.
- Failed paid scan: automatic retry, then a full refund if not delivered within 24 hours
  (ADR-0009; resolves the CR's DEC-010).
- Only a verified Stripe webhook grants paid access.

## Consequences

- The free results page at `/check` moves behind sign-in (slice S2). Until then it stays as is
  on preview deployments only.
- The "Payment received" copy changes from "we'll email you a secure link" to "available in
  your account" (slice S5).
- New work: accounts (S1), free report in the account (S2), PDFs (S3), deep report engine
  (S4), paid delivery (S5), signed-in app (S6), public website (S7), production hardening (S8).
- Resend must be set up on loopleads.app before S1 ships (account and report-ready emails).
