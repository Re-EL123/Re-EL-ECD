# Continuous fraud and anomaly monitoring

Re-EL ECD records a safe request trail and runs recurring review checks. The checks create reviewable alerts. They do not automatically suspend a centre, block a payment, reverse a transaction or accuse a person. A platform administrator must verify evidence through an independently contacted trusted route before changing access or payment instructions.

## Signals checked

- **Sudden spikes in activity:** per user, per centre and per centre plus IP address. The current window is compared with a per-window baseline. A signal requires at least `minEvents`, and at least `factor` times baseline activity. Evidence includes counts, baseline, window, and the highest-count route templates. Route templates contain no query strings, record contents or record identifiers.
- **New devices:** a random per-browser device token, plus user agent fallback when no token is available. Known devices store a one-way hash, a coarse label, first/last seen times, IP address and user agent. A new device for a previously known user raises an alert. Clearing browser data can create a new random token. Device telemetry is not browser fingerprinting. Multi-factor authentication, login rate limits and session expiry remain in place.
- **Unusual payment destination changes:** saved `billing.payment_account_saved` events are inspected for changes to collection mode, PayFast merchant configuration, payout account holder, bank, branch, type or number, and for credential changes. Only changed field names, configuration status, mode and payout last four digits are placed in alert evidence. Full bank account numbers, merchant keys, passphrases and other secrets are not. The alert wording recommends independently verifying the request.
- **Bot-like signups:** recently provisioned self-signups are clustered by shared IP, shared IP plus user agent, shared non-common email domain, and bot-like test, fake, spam, sample, random or placeholder names. Hidden-field honeypot attempts are recorded and rejected. These are review signals, not proof of fraud. Legitimate shared connections, shared domains and similar names can produce false positives. A separate hidden-field check is not the only control.
- **Failed sign-in spikes:** repeated failed sign-ins are grouped by IP address and centre over the scan window.
- **Sensitive action spike:** reserved in the alert schema for higher-severity follow-up rules. Payment destination changes and failed logins are checked separately.

Signup rate limits, password checks, email verification and other onboarding checks remain in force. Continuous checks cover activity after onboarding as well as at signup.

## Request trail

`activity_events` records, for each request, time, actor, centre, session, request id, method, router route template, response status, IP address, user agent, and whether an impersonated session is in use. It does **not** record request bodies, query strings, form values, passwords, reset or verification tokens, API keys, child information, medical information, payment details or message content. `audit_events` remains the domain audit trail. Request metadata added by the shared audit helper includes method, route template, user agent and session id; it does not add request bodies.

Only platform administrators with audit permission can read platform fraud alerts. Centre data is not selected into another centre's query. `organisation_id` filters are applied server-side. Alerts contain only information needed for review. Platform super admins receive in-app notifications for newly raised alerts. All alert raises and review changes are recorded in `audit_events`.

## Review workflow

Open `#/platform/fraud-alerts`, or call `GET /api/v1/platform/fraud-alerts`. Alerts include category, severity, centre, actor, time, IP, user agent, title, description, evidence and status. Review statuses are `open`, `acknowledged`, `investigating`, `resolved`, and `false_positive`. `PATCH /api/v1/platform/fraud-alerts/:id` changes status, resolution notes and assigned reviewer. It requires `platform.organisations.manage`. Review changes record who acted, when, previous status, new status and whether resolution notes were supplied. Reopening clears resolved timestamps and resolver, but not prior audit history.

Alerts are deduplicated. Repeated scans update evidence and `last_seen_at` without creating duplicates. A changed condition creates a new deduplication key where appropriate. A previously resolved alert can still receive new evidence without being reopened automatically.

## Scan schedule and tuning

Vercel Cron calls `GET /api/v1/cron/fraud-scan`. The schedule in `vercel.json` is daily at `04:00 UTC`, which fits Vercel Hobby restrictions; Hobby cannot run cron more than once per day. `FRAUD_SCAN_WINDOW_MINUTES`, `FRAUD_NEW_DEVICE_WINDOW_MINUTES`, and `FRAUD_BOT_SIGNUP_WINDOW_MINUTES` can be set to `1440` for a daily window. Other schedulers may call `GET` or `POST /api/v1/cron/fraud-scan`, including hourly scheduling on Vercel Pro or an external scheduler, provided `CRON_SECRET` is configured and matching scan windows are chosen. Both require `Authorization: Bearer $CRON_SECRET`, or `X-Cron-Secret`. Without `CRON_SECRET`, the endpoint rejects requests. Platform admins can run `POST /api/v1/platform/fraud-scan` or `POST /api/v1/automation/fraud-scan`. Manual platform runs require `platform.organisations.manage`. No tenant can start a scan or read platform alerts.

Defaults:

- `FRAUD_SCAN_WINDOW_MINUTES`: `60`
- `FRAUD_BASELINE_DAYS`: `14`
- `FRAUD_SPIKE_MIN_EVENTS`: `50`
- `FRAUD_SPIKE_FACTOR`: `3`
- `FRAUD_BOT_SIGNUP_WINDOW_MINUTES`: `60`
- `FRAUD_BOT_SIGNUP_MIN_COUNT`: `3`
- `FRAUD_FAILED_LOGIN_MIN_COUNT`: `10`
- `FRAUD_PAYMENT_WINDOW_MINUTES`: `1440`
- `FRAUD_NEW_DEVICE_WINDOW_MINUTES`: scan window, normally `60`

Platform manual scans can supply explicit tuning fields. Tune thresholds from observed false positives. More frequent scheduling than hourly requires confirming scheduler support. Spike checks depend on requests having been logged; retention, proxy IP accuracy, shared networks, user agents and optional device tokens affect accuracy.

## Limits

These checks reduce fraud exposure; they cannot prove a person is a scammer or guarantee no fraud. An attacker can use a fresh browser, a new account, shared infrastructure, a stolen device or legitimate-looking activity. OS-level screenshots and other capture outside the browser are outside this layer. Content protection on payment and app screens is a deterrent, not a guarantee. Payment changes need out-of-band verification. Suspicious events need human investigation. Database administrators with direct write access, compromised application infrastructure and infrastructure access logs require separate controls; these checks do not replace them. No claim is made that every attempted tamper can be detected.
