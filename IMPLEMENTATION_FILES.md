# Changed and new files

Baseline: commit 8f7547c. This inventory covers the major system update. Ignored browser fixtures, screenshots, build output and installed dependencies are excluded.

23 modified files and 45 new files (68 total).

| File | Change | Purpose |
|---|---|---|
| [.env.example](.env.example) | New | Project configuration |
| [.gitignore](.gitignore) | Modified | Project configuration |
| [ANALYTICS.md](ANALYTICS.md) | New | Documentation |
| [BILLING.md](BILLING.md) | Modified | Documentation |
| [CHANGELOG.md](CHANGELOG.md) | Modified | Documentation |
| [DEPLOYMENT.md](DEPLOYMENT.md) | New | Documentation |
| [DEPLOYMENT_STATUS.md](DEPLOYMENT_STATUS.md) | New | Production rollout scope and verification |
| [DESIGN.md](DESIGN.md) | Modified | Documentation |
| [EMAIL_SETUP.md](EMAIL_SETUP.md) | New | Documentation |
| [emails/templates.json](emails/templates.json) | New | Email/configuration tooling |
| [IMPLEMENTATION_CHECKLIST.md](IMPLEMENTATION_CHECKLIST.md) | New | Documentation |
| [IMPLEMENTATION_FILES.md](IMPLEMENTATION_FILES.md) | New | Documentation |
| [package-lock.json](package-lock.json) | Modified | Project configuration |
| [package.json](package.json) | Modified | Project configuration |
| [PRODUCT.md](PRODUCT.md) | New | Documentation |
| [README.md](README.md) | Modified | Documentation |
| [scripts/build-email-templates.mjs](scripts/build-email-templates.mjs) | New | Email/configuration tooling |
| [src/AccountSettings.tsx](src/AccountSettings.tsx) | Modified | Application interface / logic |
| [src/AdminCommercial.tsx](src/AdminCommercial.tsx) | New | Application interface / logic |
| [src/AdminPanel.tsx](src/AdminPanel.tsx) | Modified | Application interface / logic |
| [src/AnalyticsPanel.tsx](src/AnalyticsPanel.tsx) | New | Application interface / logic |
| [src/App.tsx](src/App.tsx) | Modified | Application interface / logic |
| [src/BillingPackages.tsx](src/BillingPackages.tsx) | Modified | Application interface / logic |
| [src/BillingPanel.tsx](src/BillingPanel.tsx) | Modified | Application interface / logic |
| [src/BranchManager.tsx](src/BranchManager.tsx) | New | Application interface / logic |
| [src/CafeSettings.tsx](src/CafeSettings.tsx) | Modified | Application interface / logic |
| [src/CashierPanel.tsx](src/CashierPanel.tsx) | Modified | Application interface / logic |
| [src/ConfiguredApp.tsx](src/ConfiguredApp.tsx) | New | Application interface / logic |
| [src/CustomerEngagement.tsx](src/CustomerEngagement.tsx) | New | Application interface / logic |
| [src/DigiStampHome.tsx](src/DigiStampHome.tsx) | Modified | Application interface / logic |
| [src/features.css](src/features.css) | New | Application interface / logic |
| [src/FeedbackPanel.tsx](src/FeedbackPanel.tsx) | New | Application interface / logic |
| [src/lib/accountSecurity.ts](src/lib/accountSecurity.ts) | New | Application interface / logic |
| [src/lib/billingCatalog.ts](src/lib/billingCatalog.ts) | Modified | Application interface / logic |
| [src/lib/loyalty.ts](src/lib/loyalty.ts) | Modified | Application interface / logic |
| [src/lib/recovery.ts](src/lib/recovery.ts) | New | Application interface / logic |
| [src/lib/reports.ts](src/lib/reports.ts) | New | Application interface / logic |
| [src/lib/subscriptions.ts](src/lib/subscriptions.ts) | New | Application interface / logic |
| [src/main.tsx](src/main.tsx) | Modified | Application interface / logic |
| [src/MerchantHome.tsx](src/MerchantHome.tsx) | Modified | Application interface / logic |
| [src/PasswordField.tsx](src/PasswordField.tsx) | New | Application interface / logic |
| [src/PasswordRecovery.tsx](src/PasswordRecovery.tsx) | New | Application interface / logic |
| [src/ShopVisit.tsx](src/ShopVisit.tsx) | Modified | Application interface / logic |
| [src/Wheel.tsx](src/Wheel.tsx) | New | Application interface / logic |
| [src/WheelManager.tsx](src/WheelManager.tsx) | New | Application interface / logic |
| [supabase/config.toml](supabase/config.toml) | Modified | Project configuration |
| [supabase/functions/account-management/index.ts](supabase/functions/account-management/index.ts) | Modified | Trusted Edge endpoint |
| [supabase/migrations/010_business_entitlements.sql](supabase/migrations/010_business_entitlements.sql) | New | Database migration |
| [supabase/migrations/011_secure_purchases.sql](supabase/migrations/011_secure_purchases.sql) | New | Database migration |
| [supabase/migrations/012_customer_engagement.sql](supabase/migrations/012_customer_engagement.sql) | New | Database migration |
| [supabase/migrations/013_retention_reports.sql](supabase/migrations/013_retention_reports.sql) | New | Database migration |
| [supabase/migrations/014_workspace_controls.sql](supabase/migrations/014_workspace_controls.sql) | New | Database migration |
| [supabase/templates/confirmation.html](supabase/templates/confirmation.html) | New | Email/configuration tooling |
| [supabase/templates/email_change.html](supabase/templates/email_change.html) | New | Email/configuration tooling |
| [supabase/templates/email_changed_notification.html](supabase/templates/email_changed_notification.html) | New | Email/configuration tooling |
| [supabase/templates/invite.html](supabase/templates/invite.html) | New | Email/configuration tooling |
| [supabase/templates/magic_link.html](supabase/templates/magic_link.html) | New | Email/configuration tooling |
| [supabase/templates/password_changed_notification.html](supabase/templates/password_changed_notification.html) | New | Email/configuration tooling |
| [supabase/templates/reauthentication.html](supabase/templates/reauthentication.html) | New | Email/configuration tooling |
| [supabase/templates/recovery.html](supabase/templates/recovery.html) | New | Email/configuration tooling |
| [SYSTEM_AUDIT.md](SYSTEM_AUDIT.md) | New | Documentation |
| [tests/accountManagement.test.mjs](tests/accountManagement.test.mjs) | Modified | Regression tests |
| [tests/database.test.mjs](tests/database.test.mjs) | New | Regression tests |
| [tests/emails.test.mjs](tests/emails.test.mjs) | New | Regression tests |
| [tests/helpers/database.mjs](tests/helpers/database.mjs) | New | Regression tests |
| [tests/recovery.test.mjs](tests/recovery.test.mjs) | New | Regression tests |
| [tests/reports.test.mjs](tests/reports.test.mjs) | New | Regression tests |
| [VERIFICATION.md](VERIFICATION.md) | New | Documentation |

New database migrations are 010 through 014; migrations 001 through 009 are unchanged. See SYSTEM_AUDIT.md for architecture, ANALYTICS.md for definitions, and VERIFICATION.md / DEPLOYMENT.md for evidence and external release gates.
