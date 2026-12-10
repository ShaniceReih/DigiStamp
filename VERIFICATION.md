# Local verification and release gates

Verification date: 2026-12-10 (Asia/Manila). The checks below describe the initial local implementation. The subsequent owner-approved production backend rollout is recorded separately in DEPLOYMENT_STATUS.md; its infrastructure checks do not certify every authenticated user workflow or actual mail delivery.

## Completed checks

| Check | Result | Scope |
|---|---|---|
| TypeScript/Vite production build | Pass | Compilation/code splitting checked with preview-only public configuration and the final unconfigured build. Actual deployment values are still required; no preview credentials are shipped as defaults. |
| Oxlint | Pass, no warnings | Frontend, scripts and tests in the existing lint configuration. |
| Automated tests | 35 pass, 0 fail | Existing regressions plus real SQL migrations/permissions/metrics/promotions, recovery routing, mocked Auth endpoint behavior, CSV and template checks. |
| Deno Edge type-check | Pass | `npx deno check --no-lock supabase/functions/account-management/index.ts`, including the pinned Supabase SDK types. |
| Migration execution | Pass | All migrations 001–014 applied to a disposable PGlite PostgreSQL instance with simulated Supabase Auth/storage schemas. |
| Browser integration | 28 screen checks pass | Playwright/installed Chrome, with the real SQL migrations and RPCs in the isolated database. Auth/SMTP and HTTP transport are intercepted. Captures/check counts are recorded in the ignored `.taste-skill/major-update/results.json`. |
| Responsive controls | Pass | 320/390px phones, 768px tablet and 1440px desktop; no horizontal document overflow, no visible form/button controls under 44px, and no browser page errors in checked scenarios. |
| Chart readability | Pass | Unscaled HTML labels at 12px and a 180px plot; browser checks enforce at least 12px labels and 160px chart height. |
| Design checks | Pass at stated scope | Mechanical detector returned no findings. Independent reviewer found two material issues, then scored both resolved and returned ship for that fix list. This is not a security or production certification. |

## Security and correctness exercised

- Invalid/missing/revoked credentials, wrong passwords, authentication throttling and isolated proof-session cleanup. Successful checks release the limiter slot so busy cashiers are not capped at five valid purchases per ten minutes.
- A populated pre-upgrade schema retains identical account/customer identifiers, stamp/point balances, receipt IDs/timestamps and trial expiration after migration.
- Service-only stamp/claim RPCs and closed legacy browser stamp grants. The server supplies the actor ID, not an ID submitted by the browser.
- Owner/cashier/customer/admin boundaries and cross-business/branch isolation; normalized receipt uniqueness, duplicate submissions and atomic balance updates.
- Visit counts independent of stamp quantity; Manila midnight boundaries, current/previous calendar periods, new versus returning definitions, repeat rate, average gaps, campaign goals, branch deduplication and first-visit ties.
- Extra promotional stamps included in stamp activity/totals without inventing purchase visits.
- Feedback linked to the correct customer's purchase, duplicate rejection, owner-only review and no public publication.
- Prize weights, inventory exhaustion, per-customer/per-visit eligibility, idempotent request IDs and repeated-claim rejection. SQL row locks enforce serialization; real multi-connection load testing remains a staging gate.
- Membership assignment permissions, one-time complimentary grants, price/feature lookup, expiry, downgrade and preserved balances/history.
- Safe deletion guards, preserved purchase facts, anonymized analytics keys, scrubbed identity/email audit snapshots, and cleanup-failure behavior using test accounts only.
- Generic recovery responses and fixed redirects, recent verified email-recovery session requirement, password strength, and global refresh-session revocation calls. Email/password writes use the verified Auth user REST endpoint; a forwarded SDK header alone is not mistaken for an SDK-managed session.
- Valid recovery links and reloads reach the reset form even when Auth consumes the URL before React subscribes to PASSWORD_RECOVERY; ordinary password sessions and expired email proofs cannot use that fallback.
- CSV commas/quotes/newlines, formula prefixes and whitespace, empty metadata, filtered actual records and exclusion of customer email/private feedback text.
- Eight branded email templates with provider confirmation tokens, no unescaped user metadata, and no invented official sender address.

Browser checks also exercise merchant analytics/CSV, monthly mode, feedback, subscription comparison and requests, branch creation, wheel draft creation, wrong/correct checkout passwords, actual recorded spins and staff promotional claims, customer feedback/history/settings, administrator complimentary assignments and expired/grace views. Captures stay out of the production data path.

## Outstanding external validation

- Repeat the remaining workflow checks in a dedicated hosted staging environment. Production migrations/function and the live public frontend configuration are now deployed; see DEPLOYMENT_STATUS.md.
- Verify actual SMTP/domain/sender/Reply-To headers and delivered templates, double email confirmation, security notifications and password policy. Existing production URLs/redirects and custom SMTP configuration were preserved during rollout.
- Verify actual delivered/expired/reused recovery links, duplicate-email behavior, cross-device refresh-session revocation and Auth provider rate-limit capacity. Each checkout password confirmation makes an Auth verification request; configure provider quotas for actual traffic and use only trusted end-user-IP forwarding supported by the deployment.
- Run stock/duplicate-request tests from separate live staging sessions, test real mobile camera permission/scanning and exercise existing storage/photo workflows against hosted services.
- Review and document the business's actual retention policy. No legal retention-duration claim is made.
- Obtain explicit project-owner approval before future production deployments; approval for the initial backend rollout was received and executed. No payment integration is present; loyalty reward redemption remains the existing future workflow, while promotional claims are implemented.

See DEPLOYMENT.md and EMAIL_SETUP.md for the ordered rollout and required settings. Production infrastructure verification must be distinguished from the dedicated-account, delivery, concurrency and device checks still outstanding.
