# Security specification

This document describes verified mechanisms, not a claim that the extension is vulnerability-free. **IMPLEMENTED** means the active code contains the mechanism; external/browser enforcement and device-specific success are separate questions. See [documented gaps](../05-traceability/Documentation-Gaps.md).

## Trust boundaries

```mermaid
flowchart LR
    Page[Untrusted web page / page scripts] -->|same-window origin-checked messages| Bridge[Isolated WebMCP bridge]
    Content[Isolated autofill runtime] -->|typed runtime messages| Background[Privileged background]
    Bridge -->|restricted tool dispatcher| Background
    UI[Extension popup / sidepanel / app] -->|same-extension messages| Background
    Background -->|validated HTTPS requests| Provider[Mail provider / custom instance]
    Background -->|user-configured opt-in request| AI[AI endpoint]
    UI -->|encrypted export / configured HTTPS| DAV[WebDAV]
    Mail[Untrusted received HTML/CSS] --> Sanitizer[DOMPurify plus CSS parser]
    Sanitizer --> Shadow[Mail body shadow root]
```

An isolated content world is not the same as the page world. The WebMCP main-world script has no extension privileges. A shadow root scopes presentation but does not itself sanitize HTML. Browser extension storage is not assumed to encrypt secret values automatically.

Evidence: `wxt.config.ts`; `src/entrypoints/webmcp-bridge.content.ts`; `src/entrypoints/webmcp-page.unlisted.ts`; `src/entrypoints/background/runtime/message-handler.ts`; `src/utils/email/sanitize-html.ts`.

## REQ-SEC-001 — Runtime authorization

The background rejects a sender whose extension ID is not its own. Message must be an object. Resolve registered `type` first, then legacy registered `action`. Unknown messages receive invalid-request-format. This legacy fallback is active behavior even though contribution policy prefers only `type`.

An extension-page URL begins with `chrome-extension://`, `moz-extension://`, `safari-web-extension://`, or `extension://`. Such senders can call the registered handler set. Other same-extension senders are restricted to an explicit content allowlist; an unlisted handler returns permission-denied. Successful dispatch keeps the async response channel open. Important handler-specific domain/gesture/data checks remain necessary in addition to this outer allowlist.

Content-facing families allowed by the current list are runtime injection, gesture-bound creation/UI return, scoped session credentials, address/provider metadata, visit/read/open analytics, translation, domain-bound saved login/replay/password copy, identity routing/generation, smart settings/site memory/wizard sessions, signup-attempt progress, site email rejection learning, field-map classification/correction, form presence/performance diagnostics, constrained clipboard/crypto/storage, privacy controls, OTP removal/check requests, and WebMCP. The machine [message contracts](Runtime-Messages.json) give exact request fields. An allowed family name alone does not imply all its data is returned unredacted.

The content runtime's receiving guard separately requires the same extension ID and a **type-keyed** allowlisted message. Accepted types: `startSignup`, `fillOTP`, `ping`, `checkFormDetected`, `rescanForms`, `refillSavedLogin`, `autofillBlocklistChanged`, `sitePrivacySettingsChanged`, `collectPerfMarks`. Its convenience key reader recognizes legacy action, but its trust predicate does not accept action-only messages.

Evidence: message-handler `registerMessageHandler`, `CONTENT_SCRIPT_ALLOWED_HANDLERS`, `resolveHandlerKey`, `isExtensionSender`; `src/utils/content/content-message-guard.ts`.

Receiving-guard precision: the pure key reader returns any string type first, even empty/unknown; action is only a fallback when type is not a string. Trust requires nonempty matching sender/own IDs, a nonnull object and type membership in the nine-item set above. It does not require a plain object, own-property-only field, or message-specific payload shape; an array/object with an assigned allowlisted type can satisfy this leaf predicate. Handler validation remains necessary. Neither helper reads sender URL or requests browser permissions; the guard's scope should not be confused with claims about every browser's external messaging reachability. content-runtime invokes this predicate before dispatch.

| ID         | Preconditions / action                                                                                                     | Expected current behavior                                                                                                   |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| AC-SEC-020 | Matching/missing/foreign IDs, type+action conflicts, unknown type, malformed payload and allowed type with missing fields. | Fail closed on sender/type; type wins; action-only rejected by trust; allowed type alone does not validate handler payload. |

## REQ-SEC-002 — Content storage boundary

Content bridge read keys: `activeAddressId`, `autofillFeatureEnabled`, `dismissedDisposableDomains`, `identities`, `addresses`, `latestOtp`, `loginInfo`, `nameSettings`, `onboardingComplete`, `otpOptInList`, `passwordSettings`, `preferredDisposableDomains`, `selectedIdentityId`, `selectedProvider`, `themeColors`, plus keys beginning `selectedInstance_` and `defaultDomain_`.

Write keys are a strict subset: `activeAddressId`, `dismissedDisposableDomains`, `loginInfo`, `preferredDisposableDomains`, `selectedIdentityId`. Return-to-form handoff is a dedicated handler using ephemeral session state; do not allow arbitrary local writes. Additional per-key checks in the handler must be retained when translating the contract.

Before returning metadata to content: remove address token/sidToken; remove identity customPassword and replace its presence with `hasCustomPassword`; remove global custom password and expose only its presence; remove saved-login password and TOTP seed. Latest OTP access also requires the caller's domain opt-in. Same-extension membership alone is not permission to expose vault material.

Evidence: message-handler `CONTENT_SCRIPT_READABLE_STORAGE_KEYS`, `CONTENT_SCRIPT_WRITABLE_STORAGE_KEYS`, `redactContentStorageData`, `isOtpOptedInForContentSender`.

## REQ-SEC-003 — Gesture authorization

Privileged page-initiated creation/deletion requires a signed five-second single-use token bound to purpose and nonnegative safe-integer tab ID. Token wire format is six pipe-separated fields: version prefix `gt2`, purpose, tab ID, timestamp, nonce, hex HMAC-SHA256 signature. The signing secret is a random 256-bit value persisted as `gestureTokenSecret`; it is not derived from the public extension ID. Do not include an actual secret in reconstruction fixtures or documents.

Reject negative age, age over 5,000 ms, mismatched purpose/tab/version, malformed signature, and consumed nonce. Signature verification uses Web Crypto. Under `gesture_tokens_lock`, prune expired nonce entries and atomically record consumption before returning true. Maximum live consumed entries is 100; fail closed at capacity rather than evict a still-valid nonce. Migrate old nonce strings conservatively with one remaining validity window.

Pending tokens are stored in session storage keyed by purpose+tab. Retrieval deletes the entry under the same lock; expiry or wrong tab also removes it. Main-world tool arguments must **never** carry gesture tokens. The isolated WebMCP bridge rejects any `gestureToken` property, and the background consumes a pending isolated token instead.

Evidence: `src/utils/ui/gesture-token.ts`; WebMCP bridge argument validation; background `createTempEmail`, `burnAddress`.

### Gesture helper lifecycle precision

Complete helper review adds these boundaries. Secret read accepts only lowercase64hex; absent/corrupt generates32cryptographic random bytes and retry-persists. Signing key is imported anew for mint/validate, not cached. Secret first creation has no dedicated lock in this helper; concurrent initial mints can read absent and persist different keys, invalidating one token. Generator validates tab ID, but purpose is interpolated directly without separate delimiter/empty validation. Nonce is randomUUID when available, else16random bytes as lowercase hex. No real secret is included here.

Validation creates/reads signing key before splitting token. Six fields/version/exact purpose/exact decimal tab string required. Timestamp uses parseInt then safe-integer check; age is checked once, permitting exactly5,000ms and rejecting future. Verify signature over original field strings. Only then acquire nonce lock. No second token-age check after asynchronous verification/lock wait; a call that passed initial age can settle after deadline. All validate exceptions return false.

Nonce read accepts array of strings or objects with string nonce/safe-integer expiresAt, filters expiresAt≥current now. Old string migration sets now+5,000 and writes migrated list **even if later rejected** duplicate/capacity, preventing renewal of legacy expiry on each attempt. Without legacy entries, pruning need not be persisted on a rejected call. Max100live entries includes migrated entries; do not evict valid entries. Successful consumption appends token timestamp+5,000 and awaits session.set before returning true. Mutex and context limits are those of the shared locking layer, not an additional OS-global transaction.

Pending map uses literal purpose:tab key, stores supplied {token,expiresAt,tabId} under same nonce lock; helper does not cryptographically validate a token on store/retrieval. Retrieval invalid tab argument→null; absent→null; expired(<now, equality allowed) or wrong stored tab→delete/write/null; otherwise delete/write then return token. This is handoff single retrieval, separate from signature/single-use validation. Unlike validator, pending-store/consume storage failures can reject and caller owns handling. There is no whole-map expired-entry sweep, capacity or runtime shape sanitizer here; unused pending entries remain until consumed/replaced or browser session ends.

Source evidence: full src/utils/ui/gesture-token.ts. Existing full gesture-token.test.ts checks random persisted secret, forged/public-key rejection, rotation, malformed/expired/tampered/purpose/tab cases, awaited slow session write, concurrent duplicate consumption and separate pending tabs. It does not assert first-secret race, lock-wait deadline recheck or pending-map cleanup bounds. No fresh security/browser test was run.

## REQ-SEC-004 — Domain scope

Permission scope is directional: a parent-domain opt-in may cover its subdomain; a child grant must not authorize its parent. Exact or dot-suffix comparison must not turn `example.com` into authorization for `example.com.evil`, and a public suffix must not act as a tenant-wide parent grant. `PUBLIC_SUFFIXES` is shared between registrable-domain derivation and validation. Its actual configured list is part of the reconstruction evidence; this is a bounded built-in list, not a claim that the product downloads a live public-suffix database.

Signup attempts derive tab/frame/page URL from browser sender metadata. Field-map correction requires own extension ID, a real tab, exact normalized sender host equal to requested domain, a known field kind, and selector length at most 512. Rejected-email-domain reports derive host from the sender, require an email owned by the extension, and bound email/text lengths to 512/600.

Evidence: `src/utils/validation.ts`: `hostMatchesDomainScope`, `registrableSiteDomain`; `src/utils/security/root-domain.ts`; message-handler `signupCaller`, `setFieldMapCorrection`, `recordSiteEmailDomainRejection`.

Full leaf precision: [LEAFASSERT-001/002](../04-engineering/Validation-Preferences-and-Leaf-Assertions.md#leafassert-001--general-validation-is-a-collection-of-distinct-contracts) defines every general validator, ordered host relation and presentation root/brand rule; [exact suffix set](configuration/public-suffix-boundaries.json) is provided for reconstruction. General URL validation permits FTP/mailto and is not the request-time network guard; numeric, color and email validators are not complete semantic/standards validators. Content liveness is stricter than the typed UI lifecycle predicate.

## REQ-SEC-005 — Request-time URL validation

Custom instance names must be nonblank, at most the configured 50 characters, and contain none of `< > " ' &`. Instance URL maximum is configured 200 characters. Normal external fetch URLs require HTTPS, no URL user/password, and a public hostname. Reject loopback, localhost and its subdomains, single-label/internal/reserved names, known wildcard rebinding domains, private/special IPv4 ranges, numeric alternative IPv4 spellings, and private/special IPv6 (including embedded private IPv4 forms).

IPv4 denied ranges: `0/8`, `10/8`, `100.64/10`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, `192.0.0/24`, `192.88.99/24`, `198.18/15`, `192.0.2/24`, `198.51.100/24`, `203.0.113/24`, `224/4`, `240/4`. The public-host predicate rejects every recognized numeric IPv4 spelling, including canonical public addresses; DNS Answer classification separately accepts valid public IPv4. IPv6 classification includes unspecified/loopback, multicast, ULA, link/site-local, documentation ranges, and translated/tunneled embedded addresses. Preserve parser and containment behavior; a naive decimal-only regex is insufficient.

For untrusted DNS hostnames, query both A and AAAA through `https://dns.google/resolve`, sharing a five-second abort. Every returned A/AAAA must be public; at least one address is required. HTTP failure, parse/request failure, private answer, or no usable address fails closed. Cache only positive validation for ten seconds per hostname, maximum 100 entries (clear cache at capacity). Static checks still run on cache hits. This is periodic validation, not a promise that the browser's connection is cryptographically pinned to that DNS answer.

Provider requests may skip DNS only when the provider ID/API base matches its bundled configuration and the destination is an exact bundled endpoint hostname. Edited/custom endpoints do not inherit that shortcut. All redirect destinations receive full validation. The manifest grants `dns.google` host access explicitly.

Evidence: `src/utils/provider/instance-validation.ts`: `isSafeFetchUrl`, `isSafeFetchUrlWithDns`, `validateFetchUrl`; EmailService `safeFetch`.

[NETHELP-009](Network-Probes-and-Redirects.md#nethelp-009--static-host-dns-and-custom-instance-validation) specifies complete host/IPv6/parser policy, the low-level optional-HTTP userinfo distinction, uncached custom-instance admission, raw-hostname cache keys and DoH answer interpretation. The request-time facade rejects userinfo even in optional HTTP mode. Neither positive-cache validation nor DoH establishes that the browser connected to a cryptographically pinned IP.

### Redirect contract

Follow exposed 301/302/303/307/308 manually, default maximum five hops, configurable floor/clamp zero–ten (NaN is not normalized). Reject opaque redirects and missing Location. Reject exposed HTTPS downgrade, unauthorized port changes, structurally streamed-body replay, and remaining cross-origin body replay. Same-host default-port HTTP→HTTPS upgrade is specially recognized: retain query/auth headers/credentials but remove explicit cookie headers, and still refuse a remaining body. Other origin changes remove authentication/session/secret-like headers and sensitive query parameters, clear URL userinfo, and omit credentials. 303 converts non-GET/HEAD to GET; 301/302 convert POST to GET; remove content-length/content-type when rewritten. A supplied host list activates exact-host restriction; origins alone authorize port exceptions without activating that restriction.

A single optional positive-finite abort budget spans all hops. Provider uses 30 seconds. The helper cancels its timer when headers return, so **body reading is not covered by that timer**. It does not independently settle a hanging validator or abort-ignoring fetch. Provider body buffering separately enforces 25 MiB. Do not document the timeout as covering unlimited streaming body consumption.

An engine-reported already-followed landing is validated before returning its body, after network contact; this is different from preventive validation of an exposed Location. That branch does not repeat request sanitation or the explicit downgrade comparison. Native URL/validator/fetch failures need not be RedirectBlockedError. [NETHELP-004–007](Network-Probes-and-Redirects.md#nethelp-004--redirect-policy-and-authorization-inputs) defines exact check ordering, allowlist activation, header/query distinctions, response/error/retry ownership and these limitations.

Evidence: `src/utils/security/safe-fetch.ts`: `fetchWithValidatedRedirects`, `fetchGuardedRedirects`; EmailService `readProviderResponseText`.

## REQ-SEC-006 — Vault formats and modes

Detailed qualification: [Vault Key and Recovery Lifecycle](Vault-Key-and-Recovery-Lifecycle.md), VAULTHELP-001–010, specifies exact helper behavior, every reviewed assertion and limitations of this overview: mode-read failure defaults standard, mutable IV/salt constants, failed session commit after local migration, unlocked-rotation versus ordinary lockout, unguarded verification/cancel lifecycle, actual5minute idle alarm and seeded-versus-real biometric setup. A single local storage API call does not prove a cross-area/cross-writer transaction or actual browser restart recovery.

### Master-key encryption

Generate an extractable AES-GCM 256-bit master key. Ordinary encrypted values are UTF-8 plaintext encrypted with a random 12-byte IV; store base64 of IV concatenated with ciphertext/authentication tag. Some secret stores add `_enc_:`; legacy login/identity password fields are unprefixed and require recognition. Empty generic secret becomes empty string. A prefixed secret that cannot decrypt is unavailable (empty result), rather than displayed as ciphertext.

Modes:

| Mode       | Persistent local material                     | Unlocked session material        | Locked behavior                                                                                               |
| ---------- | --------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| standard   | Raw master JWK JSON plus key metadata         | Optional mirror                  | Always considered unlocked; encryption protects storage formatting, not against a reader possessing local key |
| password   | Wrapped master key, salt, exact KDF profile   | Raw JWK only while unlocked      | Missing session key raises VaultLockedError; never fall back to stray local raw key or generate a replacement |
| biometrics | Wrapped key, credential ID, salt, KDF profile | Raw JWK after platform assertion | Same protected-key rule; setup mismatch is GAP-006                                                            |

Corrupt existing key material must raise an error, not silently mint a new key and orphan ciphertext. Cache a single in-flight master-key load with a generation counter. Session key changes and `vaultLocked` invalidate caches across extension contexts; in-flight loads must retry after invalidation rather than return a revoked key.

### Password derivation

Only the exact current profile is accepted: Argon2id formatVersion 1, version 19, memory **19,456 KiB**, iterations 2, parallelism 1, hash length 32 bytes. Input is UTF-8 `1click-extension-argon2id-v1`, a NUL separator, then the supplied password. Maximum password input 65,536 characters. Salt for password derivation must be exactly 16 bytes expressed as 32 hex characters. Import the Argon2-only WASM build.

Password verification encoding is `argon2id$format=1$v=19$m=19456,t=2,p=1$<32-hex-salt>$<64-hex-hash>`. Reject alternate profiles and oversized/malformed encodings; compare reconstructed encoding without early character mismatch exit. Wrapped master-key format is `<IV hex>:<AES-GCM ciphertext hex>` using the password-derived key. No PBKDF2 migration fallback is active.

### Setup/unlock/lock

Password setup stages the current raw key in session, then commits protected config and null local raw key together. UI minimum password and rekey helper minimum are six characters; backup password policy is a separate contract.

Unlock is serialized. Persistent failed-attempt state survives restart. Five failures lock for 30 seconds; later five-failure tiers are five minutes, thirty minutes, two hours, twelve hours (cap). After a lockout expires, give a fresh five attempts at the next tier. Success clears lockout, writes session key/activity timestamp, and clears obsolete rekey stashes. Password counter persistence currently has best-effort catches; do not describe this as guaranteed durable storage under failure.

Auto-lock options are 5m, 15m (default), 30m, 1h, session (restart/session storage clear), never (infinite idle allowance). Explicit lock clears module key cache, session key and activity, then broadcasts vaultLocked. It does not decrypt or remove encrypted local records.

### Rekey and rotation

Rekey changes password and master key; manual rotation changes master key while retaining protection credential. Both use `vault_rekey_lock`. Freshly authenticate existing password or biometrics even if already unlocked. Rotation in an unlocked password session unwraps the stored key using supplied current password and compares its JWK key bytes to the session key; a typo cannot silently become the wrapping password.

Create a new random key and reencrypt stores in memory: login passwords, identity custom passwords, address token/sidToken, global custom password, AI API key, WebDAV connection/backup passwords. Preserve prefix format. If any recognized ciphertext cannot decrypt, abort before committing a mixed-key bag. Commit migrated stores plus new wrapped config together, then update session key and clear cache.

Optional rollback stores old wrapped config locally and old/new raw keys only in session. Fresh-lock verification removes the live session key and unlocks using stored wrapping material. Success finalizes by clearing stashes; failure remains locked with retry/cancel available. Cancel reencrypts current stores back to old key before restoring old config. Losing necessary session stashes can prevent rollback; do not equate this simulation to an actual browser restart preserving session rollback material.

Biometrics use a platform WebAuthn authenticator, userVerification required, ES256/RS256 options, PRF extension, sixty-second prompts, and a second assertion to evaluate PRF. Missing PRF results fail. Current salt-size mismatch is explicitly **PARTIALLY IMPLEMENTED**, not a working cross-device claim.

Evidence: `src/utils/security/crypto.ts`; `src/utils/storage/vault-lock.ts`, symbols named above. Ciphertext heuristic limitation is GAP-007.

## REQ-SEC-007 — Received email HTML/CSS

Default flags: images off; inline styles/tables/SVG on; audio/video/iframe/object/form off. Read only boolean known keys from storage over safe defaults; storage-change revisions prevent stale async loads replacing newer settings. A failed save does not change effective sanitizer settings.

Lazy-load DOMPurify and css-tree. Without a usable DOM sanitizer, return text-only output after document/script/style removal; do not append even sanitized style blocks in fallback mode. Decode entity-encoded markup one level before sanitizing. Guerrilla proxy resource decoding rejects quotes, angle brackets, whitespace, control characters, and encoded delimiter forms before splicing a decoded URL into markup.

Allow a bounded content-tag/attribute set; remove document wrappers/scripts/link/meta/base/title. Image tag inclusion follows the image flag. Background attribute is not allowed. Anchors receive `target=_blank` and `rel=noopener noreferrer`. Allowed URI prefixes are HTTP(S), mailto, cid, image data, and font data. Enabling media/form/object options changes the tag set; these user settings are not equivalent to the default image-blocked posture.

Parse **both inline declarations and extracted style blocks** using css-tree, failing closed on parse errors. Normalize escaped/vendor-prefixed identifiers. Drop custom properties, behavior and overlay/hijack properties (position/z-index/edges/inset/visibility/pointer-events/cursor/opacity/transform/animation/transition/filter/backdrop-filter/clip/clip-path). Walk nested values and reject URL nodes or functions url/image-set/cross-fade/image/src/expression, including vendor-prefixed forms. This resource policy applies even when ordinary image tags are enabled.

For style blocks, keep plain rules and nested media/supports only; drop other at-rules, host/host-context/root selectors, and rules with no surviving declaration. Escape style closing sequences before re-injection. Only the shadow-root email renderer may request retained style blocks; print/light-DOM consumers must strip them. Dark-mode pass neutralizes light backgrounds and dark text using implemented luminance thresholds (0.78 and 0.2), preserving layout where possible.

Tracking-image heuristic replaces zero/one-size or hidden images with a local transparent GIF and marks `data-blocked-tracker`. The URL-keyword condition alone does not block a large visible image. This is a heuristic, not a guarantee that every allowed image is nontracking.

Evidence: `src/utils/email/sanitize-html.ts`: `sanitizeHtml`, `parseCssSafely`, `sanitizeCssDeclaration`, `containsExternalImageResource`, `sanitizeCssRules`, defaults; `src/ui/components/composites/EmailBody.svelte`; MailView sanitizeAll. [Message Reader](../02-interface/Message-Reader.md#reader-002--body-derivation-and-image-policy) specifies the completed UI flow: HTML is sanitized with style blocks/dark mode and the reader's image preference, then HTTP(S) bare URLs are linkified before passing the result to EmailBody. Missing showImages defaults true in this caller, unlike the standalone sanitizer's default false; neither source review nor default settings prove remote-load absence without the separate browser experiment.

## REQ-SEC-008 — WebMCP consent and exposure

The page bridge runs only top-frame HTTP(S), document_start. Validate event source is same window and origin equals current origin, channel `ONECLICK_WEBMCP`, direction request, nonempty request ID, known tool, object args (JSON string objects also normalized). Reject gestureToken. Replies target current origin. This page-visible channel is not confidential: other scripts in the same page can observe tool results. Consent therefore authorizes the page origin's agent context, not one particular third-party script.

Background dispatch requires an actual tab ID and tab URL. All tools pass a shared consent gate: exact-host Allow all, tab/URL-scoped Allow once, or Never. Exact decisions override inherited `webmcpAccessList` directional grants. Once grants are removed on navigation/loading (including same-URL reload) or tab close and additionally require a matching nonloading live tab. Invalid supplied URLs fail closed. Read tools expose only the currently active inbox to page callers; never all saved inboxes. Contextless internal helper calls can bypass page scope, but the runtime dispatcher refuses them for page-facing tool dispatch. See [site consent contract](Message-Links-and-Site-Consent.md#req-consent-001--three-explicit-choices) for persistence, races and failure behavior.

Creation and burning reserve separate global plus per-tab ten-second cooldowns atomically before side effects, then require a purpose/tab gesture token. Missing gesture releases the reservation and opens UI with an instructive failure, without performing the mutation. Provider creation failures return bounded redacted English detail; unexpected exceptions remain in extension logs and return generic English. Tool output prose is intentionally agent-facing English; it is not extension-localized UI.

Evidence: WebMCP entrypoints and `src/entrypoints/background/webmcp/tools.ts`. See [API specification](API-Specification.md) for tool arguments/results and freshness differences.

## Acceptance criteria

| Test ID    | Reference   | Preconditions / action                                               | Expected                                                       |
| ---------- | ----------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| AC-SEC-001 | REQ-SEC-001 | Foreign extension ID sends a known privileged request                | No handler side effect                                         |
| AC-SEC-002 | REQ-SEC-002 | Content asks for address/identity metadata                           | No token/password/TOTP seed in response                        |
| AC-SEC-003 | REQ-SEC-003 | Consume same token concurrently twice                                | Exactly one success; wrong tab/purpose and expired tokens fail |
| AC-SEC-004 | REQ-SEC-005 | Public custom hostname resolves to one public and one private IP     | Reject before provider fetch                                   |
| AC-SEC-005 | REQ-SEC-005 | 307 redirects POST body to another origin                            | Reject; do not resend secret body                              |
| AC-SEC-006 | REQ-SEC-006 | Protected config plus stray local raw key, no session key            | Locked error; no raw-key fallback                              |
| AC-SEC-007 | REQ-SEC-006 | Rotate unlocked password vault with wrong current password           | Reject before migration/persistence                            |
| AC-SEC-008 | REQ-SEC-006 | One stored ciphertext cannot decrypt during rekey                    | No mixed-key commit                                            |
| AC-SEC-009 | REQ-SEC-007 | Images off; email includes inline URL/image-set and table background | Resource declarations/attribute absent in sanitized output     |
| AC-SEC-010 | REQ-SEC-007 | Malformed CSS or host-selector stylesheet                            | Fail closed for that CSS; safe body content remains            |
| AC-SEC-011 | REQ-SEC-008 | Opted-in page requests other address with colliding message ID       | No cross-mailbox body returned                                 |
| AC-SEC-012 | REQ-SEC-008 | Page args contain gestureToken                                       | Bridge rejects without mutation                                |

These cases define reproduction expectations. This documentation run has not executed the product tests or an external penetration test.

## REQ-SEC-009 — Diagnostic logging and its actual redaction boundary

Main logger starts disabled at INFO. Import automatically initializes when browser.storage exists; explicit background startup initializes again. Read developerSettings.enableLogging and logLevel, parse case-insensitive DEBUG=0/INFO=1/WARN=2/ERROR=3, unknown→INFO. Failure prints a raw console initialization error and disables logging. Every normal internal level, **including ERROR**, returns when disabled or below current threshold. The logError comment saying always logs is contradicted by active internalLog. setLoggingEnabled/setLogLevel update only current module state, do not persist or install a storage listener, and global source search found no external consumers of these setters. Do not infer immediate cross-context logger reconfiguration from a Settings save alone.

Format local wall-clock YYYY-MM-DD HH:mm:ss.SSS plus level/message and JSON context, prefixed [1Click]; ERROR additionally prints supplied stack. Error passed as second argument is moved to error position for logError; debug/info/warn instead create context error-message/stack. Nonobject primitive context is omitted. Legacy log serializes arbitrary arguments into its message and then calls info. Logging does not create a durable log buffer itself; the diagnostic stored-error flag is a separate subsystem.

Context redaction matches exact case-insensitive keys token, auth, authorization, password, secret, apiKey/api_key/api-key, cookie, sidToken/sid_token/sid-token, credential, sessioncredential/sessioncredentials. Exact url/uri/href string fields are parsed, stripped of userinfo/query/fragment and reserialized; malformed URL becomes redacted URL marker. Descend arrays/objects through the implemented depth guard: once depth>4 return remaining object unchanged, although a sensitive key on that value is still checked before the depth guard. No arbitrary prose or URL embedded in message, error.message, stack or a differently named string field is scrubbed by this logger. JSON/circular/unsupported values can fail formatting; do not represent it as comprehensive secret removal.

Runtime Received-message logging first shallow-copies payload and replaces top-level credential, sessionCredentials, username, expectedUsername, text, encrypted, decrypted with [REDACTED] when present. Nonobject input becomes empty object. This dedicated step protects generic plaintext fields before recursive context-key rules. It is not recursive sanitization of every nested text field.

Content/page-world logger has no storage/browser dependency or automatic redaction. One module-global enabled flag and prefix; setContentLogging replaces both. Disabled suppresses debug/info/warn, but error always calls console.error with raw arguments. Preserve the distinct contracts rather than claiming both logger families use the same gate or scrubber.

Evidence: complete src/utils/logger.ts, log-redaction.ts, content/content-logger.ts; background Received-message/startup and settings developer writes. Diagnostics reads top-level enableLogging while the settings action writes developerSettings.enableLogging, so its no-error hint is not a reliable reflection of that nested preference. Full log-redaction unit file read: top-level blanking, preserved nonsecret fields, absence and malformed input. No broad logger formatting/redaction test execution occurred here.

## REQ-SEC-010 — Public client-IP template value

Initial in-memory value is 127.0.0.1, last-success timestamp zero; no persisted cache. refreshClientIp uses ten-minute successful cache, shares one pending request even for force callers, and uses direct fetch to https://api.ipify.org?format=json with cache:no-store and five-second AbortController. Timer covers fetch plus JSON handling until finally. Accept only string dotted IPv4 with four 1–3 digit octets each ≤255 and not isIpv4Private. IPv6, whitespace and invalid/private replies leave previous/fallback value. Only success advances timestamp; failed attempts can therefore retry without a ten-minute negative cache. force bypasses TTL, not an already pending request. Every exception preserves value and resolves rather than failing provider creation.

Background startup awaits refresh in its own initialization; exact DSL value {clientIp} kicks a refresh without waiting and returns current cache, so first request may use fallback and later request real IPv4. This helper has no redirect/DoH guard of its own. Header comment claims about host permissions/CORS are not proof of live access: manifest does not separately name ipify and browser behavior was not tested here. Public-IP availability is an optional request input, not provider reachability or browser identity.

Evidence: complete src/utils/security/client-ip.ts; DSL resolver and background initialization call sites. No assumed client-ip.test.ts file was found; no test execution or real IP request was performed.

## REQ-SEC-011 — Trusted injected controls

trustedClick and trustedPointerDown return immediately unless event.isTrusted is truthy; addTrustedClickListener installs a wrapped click without returning a remover. The click wrapper invokes handler with void, which **does not catch** synchronous throw or asynchronous rejection. Pointer wrapper directly invokes handler. Callers own catches, event prevention/propagation and listener lifetime. These wrappers do not themselves mint/consume gesture tokens or validate sender/domain. This is the mechanism's contract, not a proof every injected control uses it.

Evidence: complete src/utils/security/dom-guard.ts and its unit file. Tests use plain stub objects with isTrusted flags, not actual trusted browser events. Async-rejection test title/comment claims void swallows a rejection, while body merely checks synchronous invocation does not throw; the implementation discards the Promise without attaching a rejection handler. Do not convert that title into an exception-handling guarantee.

## REQ-SEC-012 — Backup canonical JSON domain

canonicalJson recursively sorts object keys with default JavaScript sort, JSON-stringifies each key, preserves array order and serializes null/primitives with JSON.stringify. No pretty whitespace. Backup SHA-256 uses this data representation on export and validates it before legacy normalization on import. It is a corruption hash, not an authenticated signature. The supported reconstruction input is JSON-compatible acyclic data: helper does not independently validate cycles, undefined, sparse arrays, functions, nonfinite numbers, BigInt or special object serialization. For example, undefined object values are not deliberately omitted using JSON.stringify's usual whole-object rule. Do not substitute arbitrary canonical-JSON standards with different serialization and expect existing hashes to match.

Evidence: complete src/utils/canonical-json.ts and export/import integrity call sites in features/settings/backup-actions.ts. No external secret or real backup was used.

| Test ID    | Reference   | Preconditions / action                                                                      | Expected current behavior                                                                                                                         |
| ---------- | ----------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-SEC-013 | REQ-SEC-009 | Disable main logger then call error; disable content logger then call error.                | Main logger suppresses normal error path; content logger prints; comments do not override code.                                                   |
| AC-SEC-014 | REQ-SEC-009 | Sensitive top-level runtime text, nested URL query, deeply nested object and message prose. | Dedicated top-level blanking and bounded key redaction; no blanket promise for deep/prose secrets.                                                |
| AC-SEC-015 | REQ-SEC-010 | Concurrent forced/unforced refresh; malformed/private/IPv6 response; cold DSL lookup.       | Share pending request, preserve fallback on failure, success-only TTL, sync DSL returns cached value.                                             |
| AC-SEC-016 | REQ-SEC-011 | Synthetic versus trusted event stub, synchronous throw or returned rejected Promise.        | Synthetic discarded; trusted invoked; exception handling belongs to caller, void does not catch.                                                  |
| AC-SEC-017 | REQ-SEC-012 | Reorder JSON object keys but preserve arrays; compare integrity digest.                     | Sorted-key canonical representation stable; array order significant; no general non-JSON serialization guarantee.                                 |
| AC-SEC-018 | REQ-SEC-003 | Concurrent first mint, exact-age boundary or validator waiting on nonce lock.               | No separate secret-create lock; initial age check inclusive5s with no post-wait recheck; successful nonce write awaited.                          |
| AC-SEC-019 | REQ-SEC-003 | Legacy nonce rejected at capacity; pending token stored/consumed/expired.                   | Legacy migration persists even on rejection; pending handoff deletes consumed/expired item but has no global sweep or signature check of its own. |
