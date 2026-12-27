# MIME, coupons and explicit inbox access

Status: **IMPLEMENTED**, source reviewed 2026-10-23. This document supersedes the
affected earlier vault, content-bridge, WebMCP and message-code descriptions.
Validation results and visual evidence are recorded below.

## REQ-MAILSAFE-001 — Decode MIME before rendering

`src/utils/email/mime-html.ts` extracts the first non-attachment HTML part from
single-part or nested multipart messages. Header names are case-insensitive and
anchored to header lines; DKIM's list of signed header names is not a header.
Folded headers and quoted/unquoted multipart boundaries work. Only whole boundary
lines split parts. Traversal stops after 12 nesting levels or 256 visited parts.

Quoted-printable removes soft line breaks and decodes hexadecimal octets; base64
decodes bytes rather than treating UTF-8 bytes as characters. TextDecoder applies
the declared charset, with UTF-8 fallback for an unsupported charset. Malformed
base64, an HTML attachment or an explicitly plain-text part returns null. A
headerless HTML input remains supported. This is an HTML-part extractor, not a
complete MIME attachment or RFC 2047 subject parser.

Both the DSL fetcher and message reader use this helper. A stored `raw_source`
HTML part takes precedence over a provider's damaged body_html; absent/invalid
HTML falls back to the provider body. Extracted HTML is **untrusted** and always
passes through the existing DOMPurify/CSS resource sanitizer before rendering.
Images remain blocked by default. MIME decoding does not enable scripts or remote
resource loads, and does not recursively decode HTML entity-escaped markup.

The supplied Berlin marketing email exposed two defects: single-part bodies
skipped transfer decoding, and an unanchored header regex matched the DKIM
header's signed-header list. Correct decoding restores HTML attributes, soft
line wraps, apostrophes and euro prices.

## REQ-MAILSAFE-002 — Multiple coupons and non-code prose

`extractCouponCodes` returns distinct explicit coupon codes in source order,
deduplicated case-insensitively while preserving the first spelling. Each labelled
code is retained; numeric code-shaped comma/semicolon/and/or siblings are also
accepted. Repeated mentions share one badge. Labelled lower-case alphabetic codes
need an explicit colon/equal separator. Prose connectors and instructions such as
“and”, “can”, “applicable” and unseparated “non-stackable” are rejected. A subject's
coupon label cannot consume the first word of the body across the join newline.
This is a conservative heuristic, not proof that a merchant accepts a code.

Email.couponCodes holds the array; couponCode mirrors its first entry for older
stored-record readers. New ingestion, display mapping and detection rescans all
write/project the array; a rescan also persists array-only changes. Badge rendering
prefers the array and falls back to an older record's scalar. Each code has its
own Copy control and accessible name, with keyboard activation and existing
clipboard purge/toast behavior. Coupon codes are excluded from automatic OTP fill.

The supplied voucher message now produces only WELCOME10. The supplied Berlin
message is a deal with no coupon; “70% off” and “no code required” do not invent one.

## REQ-MAILSAFE-003 — Centre layouts, preserve text alignment

EmailBody's outer table scrollers apply automatic inline margins to their direct
table. Fixed-width email layouts centre when they fit. An overflowing table's
automatic margins resolve to zero so its beginning remains reachable with the
existing keyboard-accessible horizontal scroll region. Nested tables retain the
sender's layout; cell text alignment is not replaced with text-align:center.

## REQ-MAILSAFE-004 — Password creation policy

`MIN_PROTECTION_PASSWORD_LENGTH` in `src/utils/security/password-policy.ts` is 12.
Vault setup and password replacement enforce it in the storage core as well as
the dialog. Backup creation and account-archive sealing use the same constant.
All eight vault-dialog locales describe the new minimum. Invalid setup returns
false before reading/creating a key or changing storage; short replacements return
password-too-short. Existing vault unlock, key rotation with the same password,
rollback and existing-file decryption remain possible with shorter passwords.
Length alone does not guarantee strength; the pasted claim's GPU attack-time
estimate has not been established and is not adopted as a measured result.

## REQ-MAILSAFE-005 — WebMCP consent binds an inbox

The explicit Allow all action captures activeAddressId in local
webmcpInboxScopes[exactHost]. Allow once captures it in session
webmcpOnceInbox_<tabId>, alongside the existing exact-document URL grant. **Never**
removes the permanent binding and revokes that tab's temporary binding. Navigation
and tab close clear both temporary keys. Grant writes share webmcp_access_lock.

Every page-facing read tool and burn_inbox requires a current grant **and** a
binding equal to the selected inbox ID. Missing bindings, including old grants,
fail closed with an agent-facing instruction to choose the intended inbox and
allow access again. They never silently bind on first read. Changing the active
inbox does not transfer access. All read handlers receive the same authorized
metadata snapshot, so switching selection during an await cannot redirect that
request to a newly selected inbox. Internal calls without page context retain
their existing trusted behavior; the runtime page dispatcher still requires a tab.

Gesture-confirmed create_temp_email may explicitly bind its newly created inbox
before activating it. The existing purpose/tab-bound gesture gate and cooldown
remain required; page-world arguments cannot provide gesture tokens through the
bridge. Tools do not become available merely because a browser grants host access.

The isolated bridge checks getWebmcpAccessStatus before injecting the page-world
registration script. A later explicit grant sends webmcpAccessChanged to activate
an existing bridge. Previously ungranted pages no longer get an unsolicited tool
catalog. Revocation denies calls in the background; tools registered earlier in
that document are not removed from its modelContext. Registration/fingerprinting
on a previously granted document is therefore not claimed to disappear instantly.
The isolated message listener can still answer a deliberate protocol probe with a
denial on an ungranted page. This change removes unsolicited registration; it does
not claim complete resistance to extension fingerprinting.

## REQ-MAILSAFE-006 — Content storage and SVG inputs

Background getStorageViaBg filters login metadata to the actual document's domain
after shared-read coalescing. Cross-origin frames use their own URL for this read.
Secrets stay redacted. Unused identities provide picker summaries (id, name,
isDefault); only selected, site-routed or explicitly requested identity records
provide profile details. The picker hydrates its chosen identity immediately
before filling. These isolated-world APIs are not directly exposed to page JS;
an explicit identityId is an on-demand read, not a new cryptographic gesture gate.
Routing ignores caller-supplied identity inventories for content callers and
redacts custom passwords from its response too.

getIconSvg accepts finite numeric sizes in (0,512], otherwise 16. Color values
allow short named/hex/rgb/hsl/custom-property forms, rejecting markup, quotes,
CSS statement separators and URL paint servers; invalid values use currentColor.
Validation is at the shared string builder, including its logo path, so background
message casts cannot bypass it. This closes a latent attribute-injection sink;
the original literal callers did not establish a current remote exploit.

Site-privacy trigger and checkbox handlers require trusted browser events.
Synthetic changes refresh the stored state instead of mutating consent. Existing
closed-shadow isolation remains in place.

## Permission and cache findings

The README formerly claimed required all-URL network hosts, while the actual
manifest has specific hosts plus optional all-URL network access. Static scripts
still match all URLs and independently contribute broad-access warnings. README,
Architecture and the manifest comment now distinguish these mechanisms. Firefox
127+ installation grants differ from earlier MV3 versions; host access is
revocable. No switch to per-origin dynamic injection or claim of a restricted
installation warning has been made.

Primary references: [Chrome declaration rules](https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions),
[Mozilla host permissions](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/host_permissions).

AI detection cache is deliberately local mail-derived data. It is outside
BACKUP_CATEGORY_KEYS, has an existing Settings clear-cache action, and is removed
by full local-storage clear. Those requested paths already exist; there is no new
backup-cache exclusion fix to invent. Password lockout applies to password guesses;
biometric authorization remains a separate existing unlock path, not a failed
password guess. No biometric hardware verification was performed in this review.

## Acceptance evidence

- Unit regressions: MIME single/multipart UTF-8/legacy charset/DKIM/plain/attachment
  cases; coupon prose, multiple codes and badge controls; SVG invalid inputs;
  host/frame read scoping; inbox switching and legacy consent denial; vault short
  setup rejection and existing short-password rotation/rollback.
- `tests/e2e/mail-coupon-rendering.e2e.ts`: same rendering/badge/centering scenarios
  across Chromium, Firefox and WebKit previews, plus native Chromium. Optional
  MAIL_REVIEW_EML_FILES provides the user's local EMLs without committing them.
- Preview runs verify built production UI/background over test transport; WebKit
  preview is not an installed Safari extension test. No marketing destination or
  unsubscribe URL is opened by these cases.

### Verified runs, 2026-10-23

| Check                     | Result                       | Scope                                                                                                                |
| ------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Typecheck                 | Passed, zero errors/warnings | Svelte check plus 856 TypeScript files                                                                               |
| Format and Biome check    | Passed                       | Check covered 1,374 files                                                                                            |
| Audit                     | 28/28 passed                 | Current repository gates                                                                                             |
| Full unit suite           | 3,655 passed, zero failed    | 339 files, 20,412 assertions; isolated run completed in 94.89 seconds                                                |
| All-browser build         | Passed                       | Chrome, Firefox and Safari bundles; each reports 4.08 MB; navigation and freshness checks passed                     |
| Browser matrix            | 60/60 passed                 | 20 each in Chromium, Firefox and WebKit; autofill, mail rendering/coupons, links/access and unavailable-WebMCP cases |
| Native Chromium           | 6/6 passed                   | Loaded extension: two mail, two links/access and two WebMCP cases                                                    |
| Screenshot evidence rerun | 6/6 passed                   | Two mail cases per engine; wide readers resized through the real keyboard control                                    |

The autofill test driver resolves the actual current button before trusted input,
retries only pre-input detached-node lookups, and returns after a successful click.
Its synthetic untrusted submit fixture is cancelable so the fixture can prevent
navigation consistently in Firefox. These are harness repairs, not assertions
removed from the product tests.

A preceding unit run under concurrent browser/audit load timed out one compiler
test at its existing five-second limit. The final unit run executed alone and
passed that test and the whole suite without increasing timeouts or changing its
assertions.

[Screenshot matrix and interpretation](../05-traceability/evidence/mail-security/README.md)
records all 18 mail screenshots. The source EML files remain outside the repository.
