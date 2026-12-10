# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Customers collect café-specific stamps and rewards. Cashiers verify purchases at their assigned location. Merchant owners manage their business, branches, loyalty programs, feedback and eligible reports. Platform administrators manage accounts and subscription assignments.

## Product Purpose

Help participating cafés and food businesses understand and encourage returning customers through verified digital loyalty visits and optional merchant-funded promotions.

## Operating Context

A mobile-first application used at checkout and on customer phones. Owners also work on desktop. The business QR opens its existing café page; a customer's QR identifies their account for staff verification. A scan itself is never a purchase.

## Capabilities and Constraints

Extend the existing React, TypeScript, Vite and Supabase application. Preserve accounts, stamps, UUID relationships, café destinations and working workflows. Sensitive actions require individual reauthentication. Subscription permissions are enforced on the server. Payments and production SMTP are not configured by this implementation. No deployment or destructive production testing is authorized.

## Brand Commitments

Keep the existing DigiStamp name, supplied logo assets, café-inspired identity, Manrope controls, Fraunces wordmark and approved earth-tone palette. See DESIGN.md for implementation tokens. New surfaces are operational app screens, not marketing pages.

## Evidence on Hand

The user's major-system-update brief, existing repository and SQL migrations, and local regression tests. Production records and external credentials have not been supplied; no analytics, payments, or prize claims may be fabricated.

## Product Principles

- Record verified visits once, independently of stamp quantity.
- Isolate each merchant's data and keep staff within their authorized branches.
- Preserve history and balances across expiry and upgrades.
- Explain missing configuration and empty data honestly.
- Keep payments and complimentary access distinct.

## Accessibility & Inclusion

Use labeled forms, keyboard focus, 44px touch targets and responsive mobile layouts. Report dates in Asia/Manila by default. Reduce motion for users requesting it.
