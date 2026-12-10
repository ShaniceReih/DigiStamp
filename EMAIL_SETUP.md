# Authentication and email setup

The repository contains eight DigiStamp-branded templates and a reproducible builder. No official sender or reply address was supplied, and none has been invented. No real emails were sent during implementation.

## Required hosted configuration

1. Choose the organization's actual sending domain and sender address; verify the domain with its SMTP provider, including the provider's SPF/DKIM requirements. Configure SMTP in Supabase Authentication. The built-in test sender is not a production delivery service.
2. Set the actual application Site URL and the exact approved recovery URL `https://YOUR_APP_ORIGIN/?recovery=1` in Supabase's redirect allow-list. Preserve any existing supported shop and invitation destinations. Do not allow arbitrary production wildcard origins.
3. Enable email confirmation and **secure email change / double confirmation**, so both the current and new inbox must approve an email change. Enable the email-address-changed and password-changed security notifications. Enable secure password change and set recovery/OTP expiry to 900 seconds. Configure the provider's password policy consistently with the app's 12–128 character uppercase/lowercase/number rule.
4. Set the Edge function secret `APP_ORIGIN` to the approved origin. A comma-separated development allow-list is supported; recovery redirects always use the first origin. Set `SECURE_EMAIL_CHANGE_ENABLED=true` only after testing double confirmation on dedicated accounts. Without that attestation, email-change requests fail closed.
5. Set `EMAIL_FROM_ADDRESS`, `EMAIL_REPLY_TO`, and optionally `EMAIL_SENDER_NAME` locally if those approved values are available, then run `npm run emails:build`. The builder refuses malformed addresses and never reads privileged values into the HTML.
6. Copy the HTML and subjects listed in `emails/templates.json` into the corresponding hosted Supabase email templates. In addition to the six authentication templates, upload the two notification templates and explicitly enable their notifications. `supabase/config.toml` configures local authentication templates; editing it alone does not update hosted email settings.
7. Configure the actual SMTP From/sender fields in Supabase. Configure the Reply-To **header** with the SMTP provider or a verified Supabase Send Email hook if the provider requires one. The optional template contact link and manifest do not configure mail headers. Supabase's standard SMTP fields do not provide a universal app-level Reply-To setting.
8. Test real delivery, both email-change confirmations, old-inbox notifications, duplicate addresses, recovery expiry, link reuse, and session revocation using dedicated test accounts before production activation.

SMTP credentials belong only in the provider/hosted secret store, never in Vite variables, source control, or templates. `.env.example` lists the variable names without values. The application uses the already-provisioned `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` inside its Edge function.

## Recovery and session behavior

Forgot password uses the existing account-management Edge endpoint. The response is identical for unknown addresses, provider rejection and throttled addresses. Server-side buckets permit 3 recovery requests per address/hour and 20 per source-IP/hour, in addition to Auth provider limits. Keys are salted hashes; addresses/IPs are not stored in the limiter. Old limiter buckets are removed after two days. Gateways must overwrite forwarded-IP headers; per-address/provider limits remain essential even if an IP header is spoofed.

The provider's single-use confirmation URL opens the existing app. The app handles `PASSWORD_RECOVERY`, invalid/expired-link error parameters, reloads of an established recovery session, strength checks, confirmation and visibility controls. If Auth consumes the link before React subscribes, INITIAL_SESSION can restore the form using the same recent email-authentication proof and recovery intent. This routing metadata is not an authorization decision. The Edge endpoint accepts a password reset only from an active Auth session with a verified email-OTP/recovery authentication method from the last 15 minutes. A regular password session cannot use this endpoint to bypass current-password verification.

Successful reset revokes all refresh sessions. Supabase access JWTs may remain valid until their expiry; sensitive Edge actions additionally verify that the backing Auth session still exists. Recovery and security tests use mocked Auth responses locally; actual provider behavior must be verified in staging. Keep a suitably short JWT lifetime appropriate to the deployment.

Each stamp, reward claim, email change and account deletion authenticates the current individual through an isolated, nonpersistent Auth client. The proof session is closed after use. Passwords never enter SQL parameters, stored records, audit logs, or browser persistence. Failed or in-flight reauthentication is limited to 5 attempts per user per 10-minute bucket; successful checks release their slot so legitimate checkout is not capped at five purchases and still passes through the provider's limits.

## Primary references

- [Supabase SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)
- [Email templates and notification switches](https://supabase.com/docs/guides/auth/auth-email-templates)
- [Local Auth configuration](https://supabase.com/docs/guides/local-development/cli/config)
- [Sign-out scopes and access-token limitations](https://supabase.com/docs/reference/javascript/auth-signout)

Sender identity, provider credentials, DNS verification, hosted settings and live delivery tests remain deployment requirements. They have not been configured by this local implementation.
