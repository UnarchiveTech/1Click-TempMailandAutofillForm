# Privacy & data

This mirrors the Firefox AMO disclosure in `wxt.config.ts:146-169` and the README's **Data Collection & Privacy Disclosure**. The extension is local-first - only the rows below leave the device.

## What is transmitted

| Firefox type                | Required | What                                                                          | When                                                                                        |
| --------------------------- | -------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `authenticationInfo`        | Required | Provider API keys/tokens (Guerrilla Mail, Burner.kiwi, TempMail.is, Maildrop, Catchmail, DuckMail, Best Temp Mail, your own Mailsac key, your custom instances) | On inbox refresh & address ops against the chosen provider                                  |
| `personallyIdentifyingInfo` | Required | Email addresses - temp aliases + your forwarding address                      | Sent to that provider when creating/querying inboxes                                        |
| `locationInfo`              | Required | Public client IP                                                              | Fetched once from `api.ipify.org` for the `{clientIp}` DSL variable                         |
| `personalCommunications`    | Optional | Email subject + body (PII redacted)                                           | Only in **opt-in AI OTP** mode to _your_ OpenAI-compatible endpoint; off by default, cached |

WebDAV backup (when you configure it) reuses the required auth/PII rows - nothing extra.

Optional VirusTotal reputation checks are off by default. An explicit Check hash
action sends your own API key and the attachment's SHA-256 fingerprint to
VirusTotal to retrieve an existing report. Bytes may be downloaded locally to
calculate that fingerprint, but are never uploaded to VirusTotal. Unknown hashes
are not submitted for scanning. A report does not guarantee safety.

## What stays local

- **No analytics/telemetry.** Visit counters (`src/features/analytics`) live in `browser.storage.local`.
- **No email exfiltration.** Bodies, OTPs, credentials, identities stay in local storage; see `EmailBody.svelte` shadow-DOM quarantine + DOMPurify.
- **Scoped cookies.** The `cookies` permission only manages provider session cookies (e.g. `PHPSESSID`) scoped to that provider's origin.
- **Network metadata:** reachability probes send no email contents. Guarded requests disclose the hostname to Google DNS, falling back to Cloudflare DNS on transport failure. Favicon requests disclose the requested domain to the destination and fallback icon service.

## Why `<all_urls>`

Universal autofill must score _any_ signup form. That, plus per-site blocklist reads of `tab.url`, context-menu injection on any tab, and user-added provider hosts (unbounded `https:*`), makes `host_permissions: ["<all_urls>"]` the minimum viable scope. Narrowing it would force a fixed site list, drop custom providers, or require `permissions.request` per site - all larger tradeoffs. Narrowing still uses CSP (`wxt.config.ts:79-81`), no `webRequest` interception, and no keystroke/content logging.

## Your controls

- Toggle AI parsing off (default) and keep everything regex-local.
- Purge clipboard for OTPs/passwords (30-60s auto-clear).
- Set retention to `0` to keep forever, or prune via Storage settings.
- Encrypt exports (PBKDF2 600k + AES-GCM) and rotate device keys per install.
- Set a master password to lock stored secrets. Standard mode keeps the key in the browser profile with the data, so it is convenience encryption, not a lock: anyone who can read your browser profile can decrypt it.
- Websites cannot read the extension's storage. The extension's own script running inside a page is also blocked from it in Chrome, but Firefox and Safari offer no such block: a flaw in that script could expose stored mail and addresses there, and in Safari the Standard-mode key too. A master password protects saved secrets, not stored mail.
- A website you allow to use email tools can read all mail in the inbox you approve, including codes sent by other services. Links to other sites are hidden from it.
