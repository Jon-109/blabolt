# BLA Project Operations

## Applying database migrations

`supabase db push` / `supabase migration list` fail in this environment: the CLI
has no `SUPABASE_DB_PASSWORD` stored and the direct/pooler connection cannot
authenticate. Working alternative — the Supabase Management API query endpoint,
using the personal access token the Supabase CLI stores in the macOS keychain:

```bash
export TOKEN=$(security find-generic-password -s 'Supabase CLI' -w)
node -e "
fetch('https://api.supabase.com/v1/projects/amczvmmzmlumvidwitnv/database/query', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + process.env.TOKEN, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: require('fs').readFileSync('supabase/migrations/<file>.sql', 'utf8') }),
}).then(async (res) => console.log('HTTP', res.status, await res.text()));
"
```

- HTTP 201 with `[]` means success for DDL (no rows returned).
- The endpoint returns only the LAST statement's rows for multi-statement queries.
- Keep migrations idempotent (`if not exists`, `create or replace`, `drop policy if exists`).
- Project ref `amczvmmzmlumvidwitnv` = "CompleteLoanPackaging" (production, us-west-1).

## Verification commands

- `npm test` — vitest suite (tests/)
- `npm run test:e2e` — Playwright critical smoke tests; runs its own dev server on port 3100 with dummy env vars. CI builds and smoke-tests production output, so the CI production-build step must also provide the dummy public Supabase env vars because `NEXT_PUBLIC_*` values are compiled into client bundles.
- `npm run typecheck` — tsc
- `npm run build` — production build. Do not run it while any dev server,
  Playwright web server, or `npm run typecheck` is actively using `.next`; stop
  duplicate dev servers first and clear `.next` if generated-type or chunk-cache
  corruption appears. Next.js is patched through `patch-package` (`patches/next+15.5.31.patch`)
  for the intermittent Google Fonts extensionless-URL loader crash fixed upstream
  only in newer major versions.

## Partner portal operations

- Partner subscription checkout requires `STRIPE_PRICE_ID_PARTNER_SOLO`,
  `STRIPE_PRICE_ID_PARTNER_TEAM`, and `STRIPE_PRICE_ID_PARTNER_OFFICE`.
- The Stripe webhook must include `checkout.session.completed` plus
  `customer.subscription.created`, `customer.subscription.updated`, and
  `customer.subscription.deleted` so organization plan/seat state stays synchronized.
- Automatic partner document-request reminders are scheduled in `vercel.json` and require
  `CRON_SECRET` (or `PARTNER_REMINDER_CRON_SECRET`) in production; without the secret the endpoint fails closed.
- Daily partner readiness snapshots are also scheduled in `vercel.json` and require `CRON_SECRET`
  (or `PARTNER_SNAPSHOT_CRON_SECRET`) in production.
- AI financial extraction requires `OPENAI_API_KEY`. It uses `OPENAI_EXTRACTION_MODEL` when set,
  then falls back to `OPENAI_MODEL`, then `gpt-4.1-mini`. Extraction is opt-in per client workspace
  (`ai_extraction_enabled`) because uploaded financial documents are sent to the configured AI provider with
  OpenAI response storage disabled.

## Lender outreach operations

- Broker submissions create immutable logical snapshots in `loan_package_submissions` and copy submitted files into the private `broker-submission-snapshots` storage bucket.
- The admin operating cockpit is `/admin/lender-outreach`; its API is `/api/admin/lender-outreach`.
- Borrower-safe outreach status is exposed through `/api/loan-brokering/status` and shown on the loan-packaging dashboard after broker submission.
- AI lender-feeler drafting uses `OPENAI_OUTREACH_MODEL` when set, then `OPENAI_MODEL`, then `gpt-4.1-mini`; without `OPENAI_API_KEY` it falls back to a deterministic template.
- Borrower outreach emails use the existing Resend configuration and fail non-blockingly if email delivery is unavailable.
- Lender-outreach follow-up reminders are scheduled in `vercel.json` and require `CRON_SECRET` (or `LENDER_OUTREACH_CRON_SECRET`) in production. They send an internal digest for follow-ups due within 24 hours or already overdue.
- Follow-up completion can record structured lender outcomes. Positive outcomes create borrower-safe outcome milestones and advance the submission stage; terminal stages automatically close open follow-ups.

## Upload security

- Borrower evidence uploads use requirement MIME/size allowlists plus magic-byte validation in `lib/server/upload-validation.ts`; do not bypass `validateUploadFileContent` when adding upload routes.
- Upload metadata includes a SHA-256 hash for scanner correlation and incident response.
- Malware-scanning target architecture and current honest status are documented in `docs/upload-security-posture.md`.

## Storage and entitlement database posture

- The correct borrower evidence bucket is `loan-package-documents` (without the extra "ing"); `generated-packages` stores final package archives. Both are private and server-written. Browser sessions should not need direct storage write policies.
- `pdfs` is private as well; generated PDF access should use signed URLs rather than public object URLs.
- Legacy `template_submissions` are still written directly by authenticated browser clients, but inserts/updates are protected by the `trg_template_submission_entitlement` database trigger. Packaging workflow tables are server-written only.
