# Membership and services

The owner Subscription screen reads the database's actual `merchant_subscriptions` and `subscription_plans` records. The authoritative feature matrix, defaults, expiry and metric definitions are in [ANALYTICS.md](ANALYTICS.md).

Digi Basic costs PHP799/month, Digi Premium PHP1299/month, and Digi Gold PHP1999/month. The catalog does not assign access. Platform administrators grant audited manual/paid access or a one-time complimentary calendar month of Premium; owners cannot activate or extend their own membership. Complimentary/manual access does not fabricate a payment.

Expiration preserves customer balances, business records and history. New writes stop; an optional administrator-configured grace period permits read-only reports. Both frontend and SQL enforce the same entitlement boundaries. Legacy `shop_feature_access` records remain available for historical administration but no longer grant plan features.

Owners can request advanced customization, on-site training or specialized configuration for PHP1500 per service. Standard onboarding/basic customization remains included. Requests record business, requester, details, time and status and are managed in the administrator workspace. No immediate payment is requested.

No online payment collection, recurring charges or invoice generation is implemented. Follow [DEPLOYMENT.md](DEPLOYMENT.md) for staged rollout and required actual service configuration.
