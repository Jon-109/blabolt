# Business Lending Advocate: Service Implementation Audit

**Verification date:** April 27, 2026  
**Repository state reviewed:** local working tree based on commit `28c27f0`  
**Purpose:** Exact as-built description of the services, access rules, workflows, and implementation gaps. This document is intentionally implementation-first rather than aspirational.

Related documents:

- `docs/platform-master-source-of-truth.md` — canonical business/product reference
- `docs/vc-exit-readiness-audit.md` — investor-style audit, monetization analysis, and roadmap
- `docs/platform-as-is-investor-breakdown.md` — historical snapshot; not current truth

---

## P0 closeout update — 2026-11-28

The historical audit findings below are preserved for context. Current closeout status:

| Area | Status |
|---|---|
| Dependency audit | Resolved at the enforced CI threshold: `npm audit --audit-level=high` currently reports no high/critical vulnerabilities |
| CI | Added for typecheck, unit tests, lint, lint baseline, dependency audit, production build, and Playwright smoke tests |
| Lint | Baseline enforcement added; no new lint errors/growth are allowed while the legacy warning backlog is reduced |
| Upload validation | Magic-byte/content validation, size/type enforcement, sanitization, and SHA-256 integrity metadata are live on both borrower evidence upload routes |
| Malware scanning | Target architecture documented in `docs/upload-security-posture.md`; scanning infrastructure itself is not yet active |
| Critical smoke coverage | Playwright smoke coverage now exercises the homepage, DSCR calculator, login/signup modes, checkout auth redirect, unauthenticated money/document API rejection, and Stripe webhook signature rejection |


---

## Remediation Log — 2026-04-04 (post-audit fixes, all verified)

The following audit findings have been **resolved** since this document was written. Sections below describing them as open are preserved for historical accuracy.

| Finding | Status | Resolution |
|---|---|---|
| OpenAI key committed in `supabase/functions/.env` | Partially resolved | File untracked and ignored; **key rotation + git-history scrub still required** |
| User bearer tokens in Browserless PDF URLs | Resolved | Short-lived HMAC signed render tokens (5-min TTL, scope+resource bound); regression-tested in `tests/pdf-render-token.test.ts` |
| Production build fails at `next/font` | Resolved | `next` upgraded 15.5.26 -> 15.5.29 (broken internal font loader). Note: stale `.next` webpack caches can still reproduce the failure locally; clean builds pass |
| No security headers | Resolved | CSP/HSTS/frame/referrer policies in `next.config.js` |
| No self-service email/password signup | Resolved | Login page now has sign-in/signup mode toggle with email-confirmation handling |
| Dependency advisories (12: 1 critical, 6 high, 5 moderate) | Mostly resolved | Now 2 remaining (next moderate, postcss high), both requiring the Next 16 migration. Majors completed: openai v6, zod v4 (with `z.record` two-arg + `ZodError.issues` migrations), sharp 0.35 |
| No automated test suite | Resolved (foundation) | vitest + 58 passing tests: render tokens, password hashing, balance-sheet math, 24-case entitlement matrix |
| Entitlements diffuse/untested | Resolved (architecture) | Policy extracted into pure `deriveServiceAccess()` in `lib/server/service-access-derive.ts`; full matrix regression-tested |
| `/get-funded` orphan Google Form funnel | Resolved | Page deleted; permanent 308 redirect to `/cash-flow-analysis`; removed from sitemap |
| Customer dashboard not universal / no upgrade path | Resolved (v1) | All services render for every authenticated user; locked services show upgrade CTAs; nav dashboard links added desktop+mobile |
| Dead legacy cover-letter generation | Resolved | 2,215 lines removed (`CoverLetterWizard`, `CoverLetterInlineForm`, support schema/hook) |
| Lint failures (254 problems) | Improved | 223 remain after autofix; remainder mostly `no-explicit-any` needing per-site type work |

### Newly observed operational note

`next build` can intermittently fail in `next/font` when reusing a populated `.next` cache (`Cannot read properties of null`); `rm -rf .next` before building reliably passes. CI should build clean or cache `.next/cache` with invalidation on lockfile changes.

## 1. Executive implementation summary

Business Lending Advocate is materially further along than a simple landing page or template store. The repository contains a functioning multi-service financing-readiness platform with:

- Public quick DSCR tooling
- A bank-level multi-period cash-flow workflow that works anonymously in the browser and optionally autosaves for signed-in users
- Five guided lender-facing financial templates
- Stripe checkout and entitlement reconciliation
- A substantial authenticated Loan Packaging dashboard
- AI-assisted lender cover-letter generation with manual editing and approval
- Private document upload, package ZIP generation, and password-protected lender links
- Native broker-fee agreement generation/signing
- A sophisticated internal admin CRM/client dashboard
- Context-aware AI assistant experiences with user-data access controls and usage limits

The largest product problem is not that the Loan Packaging dashboard or cover-letter generator is absent. Both exist and are substantial. The largest problems are:

1. **Trust and production readiness are not yet exit-grade:** secrets have been committed, user access tokens are placed in PDF print URLs sent to Browserless, dependency advisories exist, lint fails, the production build currently fails locally, and there is no meaningful automated test suite.
2. **The product architecture has parallel generations:** legacy and guided template systems, legacy and current loan-packaging records, overlapping entitlement sources, and dead/duplicate cover-letter code. This creates maintenance cost and diligence risk.
3. **The customer journey is borrower-centric and does not yet package the strongest B2B asset:** the admin CRM is close to a banker/CPA/advisor portal foundation, but there is no sellable multi-client partner product, no partner RBAC, no organization/workspace model, and no banker-facing marketing funnel.
4. **Signup and lifecycle capture are incomplete:** email/password sign-in exists, but there is no self-service email/password signup flow in the app. Google OAuth can create accounts, and admin-assisted account creation exists, but the “create your free workspace” message does not match the available email/password path.
5. **Several customer-facing and internal facts disagree:** most notably whether the comprehensive analysis requires an account. The implemented behavior is: no account is required to use it locally; an account is optional for cloud autosave/resume.

---

## 2. Verification commands and current engineering health

| Check | Result | Notes |
|---|---:|---|
| `npm run typecheck` | Pass | `tsc --noEmit --pretty false` completed successfully. |
| `npm run lint` | Fail | 254 reported problems: 193 errors, 61 warnings. Many are `no-explicit-any`, unused variables, hook dependency warnings, and fast-refresh warnings. |
| `npm run lint:funnel` | Pass with warnings | 0 errors and 4 fast-refresh warnings across core public funnel files. |
| `npm run build` | Fail in this environment | `next build` repeatedly failed inside `next/font` Google font loading with `TypeError: Cannot read properties of null (reading '1')`. The first run surfaced `app/services/templates/income-statement/page.tsx`; a retry surfaced `app/lender/[token]/page.tsx`/`Merriweather`, indicating a systemic build/font-resolution issue rather than one isolated page. There are 20 `next/font/google` usages. This must be reproduced in CI/production build settings and fixed or isolated. |
| `npm audit --omit=dev` | 12 advisories | 1 critical, 6 high, 5 moderate. Includes `next`, `sharp`, `postcss`, `follow-redirects`, `zod`, `source-map-js`, `glob`, `minimatch`, `qs`, and `openai` through `zod`. |
| Automated tests | Not found as a working suite | No meaningful unit/integration/E2E test infrastructure is currently protecting critical workflows. |

Important configuration note: `next.config.ts` sets `eslint.ignoreDuringBuilds: true`, so a production build can compile while lint remains failing. TypeScript passing is positive, but it is not a substitute for behavioral tests.

---

## 3. Public acquisition and education surface

### 3.1 Homepage and positioning

The homepage positions BLA around:

- Knowing what lenders will see before applying
- Free cash-flow/DSCR analysis
- Guided financial documents
- One organized loan package
- Optional lender support

The funnel is visually polished and borrower-focused. It includes structured data, Open Graph metadata, testimonials, analytics events, embedded analysis tooling, packaging/templates demos, and SBA 7(a) education.

Implementation files:

- `app/page.tsx`
- `app/HomePageClient.tsx`
- `app/(components)/cash-flow/CashFlowAnalysisWorkspace.tsx`
- `app/(components)/LoanPackagingDemo.tsx`
- `app/(components)/GuidedTemplateDemo.tsx`

Current audience capture gap: the site is overwhelmingly borrower-facing. There is no dedicated banker, CPA, fractional CFO, broker, or advisor landing page even though the admin CRM and packaging dashboard are naturally useful to those segments.

### 3.2 Quick DSCR calculator

Implemented as a free, fast, high-level estimate. It does not require documents, an account, or a credit pull.

Lead capture exists through “email my result” rather than forced gating. The email capture collects:

- Email
- Optional first name
- Optional business name
- Optional marketing consent
- DSCR/loan-assumption result payload
- Attribution/UTM data

Implementation files:

- `app/(components)/cash-flow/DscrQuickCalculator.tsx`
- `app/(components)/cash-flow/DscrEmailCapture.tsx`
- `app/api/dscr-results/email/route.ts`
- `lib/dscr-email-templates.ts`

Exact behavior: a visitor can use the calculator without surrendering contact information; contact is captured when they explicitly request the emailed result.

### 3.3 Bank-level cash-flow analysis

Implemented as a multi-period workflow with:

- 2024, 2025, and 2026 YTD financial inputs
- Debt category workflows
- Loan purpose, amount, term, rate, and down-payment assumptions
- EBITDA/DSCR-style calculations
- Non-recurring income/expense treatment
- Report generation and downloadable/report-ready output
- Browser-local draft persistence
- Signed-in cloud draft autosave into `cash_flow_analyses`

Exact account behavior:

- **No account is required to begin or use the workflow in the current browser.**
- **Anonymous inputs are saved in browser local storage.**
- **If signed in, meaningful inputs autosave to the account so the user can resume on another device.**

This contradicts older internal documentation that says the comprehensive analysis is “free with an account.” The master source of truth should treat the implementation above as correct.

Implementation file:

- `app/(components)/cash-flow/CashFlowAnalysisWorkspace.tsx`

Important data-detail issue: the implementation writes both `down_payment` and `down_payment293`; this is evidence of schema drift/legacy naming that should be cleaned up carefully.

---

## 4. Authentication, accounts, and customer dashboard

### 4.1 Authentication

Implemented:

- Email/password sign-in through Supabase
- Google OAuth through Supabase
- Auth callback synchronization into server cookies
- Client-account synchronization after login/callback
- Redirect sanitization for internal paths
- `/api/auth/session` POST to set server session and DELETE to sign out

Implementation files:

- `app/login/page.tsx`
- `app/auth/callback/route.ts`
- `app/api/auth/session/route.ts`

Critical product gap: there is **no self-service email/password signup flow** in the app. The login form calls `signInWithPassword`, not `signUp`. Google OAuth can create accounts implicitly, and admin workflows can create/link client accounts, but a visitor using email/password has no obvious account-creation path. This conflicts with copy such as “Create your free workspace.”

Security concern: `/api/auth/session` accepts access/refresh tokens in a POST body and sets them as server cookies. Supabase validates the session, but the endpoint should be reviewed for login-CSRF/session-fixation exposure and protected with appropriate CSRF/origin checks and cookie attributes.

### 4.2 Customer dashboard

Implemented as a service-assignment portal rather than a universal account home. It can show:

- Assigned services only
- Portal message from BLA
- DSCR/readiness snapshot
- Template progress
- Package progress
- Next required package documents
- Admin preview mode

Implementation files:

- `app/customer-dashboard/page.tsx`
- `lib/server/customer-dashboard.ts`

Exact limitation: users without an enabled `client_accounts` portal record are redirected toward `/loan-services`; the dashboard is not yet a universal authenticated command center for every user, purchase, draft, download, and next step.

---

## 5. Template system exactly as implemented

### 5.1 Current template catalog

Five templates are implemented:

1. Balance Sheet
2. Income Statement / Profit and Loss
3. Business Debt Summary
4. SBA Form 413 Personal Financial Statement
5. Personal Debt Summary

Marketing prices displayed:

- $9.99 per individual template
- $29.99 for the five-template bundle

Stripe checkout uses server-side environment-configured Stripe price IDs. There is no single server-rendered pricing catalog that couples displayed amounts to Stripe amounts, so displayed pricing and Stripe dashboard pricing can drift operationally. During this audit, the configured Stripe MCP connection pointed to an unrelated Stripe account (`Helio Astrology`), so live BLA price amounts could not be independently verified through that integration; verify them directly in the correct BLA Stripe account or with BLA account credentials.

Implementation files:

- `lib/stripe/catalog.ts`
- `lib/stripe/server-products.ts`
- `app/api/create-checkout-session/route.ts`
- `app/api/stripe-webhook/route.ts`
- `app/api/checkout/confirm-session/route.ts`

### 5.2 Guided template capabilities

Implemented capabilities include:

- Guided form schemas and sections
- Autosave/persistence
- Completion percentage and validation
- Derived metrics
- Shared profile reuse
- Multiple submission slots/versions
- Browserless PDF generation
- Packaging-dashboard integration
- In-context assistant integration

Implementation files/directories:

- `lib/loan-packaging/template-engine.ts`
- `app/api/loan-packaging/templates/route.ts`
- `app/templates/`
- `lib/templates/`

### 5.3 Parallel template generations

There are two overlapping data models:

- Legacy `template_submissions`
- Guided `guided_template_submissions`

This coexistence is intentional for compatibility/migration, but it increases complexity in access checks, dashboard state, PDF generation, AI context, and admin visibility. It should be treated as technical debt rather than a permanent architecture.

Dead/duplicative UI also exists in the cover-letter area: `CoverLetterWizard.tsx` and `CoverLetterInlineForm.tsx` use the legacy `loan_packaging` table and are not meaningfully wired into the current dashboard flow. They should be removed or explicitly isolated as legacy after migration verification.

---

## 6. Entitlements and access control exactly as implemented

Central access resolution lives in `lib/server/service-access.ts`.

Access can derive from overlapping sources:

- Paid rows in `purchases`
- Existing `loan_requests`
- Legacy `loan_packaging` rows
- Signed broker-fee agreements
- `client_accounts.service_level`
- `client_accounts.access_*` booleans
- Explicit `granted_template_types`
- Active admin status

Important exact behavior:

- Comprehensive cash-flow access is effectively universal: `canAccessComprehensive` is always true for authenticated users, and the main workflow also supports anonymous use.
- Loan Packaging and Loan Brokering include the full template bundle.
- Admin users receive broad access.
- Template access can be all five templates or selected purchased/granted templates.

Risk: a `loan_request` row can itself contribute to Loan Packaging access even when it was not created by a current paid purchase. This is useful for continuity but makes entitlement provenance ambiguous. Refund/revocation behavior is not centrally modeled. A formal entitlement policy and test matrix are needed.

---

## 7. Loan Packaging dashboard exactly as implemented

The Loan Packaging dashboard is substantial and implemented. It is not merely a checklist or a marketing mockup.

Primary implementation files:

- `app/loan-packaging/LoanPackagingDashboardClient.tsx` — approximately 5,231 lines
- `app/api/loan-packaging/dashboard/route.ts`
- `app/api/loan-packaging/documents/route.ts`
- `app/api/loan-packaging/documents/upload/route.ts`
- `app/api/loan-packaging/templates/route.ts`
- `app/api/loan-packaging/cover-letter/route.ts`
- `app/api/loan-packaging/package/route.ts`
- `app/api/loan-packaging/lender-link/route.ts`

Implemented capabilities include:

- Loan profile creation/updating
- Business description, purpose, amount, annual revenue, years in business, strengths
- Itemized use-of-funds handling and validation
- Purpose-specific document requirements
- Required/optional document checklist
- Upload/replace document files
- Skip/exclude/restore controls
- Guided template completion for missing documents
- Legacy-template compatibility
- Cash-flow prefill and summary reuse
- Weighted progress calculation
- Financing estimates
- Cover-letter workflow
- Package ZIP generation/download
- Secure lender-link creation
- Context-aware dashboard assistant

This is a real product foundation. The main completeness gaps are not basic absence; they are polish, reliability, tests, deduplication, lifecycle state, partner workflows, and lender-collaboration depth.

---

## 8. Cover-letter generator exactly as implemented

The current cover-letter system is implemented and substantially complete for a v1 workflow.

Implementation file:

- `app/api/loan-packaging/cover-letter/route.ts` — approximately 1,117 lines

Implemented behavior includes:

- `GET` existing cover-letter state/content
- `POST` generation
- `PATCH` manual editing/approval workflow
- Structured intake inputs
- OpenAI generation, defaulting to `gpt-5.1` when configured/available
- Deterministic fallback generation if AI is unavailable or fails
- Manual editing
- Approval status handling
- Browserless PDF generation
- PDF storage in private storage
- `loan_request_documents` upsert
- `generated_reports` insertion
- Dashboard completion logic that treats the cover letter as complete only when `cover_letter_status` is `approved`

Related AI assistance exists through:

- `app/api/loan-packaging/business-research/route.ts`

Exact caveat: the legacy cover-letter wizard/inline form files still exist and use the old `loan_packaging` table. Their presence makes the codebase look unfinished and creates confusion. The current implemented path is the dashboard/API path, not the legacy wizard path.

---

## 9. Document upload, package export, and lender sharing

### 9.1 Uploads

Implemented in `app/api/loan-packaging/documents/upload/route.ts`:

- Authenticated bearer-token access
- Loan Packaging entitlement check
- Loan-request ownership check
- Requirement applicability by service type and loan purpose
- Requirement-specific allowed MIME types
- Requirement-specific max file size
- File-name sanitization
- Private `loan-package-documents` storage
- Replacement of prior file
- Package ZIP invalidation after upload
- Seven-day signed URL returned after upload

Security caveats:

- Validation relies primarily on declared MIME type/extension, not file magic-byte inspection or malware scanning.
- Uploaded files can later be distributed to lenders, so malware/content scanning is important for trust.
- Signed URLs are convenient but should be minimized in lifetime and stored as durable paths rather than permanent URLs.

### 9.2 Package ZIP

Implemented in `app/api/loan-packaging/package/route.ts`:

- Completed, non-excluded documents are assembled into a ZIP
- A manifest is included
- ZIP is stored in `generated-packages`
- A generated report record is created
- A signed download URL is returned
- Uploads invalidate stale package ZIP state

### 9.3 Lender links

Implemented in:

- `app/api/loan-packaging/lender-link/route.ts`
- `app/api/lender/access/route.ts`
- `app/lender/[token]/` lender-facing surface

Security properties:

- Random 24-byte hex token
- Required password of 8–128 characters
- scrypt password hashing
- Expiration from 1–90 days
- Revocation support
- Access-event logging with success/failure, IP, and user agent
- Short-lived signed document/package URLs after password validation
- Only completed, non-excluded documents are exposed through the lender access route

Security caveats:

- There is no dedicated password-attempt throttling/lockout beyond token entropy.
- Lender link API responses return broad link rows internally; response shaping should avoid unnecessary exposure of password hashes or internal fields even to owners.
- Lender access includes `cover_letter_content` from the loan request without an obvious approval-status check in the lender access route, so draft/unapproved narrative content may be exposed if present.

---

## 10. Loan Brokering exactly as implemented

Implemented pricing/message:

- 1% of funded amount
- Due only if financing closes through a lender BLA introduces
- No upfront broker fee
- Includes packaging/template access

Implemented workflow:

- Native Broker Fee Agreement flow
- Agreement PDF generation through Browserless
- Signed agreement state stored in `broker_fee_agreements`
- Broker agreement can create/update a `loan_brokering` request
- Signed agreement PDF can become part of the document package
- Broker fee can be represented automatically in use-of-funds logic
- Admin CRM supports outreach/deal status tracking

Implementation files:

- `app/loan-brokering/agreement/LoanBrokeringAgreementClient.tsx`
- `app/api/loan-brokering/agreement/route.ts`
- `app/report/loan-packaging/broker-fee-agreement/[loanRequestId]/page.tsx`
- `app/loan-packaging/LoanPackagingDashboardClient.tsx`

Exact limitation: lender matching and outreach remain operationally manual/admin-assisted. There is no scalable lender marketplace, automated lender-fit engine, offer comparison workflow, or lender-side collaboration portal.

---

## 11. Admin CRM exactly as implemented

The admin CRM is one of the strongest assets in the codebase.

Primary files:

- `app/admin/AdminDashboardClient.tsx` — approximately 2,931 lines
- `app/api/admin/dashboard/route.ts`
- `app/api/admin/clients/route.ts`
- `app/api/admin/clients/[clientId]/route.ts`
- `app/api/admin/clients/[clientId]/packaging/route.ts`
- `app/api/admin/clients/[clientId]/documents/route.ts`
- `app/api/admin/clients/[clientId]/template/route.ts`
- `app/api/admin/reviews/route.ts`
- `app/api/admin/tasks/route.ts`

Implemented capabilities include:

- Client creation/linking
- Service-level assignment
- Template entitlement assignment
- Portal activation and client portal message
- Cash-flow visibility
- Template visibility
- Loan Packaging visibility
- Document visibility
- Deal stage management
- Priority management
- Lender outreach status
- Estimated broker-fee display
- Notes/reviews/tasks
- Admin preview of the customer portal
- Admin-assisted packaging/template workflows
- Search, filtering, sorting, and pagination

This is close to the foundation for the banker/advisor dashboard thesis. What is missing is not operational capability but productization: organization accounts, partner roles, permission boundaries, white-label branding, client invitations, banker-specific UX, reporting, subscription billing, compliance controls, and a scalable onboarding flow.

Admin access currently depends on:

- A hardcoded allowed-email set in `lib/server/admin-access.ts`
- Active rows in `admin_users`
- Optional bootstrap environment variable when no admins exist

This is workable for a tiny founder-led team but not a scalable enterprise control plane. It lacks RBAC, MFA enforcement evidence, granular scopes, organization tenancy, and comprehensive admin audit trails.

---

## 12. AI assistant exactly as implemented

Primary implementation files:

- `app/api/ai/assistant/route.ts`
- `lib/ai/context-assistant.ts`
- `app/(components)/ai/GlobalLendingAssistant.tsx`

Implemented scopes:

- `global`
- `loan_packaging_dashboard`
- `template`

Implemented controls:

- Authenticated scopes require sign-in
- Loan Packaging/template scopes check service entitlement
- User/IP/global quotas
- Burst and daily limits
- Usage key hashing
- Context sanitization/truncation
- Prompt language that treats application context as untrusted reference data
- Instructions not to invent data or promise approval
- Guardrails against asking for highly sensitive information
- Navigation actions generated server-side rather than invented by the model

Exact answer to “Is the chatbot linked up to the user’s data?”: **yes, when the user is authenticated.** The global assistant can use saved cash-flow analysis data, template submissions, loan packaging progress, service access, profile information, missing document state, cover-letter state, and derived metrics. Anonymous global use receives generic service context only.

Caveat: sending detailed financial/business context to OpenAI increases privacy/compliance obligations. Data-minimization, retention, model-provider terms, customer disclosures, and possibly customer opt-out controls should be reviewed before scaling.

---

## 13. Security and privacy red flags

### Critical

1. **Committed secret file:** `supabase/functions/.env` is tracked in git and contains an actual `OPENAI_API_KEY` value. The key should be treated as compromised. Rotate it immediately, remove the file from the index, scrub git history if appropriate, and add a correct ignore rule. The current `.gitignore` ignores `supabase/functions/*/.env` but not `supabase/functions/.env` itself.
2. **User bearer tokens in PDF URLs:** Browserless PDF generation sends print URLs containing the user’s Supabase access token in the query string. Examples include cover-letter, template, and broker-agreement PDF generation. These URLs are transmitted to a third-party rendering service and may persist in logs, browser history, monitoring, error traces, or infrastructure logs.

### High

3. **Production build currently fails locally** at `next/font` during compilation. This blocks reliable verification and may block deployment depending on CI/environment behavior.
4. **Dependency advisories:** 12 production advisories, including a critical Next.js advisory and several high-severity advisories.
5. **No automated behavioral test suite** for money, entitlement, PDF, upload, lender-link, webhook, or AI flows.
6. **No malware/content validation for lender-bound uploads** beyond MIME/size checks.

### Medium

7. **No app-level security headers configured** in `next.config.ts` — no explicit CSP, HSTS, frame protection, referrer policy, or permissions policy. Some platform defaults may exist, but they are not controlled in code.
8. **Auth session endpoint needs CSRF/origin review** because it sets server cookies from posted tokens.
9. **Lender password attempts are not explicitly rate limited** beyond the high-entropy token requirement.
10. **Admin controls are not enterprise-grade** — hardcoded email gate plus active admin rows is adequate for a tiny team but not for banker/B2B scale.
11. **Entitlement provenance is diffuse** and refund/revocation semantics are unclear.
12. **Detailed user financial data is sent to AI provider contexts**; privacy disclosures and minimization should be reviewed.

---

## 14. Customer-facing truth inconsistencies requiring correction

| Topic | Current implemented truth | Conflicting/stale claim |
|---|---|---|
| Comprehensive cash-flow account requirement | No account required; browser-local persistence anonymous, account optional for cloud autosave/resume | Older docs/FAQ-style text saying “free with an account” |
| Email/password signup | Sign-in exists, but no self-service `signUp` flow exists in app | Copy such as “Create your free workspace” implies account creation |
| Cover-letter completeness | Current dashboard/API implementation is substantial and functional | Legacy wizard files remain and make the feature look incomplete |
| Loan Packaging completeness | Dashboard is implemented and broad | Older docs/expectations may describe it as planned/incomplete |
| Pricing | Marketing consistently shows $9.99, $29.99, $499, 1% success fee | Prices are not centrally coupled to Stripe amounts, so operational drift is possible |

---

## 15. Highest-priority implementation corrections

Priority order:

1. Rotate the exposed OpenAI key; remove `supabase/functions/.env` from version control and scrub history as appropriate.
2. Replace query-string bearer-token PDF rendering with short-lived signed render tokens stored server-side, server-to-server rendering contexts, or another design that does not disclose user session tokens to Browserless.
3. Restore a passing production build and make CI fail on typecheck, lint, build, tests, and audit thresholds.
4. Add a real signup flow or change copy/funnel so email users are not stranded.
5. Create a universal authenticated account dashboard for every user, not only portal-enabled admin-managed clients.
6. Formalize entitlement policy with tests for purchase, bundle, brokering, admin grant, refund/revocation, legacy rows, and template slots.
7. Add upload malware/content validation and stronger file-type verification.
8. Shape lender-link responses, add password-attempt throttling, and ensure only approved cover-letter content is exposed.
9. Consolidate legacy/current packaging and template systems behind a migration plan.
10. Remove or rebuild `/get-funded`; it is still included in `app/sitemap.ts` even though it embeds a legacy Google Form outside the portal/CRM data model.
11. Productize the admin CRM into a partner/banker portal instead of treating it only as an internal tool.
