# DigiStamp implementation checklist

Local implementation is verified with 35 automated tests, Deno type-checking and 28 SQL-backed browser screen checks. The owner-approved production backend rollout and live infrastructure checks are recorded in DEPLOYMENT_STATUS.md. Auth/email transport is mocked in local tests; actual delivery and authenticated browser workflows require dedicated live validation.

Status meanings: `[x]` completed at the stated local/live scope; `[ ]` outstanding. Local verification alone does not certify a hosted workflow.

## 1. System audit

- [x] Inspect React/Vite screens, Supabase authentication, SQL migrations 001–009, Edge account management, QR destinations, and existing tests.
- [x] Identify the existing canonical records: shops, shop_staff, loyalty_accounts, rewards, purchase_transactions, reward_redemptions, profiles, platform_admins, and audit_events.
- [x] Preserve existing IDs, stamp balances, both QR formats, and `?shop=` destinations.
- [x] Identify security gaps: browser-callable stamp RPCs lack fresh authentication; self deletion and email changes lack password confirmation; subscriptions are a display catalog only.
- [x] Identify deployment gaps: no checked-in deployment pipeline, SMTP credentials, payment integration, local database CLI, or production configuration supplied.

## 2. Account and security

- [x] Generic, rate-limited recovery request and expiring-link password reset.
- [x] Password visibility, strength validation, invalid-link states, session revocation.
- [x] Reauthenticated, double-confirmed email change and branded configurable email templates.
- [x] Reauthenticated deletion with ownership guards, anonymized transaction retention, and session cleanup.
- [x] Password-confirmed stamp issuance through a trusted Edge endpoint; close legacy RPC bypasses.
- [x] Branch/campaign authorization, receipt uniqueness, transaction audit, authentication throttling.

## 3. Analytics infrastructure

- [x] Extend existing purchases with branch and campaign attribution; never count QR scans as visits.
- [x] Manila-time customer, visit, retention, frequency, inactivity, branch and campaign metrics.
- [x] Current/previous period comparison, monthly reports, charts, filters, and honest empty states.

## 4. Subscription management

- [x] Central database entitlements: Digi Basic PHP799, Premium PHP1299, Gold PHP1999.
- [x] Configurable limits, administrator assignments, expiry/read-only strategy, comparison interface.
- [x] One-month complimentary Premium, audited grants, no duplicate activation or simulated payment.
- [x] Branch/staff management and optional PHP1500 service requests with administrator status tracking.

## 5. Customer engagement

- [x] Verified-visit feedback, one response per visit, merchant ratings/filtering/review.
- [x] Merchant wheel editor, draft preview, schedule, stock, eligibility, pause/end controls.
- [x] Atomic server outcomes, spin limits, earned rewards and password-confirmed claims.
- [x] Customer campaigns, feedback, personal purchase and promotional reward history.

## 6. Reporting

- [x] Backend-authorized filtered CSV reports, formula protection, generation date and useful filenames.
- [x] Monthly, visits, new/returning, repeat, frequency, campaigns, stamps, inactivity, branches, feedback and games reports.

## 7. QA and delivery

- [x] Database migrations exercised on an isolated PostgreSQL-compatible test database.
- [x] Role/tenant isolation, duplicate/idempotent requests, expiry, metrics and CSV regression tests; SQL locking tested locally. Separate live-session concurrency remains a staging gate.
- [x] Edge authentication, wrong-password, recovery, email and deletion behavior tests.
- [x] Production build, lint, existing test regressions and browser/mobile checks.
- [x] README, changelog, deployment/email configuration, feature matrix and metric definitions.
- [x] Explicitly approved production schema/function rollout, encrypted application backup and live infrastructure/security checks; protected existing records preserved.
- [ ] External production configuration and dedicated-account smoke tests (requires a configured Supabase environment; never use existing production accounts for destructive tests).

## Implementation decisions

Reuse shops as businesses, extend existing rewards as loyalty campaigns, and extend existing purchases as verified visits. Add branch attribution without changing existing business IDs or wallet destinations. Historical purchases retain their original timestamps and amounts. No historical campaign attribution will be invented.

The existing visual system remains authoritative. New controls use the current Manrope text, supplied wordmark, earth-tone tokens, compact forms, and owner workspace. Branches use one shared business balance, following the existing wallet structure and the implementation assumption stated during this task. Each purchase keeps its own branch attribution.

## External gates still open

- [ ] Apply migrations and deploy the Edge function to an approved staging environment.
- [ ] Configure actual public environment values, verified SMTP/domain, sender/Reply-To, redirect allow-list, double email confirmation and security notifications.
- [ ] Verify real delivered/expired/reused links, cross-device Auth/session behavior, hosted photo services and camera scanning using dedicated test accounts.
- [ ] Run simultaneous spins/claims from separate staging sessions and check real provider throughput limits.
- [x] Receive explicit owner approval for the initial encrypted application backup and production backend rollout; completed on 2026-12-10.
- [ ] Confirm the business retention policy and obtain approval for any future production rollout.

Payment collection/recurring billing is not implemented; this brief explicitly permits administrator-managed assignments first. Existing loyalty reward redemption is not claimed as implemented; promotional reward issuance and claims are implemented and tested. See VERIFICATION.md, DEPLOYMENT.md and EMAIL_SETUP.md for evidence and limitations.
