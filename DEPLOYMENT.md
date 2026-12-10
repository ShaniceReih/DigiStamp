# Deployment and verification

The initial production backend rollout was explicitly approved and completed on 2026-12-10; see DEPLOYMENT_STATUS.md for its scope and verification limits. The instructions below remain the guide for subsequent environments and releases. Rehearse changes in staging first and obtain the project owner's explicit approval before a future production rollout. Preserve existing records and hosted configuration.

## Local development

Use Node.js 24 LTS and the existing npm lockfile. Copy `.env.example` to a local `.env` and supply the **public** Supabase project URL and publishable/anon key. Never put a service-role key in a `VITE_` variable. Install with `npm ci`, then run `npm run dev`. A site built without the two public variables shows a service-configuration message; it cannot connect to a database.

`npm test` exercises every migration in a disposable PostgreSQL-compatible PGlite instance with simulated Auth/storage schemas. It tests real SQL authorization, expiry, receipts, metrics, promotions, feedback and anonymization. No external database URL is used. Auth endpoint tests mock the authentication provider; they do not demonstrate real email delivery or hosted Auth configuration. Browser fixtures are under ignored tooling folders and are not included in the app.

Run `npm run build`, `npm run lint`, `npm test`, and `npm run emails:build`. Build with the intended public variables to produce a functional deployment. Test fixtures use an intercepted preview-only origin and must never be used as deployment configuration.

## Schema changes

Apply existing migrations 001–009 as already recorded, then the new migrations in order:

1. `010_business_entitlements.sql`: branches, branch scopes, analytics keys on existing purchases, centralized plans/subscription history, one-time complimentary grants, customization requests.
2. `011_secure_purchases.sql`: private rate-limit storage, active-session verification, service-only stamp issuance, campaign configuration and revocation of legacy browser stamp RPCs.
3. `012_customer_engagement.sql`: verified feedback, wheel campaigns/prizes/spins, atomic promotion claims, customer activity RPC and identity scrubbing.
4. `013_retention_reports.sql`: private aggregation, authorized analytics and CSV source RPCs.
5. `014_workspace_controls.sql`: scoped staff lists, administrator membership cancellation and privacy-safe audit handling during cascading deletion.

Every migration is transactional. None resets the schema or replaces existing account IDs, business IDs or balances. Pre-existing anonymous history is not fabricated. Check for case-insensitive receipt collisions before applying the new branch receipt index; resolve any real data conflicts with the owner rather than deleting rows automatically. Review schema drift against the checked-in migrations. If old migrations were applied manually, reconcile the migration history before using `supabase db push`; do not blindly replay them and do not use `db reset` on an existing environment.

Plan a coordinated release: migration 011 intentionally closes the old stamp API, so old browser clients cannot continue issuing stamps without password verification. Prepare the Edge function and frontend, stage the complete release, and schedule a short maintenance window for production migration/function/frontend cutover. Refresh/reload checkout clients after release. Do not restore the insecure legacy grants as a compatibility workaround.

## Edge function and secrets

Deploy the existing `account-management` function after all new migrations are applied. Its gateway `verify_jwt=false` is intentional for public recovery; every other action validates the user's JWT through Auth and verifies its backing session. Stamp/claim RPCs are executable only by `service_role`, never directly by browser clients.

Required Edge environment:

- Supabase-provided `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- `APP_ORIGIN`: exact approved application origin(s); first is the recovery redirect destination.
- `SECURE_EMAIL_CHANGE_ENABLED=true`: set only after verifying the hosted double-confirmation settings described in EMAIL_SETUP.md.

Deploy with the Supabase project owner's existing CLI/workflow. For Supabase CLI 3, use an explicit target, for example `supabase functions deploy account-management --remote=<project-ref> --no-verify-jwt --use-api`. Hosted mutations require `--yes` in agent mode only after the owner has authorized that exact rollout. CLI 3 database commands target the local database by default; specify `--remote=<project-ref>` for every hosted operation. This documentation does not authorize a future production deployment.

Configure verified SMTP sender/reply-to and upload/enable authentication and notification templates following EMAIL_SETUP.md. SMTP values are not frontend configuration. No payment-provider secret is required because no payment integration is claimed or simulated.

## Role boundaries

- Customers: own wallet, purchase/promotional history, own verified-visit feedback and eligible games.
- Cashiers: own branch checkout/history and password-confirmed prize claims; no merchant analytics, subscriptions, campaign editing or business-wide access.
- Owners: own business and branches, staff, entitled reports/configuration, services and subscriptions view. A business's branches share its loyalty balance. Existing one-staff-assignment-per-business constraint remains.
- Platform admins: existing account administration plus audited membership/complimentary assignments, configurable branch/campaign limits and service request status.

Subscription checks happen inside SQL as well as the UI. Old `shop_feature_access` data is retained for history, not used to override new plan permissions. Direct stamp APIs have no authenticated grants. Successful password resets revoke refresh sessions; already issued access tokens expire separately, with sensitive Edge calls additionally checking active sessions.

## Staging smoke-test gates

Use newly created dedicated accounts and disposable records, never existing production accounts, for destructive tests.

- Deliver confirmation, recovery, double email-change confirmation and security notifications to actual test inboxes; test expired/reused links and bad passwords.
- Verify password reset ends other sessions; verify a signed-out access token cannot issue stamps through the Edge endpoint.
- Award a purchase by customer QR/code/username; exercise café QR destination and test duplicate normalized receipts, rapid double submission, wrong branch and another merchant's IDs.
- Check known purchase records against dashboard and all CSV filters; ensure customer deduplication across branches and Manila date boundaries.
- Assign Basic/Premium/Gold, a complimentary month, grace and expired access. Verify real REST/RPC calls cannot bypass permissions. End/downgrade without removing balances/history.
- Publish a test wheel, exercise parallel spins from separate sessions against limited inventory, retry request IDs, pause/end, expire an earned perk and attempt repeated/cross-merchant claims.
- Submit/review feedback and verify another business cannot read it.
- Delete dedicated customer/staff accounts, test sole-owner/last-admin guards and retained anonymized history. Choose and document the business's actual retention period/policy before launch; this implementation makes no legal retention-duration claim.
- Test camera permissions on a real mobile device and actual multi-device Auth/session behavior. Browser emulation does not validate physical cameras or the hosted Auth/storage services.

## External requirements still outstanding

The initial production migrations, Edge deployment, public frontend configuration and explicit production approval are complete. Existing production URLs/redirects and custom SMTP configuration were inspected and preserved. Actual delivered mail/domain/headers/templates, remaining hosted authentication policy settings, dedicated-account smoke tests, real multi-session concurrency and physical device checks remain to be validated. Payment collection/recurring billing remains deliberately unimplemented until a real provider is selected and verified. Loyalty reward redemption remains the existing future workflow; promotional reward issuance/claims are implemented.
