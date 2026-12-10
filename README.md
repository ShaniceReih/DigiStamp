# DigiStamp

DigiStamp is a mobile-first loyalty app built with React, TypeScript, Vite and Supabase. Customers collect business-specific stamps; owners and branch cashiers verify purchases using the existing dual QR workflow and their own password.

The major system update's Supabase backend was deployed with the project owner's approval on 2026-12-10. The live Vercel frontend and Supabase schema/function are now aligned. Existing records and hosted Auth/SMTP settings were preserved. See [deployment status](DEPLOYMENT_STATUS.md) for completed checks and remaining dedicated-account, email and device validation.

## Run locally

Use Node.js 24 LTS. Run `npm ci`, copy `.env.example` to an ignored `.env`, supply `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, then run `npm run dev`. Never expose a service-role key to Vite or the browser. Without public service configuration, the app displays an unavailable state rather than a blank screen.

Run `npm run build`, `npm run lint`, `npm test`, and `npm run emails:build`. Tests use a disposable PostgreSQL-compatible engine and mocked Auth, without production accounts or credentials. Browser fixtures and screenshots remain in ignored tooling directories.

## Included workflows

- Recovery/reset, password visibility and validation, confirmed email changes, protected deletion and refresh-session revocation.
- Password-confirmed, atomic purchase stamps by QR, customer code or username, with receipt, branch, campaign and individual staff audit.
- Owner analytics and monthly reports using real purchases: unique/new/returning/repeat customers, visit charts, frequency, inactivity, campaign and branch comparisons.
- Backend-authorized CSV downloads with filter precision, timestamp metadata and spreadsheet formula protection.
- Private verified-visit feedback and merchant review.
- Optional owner-configured Spin the Wheel: server outcomes, stock and eligibility limits, scheduling, earned reward history and protected claims.
- Basic/Premium/Gold membership administration, one-month complimentary Premium, configurable limits, expiry/read-only grace, branch/staff management and optional PHP1500 service requests.

Payments, automatic charging and invoice generation are not integrated. Existing loyalty reward redemption remains a future workflow; promotional reward claims are implemented. External setup and live smoke-test requirements are tracked explicitly rather than treated as completed.

## Project documentation

- [Implementation checklist and audit](IMPLEMENTATION_CHECKLIST.md)
- [Source audit and architecture map](SYSTEM_AUDIT.md)
- [Changed/new file inventory](IMPLEMENTATION_FILES.md)
- [Deployment, migrations, permissions and staging gates](DEPLOYMENT.md)
- [Production backend deployment status](DEPLOYMENT_STATUS.md)
- [Email/authentication configuration](EMAIL_SETUP.md)
- [Subscription matrix and analytics definitions](ANALYTICS.md)
- [Local verification evidence and remaining checks](VERIFICATION.md)
- [Changelog](CHANGELOG.md)
- [Product context](PRODUCT.md) and [existing visual system](DESIGN.md)

Migration files 001-009 remain unchanged. Migrations 010-014 extend the existing business, reward and purchase records; they do not reset accounts, IDs or stamp balances. Branches share the business's balance and retain individual visit attribution. Preserve the migration order and coordinate the updated Edge function/frontend with the security grant changes.
