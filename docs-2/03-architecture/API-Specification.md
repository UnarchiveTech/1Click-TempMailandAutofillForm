# API specification

The application is a browser extension, not a hosted REST server. Its principal internal API is extension runtime messaging. External integrations use provider-defined HTTP operations, opt-in AI requests, and WebDAV. Contracts below describe active code; machine inventories are supplied alongside explanatory behavior.

## Internal runtime protocol

[`Runtime-Messages.json`](Runtime-Messages.json) enumerates literal message discriminators and fields. [Runtime Handler Contracts](Runtime-Handler-Contracts.md) specifies authorization, per-family inputs/results, side effects, caching and failure behavior from the complete background handler owner. [`handler-contracts.json`](../05-traceability/evidence/handler-contracts.json) records handler symbols, guards, delegated calls, and response expressions with source locations. Those expressions supplement this specification; they do not themselves establish response ownership or authorization. Delegated modules retain the review limits in the [progress ledger](../05-traceability/Analysis-Progress.md).

Current declaration totals are119 literal message-union members and103 direct registered handlers. They are different denominators: message declarations include other receivers/directions. Nested callbacks inside a handler are not registered runtime endpoints. The [final cross-check](../05-traceability/Final-Cross-Check.md) corrects that prior catalog extraction error and verifies both sets without claiming universal runtime validation.

Transport: own-extension `runtime.sendMessage` to background; `tabs.sendMessage` to content/frame listeners; some broadcasts notify extension pages. Requests use `type`; registered legacy `action` remains accepted at the background resolver. Responses usually have `success:boolean`; fields are operation-specific. UI errors are stable `errors.*` keys or a localized-message value carrying key plus interpolation values. Never display arbitrary diagnostic prose as localized UI. WebMCP is the deliberate English agent-facing exception.

Nonempty strings and finite numbers are validated by shared runtime helpers; domain, sender, per-key and gesture rules are additional checks. Browser sender metadata determines tab/frame/page provenance. See [security boundaries](Security-Specification.md).

## Provider DSL HTTP protocol

Exact bundled operations and mappings are in [`configuration/providers.json`](configuration/providers.json). Schema is [`providers.schema.json`](configuration/providers.schema.json). All provider endpoints are configurable data, not switches scattered through UI code.

The supplied [standard provider example](configuration/providers-standard-example.json) preserves the repository's illustrative standalone DSL input. It is not an additional active bundled provider; current active defaults come from providers.json above. A scoped src/scripts/tests reference search found no consumer of the example. Its synthetic endpoints are not live integration evidence.

### Building a request

1. Resolve API base and instance URL. Substitute captured header/cookie values in the URL using escaped literal template names and URL encoding. Reject unresolved braces.
2. A function beginning `/` appends a REST path to the base pathname, replacing every known variable/auth/header/cookie occurrence with URL-encoded text. Unresolved braces fail validation. Otherwise append query parameter `f=<operation.function>`.
3. Resolve required and optional parameter templates. Exact auth fields include token, jwt, cookie, apiKey and refreshToken. Built-ins include timestamp (ms string), random secure eight-character token, instance URL, client public IP, and user agent. Composite auth/ordinary-variable templates are supported. Missing values throw rather than leaving raw placeholders. Exact built-ins and composite ordinary variables have different resolution paths; do not assume every built-in embeds identically in composite strings.
4. For POST/PUT/PATCH/DELETE with explicit `bodyType=json` or `form`, serialize parameters into that body with matching content type. Otherwise, including a POST without bodyType, append parameters to the query string. Optional values overwrite same-named required values. Fresh-session parameters overlay both when enabled.
5. Authentication: append configured query parameter; set configured raw header; set Bearer authorization; or install cookie via browser cookie API. Manual Cookie fetch headers are not used. Captured cookies sent by config are written into the browser cookie jar. Fresh creation clears relevant old session cookies first.
6. Default credentials include unless config overrides; cache defaults default. Fresh-session headers/credentials/cache replace configured defaults where supplied. Validate URL and every redirect as specified in Security.

### Response and retry

Buffer at most 25 MiB. Default response type JSON; optional text becomes `{result:text}`, empty becomes `{}`, boolean recognizes true/false then JSON truthiness (invalid boolean text becomes false). Empty body is accepted by default unless explicitly forbidden or declared error.

HTTP non-success is rejected by default; ignoreStatus, allowedStatuses, and require2xx can alter this. On 429, positive integer Retry-After seconds is retained. Check configured provider errorPath/errorMessagePath; log provider detail but expose typed provider rejection. Optional response schema checks nested values and type (arrays distinguished); requiredFields checks direct properties. Map response dataPath/fields afterward; path lookup first recognizes a literal dotted property, then escaped-dot traversal; a leading `!` returns boolean negation. Field mappings can provide defaults and ordered transforms.

Retry attempts follow configured maxAttempts, delay and multiplier. Bundled providers use three attempts, 1,000 ms initial delay, multiplier two. Default permanent 4xx except429 do not retry; default 5xx stop by attempt min(3,maxAttempts). Explicit retryOn replaces status-selection policy. Add ±15% jitter; 429 Retry-After replaces exponential base delay. Each attempt repeats authentication/request/parse/validation. A 30-second fetch budget covers redirect/header work per attempt; body reading has a size bound, not the same full-duration timer.

### Bundled operation summary

| Provider  | Operation      | Method / function                         | Main mapping                                                                             |
| --------- | -------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------- |
| Guerrilla | createInbox    | GET `f=get_email_address`                 | email_addr→address, sid_token→token, email_timestamp→timestamp, email_user→username      |
| Guerrilla | checkEmail     | GET `f=check_email`, optional seq         | list of mail IDs                                                                         |
| Guerrilla | fetchEmail     | GET `f=fetch_email`, email_id             | detail body/subject/from/timestamp                                                       |
| Guerrilla | getEmailSource | GET `f=get_email_source`, email_id        | untouched MIME source                                                                    |
| Guerrilla | forgetMe       | GET `f=forget_me`, email_addr             | boolean response                                                                         |
| Guerrilla | deleteEmail    | POST `f=del_email`, email_ids[] query     | provider delete result                                                                   |
| Guerrilla | setEmailUser   | POST `f=set_email_user`, email_user query | changed address/token/timestamp; also renewal                                            |
| Burner    | createInbox    | GET `/inbox`                              | result.email.address/id/created_at/ttl, result.token                                     |
| Burner    | getInbox       | GET `/inbox/{inboxId}`                    | result address/id/timing                                                                 |
| Burner    | fetchEmails    | GET `/inbox/{addressId}/messages`         | direct message array: id,from_name,from_address,subject,body_html,body_plain,received_at |
| Burner    | setEmailUser   | POST `/set`                               | declared operation; customEmail support remains false                                    |

Guerrilla uses multi-step list/detail fetch with incremental maximum mail-ID sequence, mailbox reselection and optional raw MIME fetch/attachment mapping. Burner uses a single message-list operation. Merely declaring an operation does not make it a visible UI capability. Pagination currently initializes page/offset and pageSize only; neither fetch path advances through subsequent pages. [Detection and Fetch Algorithms](Detection-and-Fetch-Algorithms.md) specifies deduplication, four-worker detail fetching, failure atomicity at the batch step, storage timing and timestamp precedence.

Evidence: `src/utils/dsl/email-fetcher.ts`: `extractPath`, `resolveTemplateValue`, `buildRequest`, `parseResponse`; `src/utils/email/email-service.ts`: `performRequest`, `executeWithRetry`; bundled configuration.

Complete helper boundaries: [Provider DSL Mapping and MIME Assertions](../04-engineering/Provider-DSL-Mapping-and-MIME-Assertions.md) distinguishes API URL versus function-path versus value templates, direct/inherited path lookup, stringification and replacement stages, response pass-through/nonrecord return, default/transform/attachment mapping and limited MIME/sequence behavior. Builder query/hash log stripping does not redact path-carried tokens. Retry/DoH/cookie-jar behavior remains the EmailService owner, not a claim made by direct buildRequest tests.

## WebMCP page protocol — FEAT-030

[WebMCP Tool Assertion Boundaries](../04-engineering/WebMCP-Tool-Assertion-Boundaries.md) specifies the complete current tool module and all50 bodies of its full unit suite. Trusted internal helper calls, authenticated runtime dispatch and page bridge calls are separate evidence. Tool helper host parsing itself has no HTTP(S) scheme guard; normal page injection is HTTP(S). Ordinary object lookup and object-not-array argument guard are not full own-name/JSON-schema validation.

### Registration and bridge

Prefer `document.modelContext`, then `navigator.modelContext`; require registerTool. Retry discovery eight times with 250 ms delay, then a final attempt. Register each tool independently and log failures. There is no browser-version-number gate here; capability presence controls registration.

Page request envelope contains channel `ONECLICK_WEBMCP`, direction request, requestId, tool, args. Result envelope contains direction response, requestId, ok, result/error. Page requests target their own origin. Pending calls time out after 15 seconds. Tool execute returns a string: existing string unchanged, otherwise JSON serialization. Tool descriptions and JSON schemas are agent-facing English. Read tools mark readOnlyHint; mail-content tools additionally mark untrustedContentHint.

The bridge supports object args or a JSON-serialized object; rejects arrays/null/bad JSON, unknown names, missing request ID, and any gestureToken property. It forwards only the `webmcpTool` runtime request. An invalid/missing request ID cannot be answered and is ignored; valid malformed calls get explicit errors.

### Tool contracts

Every page call passes the [shared site-consent gate](Message-Links-and-Site-Consent.md#req-consent-001--three-explicit-choices), including exact-host permanent decisions and tab/URL-bound temporary grants. All page reads are scoped to the currently active inbox. IDs are not globally unique across mailboxes. Times are ISO8601 or null unless noted.

| Tool                | Inputs                                                                                                 | Success result / behavior                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `get_active_email`  | none                                                                                                   | address,addressId,provider,providerDisplay,expiresAt (numeric ms/null),accountStatus,instanceUrl; fail when no active inbox                                                  |
| `create_temp_email` | none on public schema                                                                                  | Gesture-bound/cooldown-protected creation on selected provider; switches active inbox; returns address,addressId,provider,expiresAt,accountStatus. Demo path remains offline |
| `get_latest_emails` | limit numeric, default5, clamp1–10                                                                     | Refresh active inbox; persist newly fetched live messages; newest first; count and compact emails                                                                            |
| `get_latest_otp`    | none                                                                                                   | Fresh same-recipient cache first; otherwise active stored-message extractor; otp,sender,senderName,receivedAt (fallback may null)                                            |
| `get_otp_from`      | required nonempty sender string                                                                        | Fresh same-recipient cache matching From, otherwise newest matching real OTP in active stored bag; includes subject,address and receivedAt where available                   |
| `search_emails`     | query,senderDomain,recipient optional strings; hasOtp true/`"true"`; numeric limit default10 clamp1–20 | Fetch/filter active inbox, newest first, echo normalized filter metadata plus count/compact emails                                                                           |
| `list_addresses`    | none                                                                                                   | Page sees only active address metadata: id,address,provider,derived status,createdAt/expiresAt ISO/null,autoExtend,isActive,instanceUrl. No tokens                           |
| `get_email`         | required emailId string; optional address                                                              | Search stored+archived active inbox; exact address disambiguation; full metadata/body/attachments/magic links, maximum body10,000 characters plus bodyTruncated              |
| `burn_inbox`        | none on public schema                                                                                  | Gesture-bound/cooldown-protected permanent deletion of active inbox and mail; clears active ID only if still pointing to burned inbox; returns former address/ID             |

Compact message shape: id,from,fromName,subject,receivedAt,hasOtp,preview. Preview uses body_plain then body, whitespace-collapsed, first120 characters. Full-message body similarly uses body_plain then body; CRLF normalized, trimmed. Attachment result exposes filename/MIME, not provider token. Magic links expose URL and optional label.

Sender matching parses a display-name From header. A query containing @ requires exact case-insensitive address; a dotted domain matches exact or dot-suffix; a bare brand token matches a full hostname label rather than a substring.

Creation and burning have separate ten-second global/per-tab cooldown reservations. Missing gesture releases reservation and opens extension UI, then returns instructions. Other failures do not all release the slot; known provider-create failure explicitly does. Page cannot mint/forward a token via the broadcast channel; direct backend explicit-token tests bypass that bridge. Known provider creation errors are redacted for selected URL and credential-like patterns, whitespace normalized and capped240 characters, then returned in English; unexpected dispatch errors return generic failure. Successful native provider creation followed by failed pointer write is not rolled back here. Burn pointer reread/removal are separate operations, not an atomic compare-and-remove.

Demo latest/search fetches the stored bag without provider calls. The search helper delegates filters only on the real provider path; it does not locally filter that demo bag. List/search retain their captured active inbox through awaited fetches rather than canceling on active-pointer changes. These source limits are part of current behavior, not intended improvements.

**Observed discrepancy:** The registered `list_addresses` tool description still says every inbox, while active background code scopes page callers to the current inbox. Reproduce actual response scope; do not infer authorization from that stale description. **Freshness caution:** `get_otp_from`'s stored-bag scan checks real OTP shape and sender but does not itself apply the cache freshness predicate to each candidate. Shared extractor behavior for `get_latest_otp` must be specified separately. Do not claim every tool enforces the verification-strip lifetime policy.

Evidence: `src/entrypoints/webmcp-page.unlisted.ts`; `webmcp-bridge.content.ts`; `background/webmcp/tools.ts`: tool dispatcher and individual functions.

## AI and WebDAV external contracts

AI POSTs to configured base URL with `/chat/completions` appended unless present, Content-Type application/json, Bearer key, body model/temperature0/messages,15second timeout. Require nonempty choices[0].message.content string. Input caps, batch mapping, cache, validation and fallback are specified in [Backup and Detection](../01-product/Backup-and-Detection.md). This path calls fetch directly; do not assume provider/WebDAV DNS/redirect guards cover it.

WebDAV uses configured directory plus validated encoded filename (default1click-mail-backup.json), PROPFIND Depth0/PUT JSON/GET, optional UTF-8 Basic auth,30second timeout,50MiB download limit and DNS-aware initial/redirect checks. A405test is accepted as reachable. Exact backup envelopes, rekey, import policy and errors are in [Backup and Detection](../01-product/Backup-and-Detection.md).

[Runtime surfaces](../01-product/Runtime-Surfaces.md) specifies browser context menus, omnibox, notification/command handoffs, frame injection, sync mirror and browser identity. Native capability availability is not guaranteed by a common WXT interface.
