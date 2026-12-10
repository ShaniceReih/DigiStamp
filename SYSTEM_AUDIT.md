# System audit and implementation map

The initial source audit used local baseline commit `8f7547c` on `main`, after the requested GitHub sync. The working tree was clean before that update; hosted access was not initially supplied. A subsequent authenticated production inspection, approved encrypted backup and backend rollout were completed on 2026-12-10. See DEPLOYMENT_STATUS.md for current evidence and limits; the architecture map below retains the original audit context.

## Existing architecture retained

| Area | Existing implementation | Update |
|---|---|---|
| Application | React/TypeScript/Vite, state-based screens in App, compact customer shell and owner workspace | Extend existing screens, lazy-load operational tools, retain brand assets and typography. |
| Routing | `/` for welcome/auth/wallet/workspace; `?shop=` for café QR destinations | Preserve destinations; handle the configured recovery query and Auth events, including recovery initialization/reload races. |
| Authentication | Supabase email/password, canonical UUID/profile, username/customer code, profile identity synchronization and private photos | Retain accounts and photo services; add recovery, recent email proof, individual password verification, confirmed email requests and safe deletion. |
| Roles | Implicit customer, shop_staff owner/cashier and existing platform_admins | Extend staff assignments with a branch; reuse existing role system and backend authorization. |
| Loyalty | Existing business-level loyalty_accounts, rewards, purchase_transactions and reward_redemptions | Keep balances/IDs; extend purchases with branch/campaign and anonymized analytics attribution. Reuse rewards as configurable loyalty campaigns. |
| Security | Existing RLS, definer RPCs, unique receipts, audit_events, sole-owner/last-admin deletion guards | Close legacy stamp grants; expose only service-authorized password-confirmed issuance/claims, improve anonymization and session/attempt checks. |
| Commercial access | Legacy shop_feature_access customization/trials; display-only old package catalog | Central plan/subscription history and SQL entitlements; migrate existing access without inventing payments; make legacy records historical. |
| Engagement/reporting | Reports/Play placeholders, no feedback or wheel records | Add actual SQL-backed analytics, private verified feedback, transactional promotions and filtered protected CSV downloads. |
| Deployment/email | Vite build, minimal Edge config, no checked-in hosting workflow or email identity/settings | Document coordinated rollout, hosted Auth/SMTP gates, actual environment requirements and branded templates. No deployment was performed. |

## API responsibilities

- Existing Supabase table reads remain constrained by RLS. Customer wallet/history stays personal; cashiers read assigned-branch purchases; owners manage only their business.
- The `account-management` Edge endpoint verifies active sessions and individual credentials for stamp awards, promotional claims, email changes and deletion. Recovery is public, generic and rate-limited. Reset requires recent verified email authentication. Auth user updates use its verified bearer endpoint; no administrative immediate-email replacement is used.
- Private service RPCs `secure_award_purchase` and `secure_claim_promotion` are unavailable to browsers. Legacy authenticated stamp RPC grants are revoked.
- `merchant_analytics`, `merchant_export`, `merchant_feedback` and owner configuration RPCs check role, tenant scope and centralized subscription permissions in SQL. The frontend reflects those permissions without being their authority.
- `customer_engagement`, `submit_feedback` and `spin_wheel` resolve the authenticated customer internally. The database determines outcomes and reserves stock; client wheel geometry is presentation.
- Existing administrator account/audit tools are retained, with membership/complimentary assignments, configurable limits and service-request administration added. Unverified administrator email replacement is replaced by the owner-confirmed flow.

## Data preservation and release strategy

Migrations 001–009 remain unchanged. New migrations 010–014 extend the existing model transactionally. Existing businesses get a main branch, existing cashier assignments and purchases are attributed there, balances and account/customer codes remain unchanged, and existing trial expiration dates are retained. Historical campaign tags are not guessed. A dedicated nonempty-schema regression verifies these invariants using pre-upgrade records.

Branches share the existing business loyalty balance; purchase attribution preserves branch reporting and authorization. This follows the existing account model and the stated implementation assumption. Separate branch currencies would require a different product decision and migration.

Production schema compatibility and legacy receipt collisions were inspected before the approved backend rollout; protected record fingerprints were unchanged afterward. Future changes and the remaining email, concurrency and device checks still require appropriate validation. See DEPLOYMENT.md for the security API cutover order and DEPLOYMENT_STATUS.md for completed deployment checks. No database reset or production account deletion was performed.
