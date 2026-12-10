# Subscription matrix and analytics definitions

## Memberships

| Capability | Digi Basic PHP799/month | Digi Premium PHP1299/month | Digi Gold PHP1999/month |
|---|---|---|---|
| Digital loyalty, dual QR, verified purchase stamps | Yes | Yes | Yes |
| Branding, rewards and merchant workspace | Yes | Yes | Yes |
| Customer count, visit graph, new/returning and repeat rate | Yes | Yes | Yes |
| Monthly overview and private customer feedback | Yes | Yes | Yes |
| Enhanced stamp quantities and multiple loyalty campaigns | No | Yes | Yes |
| Visit frequency and campaign performance | No | Yes | Yes |
| Downloadable CSV reports | No | Yes | Yes |
| Inactivity analysis | No | No | Yes |
| Branch management and branch comparisons | No | No | Yes |
| Customizable wheel and promotional rewards | No | No | Yes |
| Support level | Standard | Priority | Dedicated |

The database's `subscription_plans` and `merchant_subscriptions` are authoritative. The comparison catalog does not grant permissions or prove payment. Defaults are 1/1/10 active branches and 1/5/20 active loyalty campaigns for Basic/Premium/Gold; administrators can configure these limits. One-month complimentary membership is Premium, uses one calendar month, is recorded separately from paid/manual access, and can be granted only once per business. Existing legacy trial dates are preserved during migration. Legacy `active` customization access becomes an administrator-assigned Premium membership without inventing a payment or expiration.

Expiry/cancellation preserves accounts, balances, branding, history and earned prizes. Writes stop immediately. An administrator may configure up to seven days of read-only report grace. After grace, privileged reports are unavailable while customer wallet/history and authorized transaction history remain readable. On downgrade, branches and campaigns are retained; purchase issuance is limited to the oldest eligible campaigns and licensed active branches (main branch first). End or pause surplus campaigns before a downgrade if a different priority is needed.

Standard onboarding/basic customization is included. The three optional customization/training/configuration services cost PHP1500 once per request. Requests do not collect money. Paid plan assignments record an administrator's offline decision; no payment verification, invoice generation or recurring billing is implemented.

## Canonical facts

`purchase_transactions` is the verified-visit ledger. A successful, password-confirmed award inserts one transaction and updates its existing business loyalty balance in the same SQL transaction. One receipt can be credited once per branch after uppercase/whitespace normalization. Multiple campaign stamps on that transaction still represent **one visit**. A café QR scan opens a page and writes no visit or stamp. Extra wheel stamps also write no purchase visit.

Existing shops remain businesses. Branches share that business's balance; transaction branch attribution is preserved. Existing purchases are assigned to their business's main branch. Historical campaign attribution is left null rather than guessed. `rewards` is extended as the loyalty campaign configuration instead of creating a duplicate reward/campaign system.

Each loyalty account receives a random analytics key. Transactions preserve that key when an account is deleted, allowing deduplication without retaining the Auth/profile relationship. Older purchases from accounts deleted before this migration may have no recoverable customer key: they remain visits/stamps, but are excluded from customer-specific counts. No missing identities are invented.

## Period and comparison

Report dates are inclusive calendar dates in **Asia/Manila**. SQL uses a closed-open timestamp interval from start midnight through midnight after the end date. Filters cover at most 367 calendar days and cannot end in the future. The default is the current month through today. Full months compare to the entire preceding calendar month. Month-to-date compares to the same elapsed dates of the preceding month, capped at its last day. Other ranges compare to the immediately preceding equal-length range.

Percentage change is `(current - previous) / previous * 100`. Missing or zero previous baselines display no percentage. Missing rates/averages are a dash, not an invented zero. Weekly chart buckets start Monday; monthly buckets start on the first day. Charts and CSVs use the same applied filters; prior-period bars compare positions within each period and their tooltips name the actual dates.

## Metrics

| Metric | Definition |
|---|---|
| Lifetime loyalty customers | Distinct registered loyalty keys, including retained anonymous keys in purchase history after deletion. |
| Active customers | Distinct known customer keys with a verified visit in the selected scope/period. |
| New customers | Active keys whose first recorded verified purchase at this business falls in the period. |
| Returning customers | Active keys whose first business purchase predates the period. New/returning are disjoint customer groups. A new customer who repeats is still new for this comparison. |
| First/returning visits | First recorded business purchase versus later purchases. These are visit counts, distinct from the new/returning customer groups. |
| Repeat customers/rate | Active keys with at least two distinct selected-period purchases, divided by all active keys, multiplied by 100. Empty denominator produces null. |
| Purchase stamps | Sum of authorized purchase stamp quantities; excludes promotional extra stamps. |
| Digital stamps issued | Purchase stamps plus automatically applied promotional extra stamps. Bonus stamps add no verified visits. |
| Average visits | Selected-period visits by known customers divided by active customers. |
| Average days between visits | Average gaps between consecutive selected-period purchases for known keys; single-visit customers contribute no gap. |
| Frequent customers | Customers meeting the configurable selected-period visit threshold (default four). |
| Frequency distribution | Active customers with 1, 2–3, 4–7, or 8+ verified visits in the period. |
| Inactive customers | Previously purchasing keys with no purchase for at least N days as of midnight after the report end. Based on lifetime history through the report end, not only the report start. Default N=30; UI offers 7/14/30/60. Threshold categories are cumulative and must not be added together. |
| Campaign participants/stamps | Known keys and stamp quantities on purchases explicitly attributed to that campaign during the period. |
| Campaign goals reached | Customers first crossing the current configured target during the period using cumulative attributed campaign purchases. Changing a target changes this analytical threshold; the existing loyalty balance itself is unchanged. |
| Campaign completion rate | Goal completers during the period divided by period participants. |
| Redemption data | Existing redemption rows remain readable. The app does not yet issue verified loyalty reward redemptions or claim a reliable redemption conversion rate. Promotional claims are implemented separately. |
| Feedback | Private, 1–5 ratings linked to a verified visit, one response per visit. Average/distribution/count honor date/rating/branch filters. |
| Mini-game participation | Recorded server-authorized spins. Issued rewards exclude no-prize results. Claimed totals include automatically applied stamps and claimed perks. |
| Branch comparison | Same visit metrics scoped to each branch. Consolidated business customer counts deduplicate across branches and must not be obtained by summing branch counts. First-purchase classification remains business-wide. |

Inactivity screens show at most 100 pseudonymous references. Purchase history shows the most recent 100 customer visits and 20 checkout visits; merchant feedback is paginated at 50. Exports include up to 10,000 rows and refuse a larger export rather than truncate silently. CSV quoting covers commas, quotes and line breaks, protects formula prefixes (including leading whitespace), includes report/generation dates and timezone, and excludes customer email and private feedback text. Empty exports contain explicit metadata with a zero record count.

Feedback never publishes publicly. No promotional messages are sent. Promotional games have no paid spins, wagering, cash prizes, or payment collection. Outcomes come from cryptographically random server draws weighted among available prizes; campaign row locks serialize inventory and eligibility checks. Published terms are immutable, request IDs make successful retries idempotent, and claims lock the earned reward row. Existing rewards remain claimable after a campaign or membership ends until their recorded expiration.

These metrics describe recorded loyalty engagement. They do not establish campaign causation or sales uplift.
