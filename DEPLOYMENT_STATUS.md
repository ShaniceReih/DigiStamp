# Production backend deployment status

Date: 2026-12-10, Asia/Manila. Site: https://digistamp-topaz.vercel.app.

## Completed rollout

The project owner explicitly approved an encrypted local application-data backup followed by the Supabase backend update. The backup was encrypted with Windows DPAPI CurrentUser and verified by an in-memory decrypt/hash roundtrip. It remains on the operator's laptop, excluded from GitHub. It contains the approved public application records and excludes Auth passwords, tokens, Auth user records and sessions. It is not a full physical/Auth/infrastructure backup; restoration requires the same Windows profile and the separately captured schema.

The live database's earlier schema matched migrations 001-009, including the supported existing customer-code generator. Its missing migration history was reconciled as already applied, without replaying old SQL. The deployment preview contained exactly migrations 010-014; all five were applied successfully. A subsequent preview reports no pending migrations.

The `account-management` Edge function is active. `APP_ORIGIN` matches the production website. `SECURE_EMAIL_CHANGE_ENABLED=false` remains intentional until real double-confirmation testing is complete. The unrelated existing `smart-responder` function and its source were retained. Existing production Auth URL/redirects, SMTP and other inspected settings were preserved; the local development configuration was not pushed over them. Vercel was already serving the corresponding frontend.

## Live checks passed

- Migration history records versions 001-014. All nine new application tables have row-level security enabled.
- Protected before/after record fingerprints match for profiles, shops, staff assignments, wallets, original purchase fields, original reward fields and legacy access. Existing business row counts match; expected migration audit entries were added. No account or balance reset occurred.
- All historical purchases have branch/customer analytics attribution. Customer/account codes and original trial expiration dates were preserved.
- New tables, columns and APIs no longer return missing-schema/function errors. Signed-out reads of private resources are rejected as expected.
- Private purchase/claim functions and legacy stamp functions have no anonymous/authenticated execution grants. The intended customer/merchant read APIs require authenticated access.
- Server preflight accepts the production origin. Unapproved origins receive 403, missing/invalid sessions receive 401, and invalid recovery input receives 400 before any email is sent.
- The signed-out live mobile page and its JavaScript assets load without page errors or failed requests.

## Remaining validation and business configuration

These checks establish infrastructure deployment and preservation, not end-to-end certification of every hosted workflow. Authenticated browser purchase/claim/reset/deletion flows, real delivered/reused/expired email links, security notifications, physical cameras/photos and separate-session concurrency still need dedicated test accounts/inboxes/devices. The database inspection endpoint's enforced read-only role cannot assume authenticated user roles; production authorization was inspected through grants/RLS and anonymous denial, with deeper role workflows covered by isolated local tests.

Memberships retain their original expiration. Deployment does not renew an expired trial, infer payment or grant Gold. An authorized platform administrator must assign the intended plan and expiry in **Developer admin > Memberships & customization services**. Paid assignments record an offline decision; they do not charge a payment method. A prior complimentary grant is not reset.

Existing hosted SMTP and Auth settings remain in place. Validate actual templates, sender/Reply-To, confirmation behavior and password policy before claiming the email/security workflow is fully production-tested. Email changes remain disabled by the server feature flag until their confirmation flow is verified.

See [deployment guidance](DEPLOYMENT.md), [local verification](VERIFICATION.md), and [email setup](EMAIL_SETUP.md) for the remaining operational checks. Private raw audit results, schema snapshots, tooling and encrypted backup files are excluded from source control.
