# Provider validation and shell support contracts

Status: **IMPLEMENTED** from complete helper reads, with specific caller sections checked. These are supplementary rules, not replacements for [provider lifecycle](../01-product/Provider-and-Address-Lifecycle.md), [provider UI](../02-interface/Provider-Settings.md), [runtime handlers](Runtime-Handler-Contracts.md), [host autofill](../02-interface/Host-Autofill-Controls.md), [dialogs](../02-interface/Tag-QR-and-Confirm-Dialogs.md) and [feedback](../02-interface/Feedback-and-Tooltips.md). No application correction or fresh runtime test is included.

## SUPPORT-001 — Runtime provider validation is a subset of the JSON schema

validateProviderConfig rejects null/nonobject; its initial object check does not explicitly reject arrays. Required properties, tested with `in`, are id/name/displayName/apiUrl/auth/retry/operations. The first four must be strings but may be empty/whitespace. websiteUrl, if present, must be string. No URL protocol, DNS, permission or full schema validation occurs here; safe network dispatch is a separate boundary.

Auth must be nonnull object with exact type query_parameter/header/cookie/bearer/none and string description. Query/header/cookie requires respective paramName/headerName/cookieName truthy string; whitespace passes. Bearer does not require a token field here. Retry maxAttempts must be integer≥1; delayMs/backoffMultiplier are numbers not<0. Those latter comparisons do not reject NaN/Infinity; expiry duration/recoveryWindowMs similarly use typeof plus≤0, not a finite-number guard. JSON editor input cannot itself spell NaN/Infinity, but direct programmatic objects can. Optional retryOn must be array of integer HTTP codes100..599.

Operations must be nonnull object, each enumerable value nonnull object with method whose uppercased value is GET/POST/PUT/DELETE/PATCH and nonblank function string. Lowercase methods are accepted without normalizing stored value. Reject function containing literal `//` or `..`; this is not percent-decoding or a complete URL parser. Empty operations is accepted; no mandatory create/fetch operation set is enforced. Ordinary object checks for auth/retry/operations/expiry/customEmail/multiDomain/ui/emailFetching do not explicitly exclude arrays; the checked fields still constrain most such inputs.

| Optional configuration             | Exact additional checks                                                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| expiry                             | object; duration number>0; renewable boolean; lifetime finite/never/unknown if supplied; renewalLabel autoRenew/autoExtend if supplied         |
| expiry.renewal                     | nonarray object; optional mode manual/automatic/providerManaged/unknown; afterExpiry supported/unsupported/unknown; recoveryWindowMs number>0  |
| customEmail                        | object; supported boolean; operation and other mappings not validated here                                                                     |
| multiDomain                        | object; enabled boolean; domains array of strings, including empty strings/duplicates if supplied                                              |
| multiInstance                      | nonarray object; enabled boolean; optional defaultInstanceUrl string; optional instances array                                                 |
| each multiInstance.instances entry | nonarray object; id/name/displayName/apiUrl are nonblank strings; exact original IDs unique within provider; no trim/rewrite/URL normalization |
| ui, emailFetching                  | object only; nested fields not inspected by this validator                                                                                     |

Extra fields are retained. validateAllProviderConfigs requires nonempty array, validates entries sequentially and rejects duplicate exact provider IDs after each item's validation; case variants are distinct. Rejection throws ValidationError carrying errors.* key and interpolation values (field, allowed, id or opKey). Developer diagnostic is derived from those values, not a separate user sentence.

email-service validates bundled config on import. Override validation first checks duplicate string IDs to return the keyed collision result, then runs the validator and maps thrown errors via toResultError. Old comments saying the validator returns unkeyed prose or skips invalid entries do not describe the active path: a rejected candidate prevents map replacement. Successful apply clears/repopulates runtime map, always adds demo, and restores bundled providers if no non-demo entry survives. Persistence/startup ordering remains the provider owner contract.

Evidence: complete utils/provider/provider-validation.ts; email-service validateOverrideList/applyProviderConfigArray; supplied providers.schema.json records the declarative schema separately.

## SUPPORT-002 — Instance registry, migration and mutation

Bundled instances exist only when multiInstance.enabled truthy; map declared instances with isCustom=false. getProviderInstancesWithCustom appends stored customInstances_PROVIDER only if that storage value is an array; no element sanitation, dedupe or requirement that multiInstance is enabled for custom records. Other mutations assume their stored custom list supports array operations.

Disabled-instance read returns any stored array unchanged, including stale IDs. If absent, migrate selectedInstance_PROVIDER: concrete string other than random disables all currently known IDs except that ID; an unknown pin therefore disables every current instance. Missing/random writes empty blacklist. After writing, remove legacy key best effort. This migration is not surrounded by custom_instances_lock. Enabled list filters exact IDs against blacklist; no instances→empty. Selected helper randomly chooses an enabled item using secure random. Legacy setter random clears blacklist; concrete ID must exist then disables all other IDs.

Pure toggle copies input into Set. Disabling rejects when totalInstances−disabledSet.size≤1; it does not independently intersect stale IDs with current instance IDs or verify the requested ID belongs to the list. Enabling removes from Set even if only one total instance. Persist setter dedupes exact strings without enforcing a nonempty enabled pool.

Custom add/remove share custom_instances_lock across providers. Add reads custom list, attempts URL parsing, strips search/hash and one trailing slash, otherwise retains invalid original for later validation by caller. It does not itself run URL/SSRF validation and does not strip URL username/password. New ID is custom_PROVIDER_TIMESTAMP_RANDOM6, isCustom=true; append then write. Remove filters every exact matching ID, writes list, then purges ID from disabled array if present. This is ordered multi-key persistence without rollback; failure after first write can retain stale blacklist. No blacklist key is created solely for a deletion when none exists. Default-provider initialization writes bundled default only when selectedProvider falsy; errors log and return without throwing.

Evidence: complete utils/provider/instance-manager.ts; MailProviderView checkbox and ProviderCreateMenu consumers. Permission and URL validation in the UI/network owners do not become guarantees of this low-level add function.

## SUPPORT-003 — Fresh-session recovery differs from renewal

Resolve fresh-session operation by truthy customEmail.operation, then expiry.renewalMethod, then emailFetching.selectMailboxOperation; capabilities/support flags are not an additional gate here. Username is record.emailUser or address substring before @. Missing operation/username yields errors.reauthUnsupported/errors.reauthNoUsername without request. Call executeOperation with variables.emailUser and **no auth token**. Provider exception logs and returns errors.reauthFailed; response must contain a truthy string token or errors.reauthNoToken. Derive timing using renewalBaseNow=true and injected now, so ordinary finite duration begins a new window; provider timing semantics remain in lifecycle owner.

Apply spread of latest matched stored record, write both token and sidToken, username, expiresAt; clear three expiry-warning flags; renewalFailCount=0; lastFailureAt=undefined; accountStatus=active; lastRenewalAt=Date.now() (not injected clock). Fields not named by this helper, including nextRetryAt/archive metadata, remain until another layer changes them. It preserves canonical stored address even if provider returns a different domain. Persistence layer strips computed status; the pure spread helper does not explicitly delete a supplied legacy status property.

Self-locking entry holds dependency lock around probe→fresh list read→write; locked-caller entry does not reacquire nonreentrant lock. Background single handler first reads record inside address lock, loads config/service, invokes locked entry, responds with success/addressId/address/expiresAt. Core absent-record-after-probe path writes nothing but still attempts archived-mail restore and returns ok; normal handler locking reduces this race. Archived-mail restore is best effort and does not change success. Storage errors propagate to handler error payload.

Batch helper copies list, captures one now, probes sequentially (not concurrent fan-out), isolates provider failures, resolves each success by addressId in copied list and returns per-ID results without storage effects. Handler filters request IDs to strings without deduping, reads once under address lock, records missing IDs, probes entries, writes next list once even with zero successes, then best-effort restores successful mail bags. Duplicate IDs can trigger multiple probes; final Map by ID means returned duplicate positions share the last outcome for that ID. Results re-map to original filtered request order. Overall success is every result.success, including true for empty filtered input. A config-loading failure while assembling entries can abort before the per-provider probe isolation; isolation is not a catch around every handler statement.

Evidence: complete features/address/reauthenticate-address.ts and reauthenticateAddress/reauthenticateAddresses handlers. No real auth-less provider recovery or rollback execution was performed.

## SUPPORT-004 — Address-tag controller and save acknowledgement

Opening from a record uses whole selection only if size>1 and clicked record is selected, resolving target objects from current allAddresses; otherwise targets just clicked record. Selected-only open does nothing when no matching current records. Set target array/first target then open. Close clears open flag, target and target array. Target objects are snapshots but save resolves their IDs; no implicit change to selection occurs.

Save full tag list sends exactly one updateAddressesTag request for every current controller target, with legacy tag/color mirror from first item. Empty target list returns true without sending. Missing/false success logs warning, optionally error-toasts tagSaveFailed, returns false without reload or optimistic local mutation. Success awaits loadAddresses(true), then refreshes current detail by ID from reloaded list even if it was not a target, because color unification can affect it. If absent, fallback spreads current detail and applies supplied tags/first-tag mirror. Returns true; caller dialog owns closing. Transport **or reload** exception returns false/toast, so false does not prove background persistence never happened. No own save busy/generation guard.

Single-address tag-actions helpers send updateAddressTag for scalar or full list, require response.success, then await reload. They log rejection/error and return boolean; no own toast. Parent is responsible for surfacing false. These helpers differ from the shell's batched controller and should not be collapsed into N independent batch requests in reconstruction.

Evidence: complete layout/use-address-tags.svelte.ts, features/tags/tag-actions.ts; AppLayout controller wiring and detailed TagDialog save contract.

## SUPPORT-005 — Overlay and confirmation state ownership

createLayoutOverlays creates per-layout rune state, not a global modal manager. Initially all open/active flags false, pending provider undefined, canvas/timer/tooltip/ref and four lazy component references null. Setters assign directly; opening one does not close another. Cleanup only clears pending QR timer and sets it null; it does not cancel lazy imports, clear component references, reset all flags or arbitrate overlays. The named flags are export/import backup, product tour, demo mode, QR, create address, export wizard, cheatsheet and command palette; remaining fields hold payload/component/tooltip state rather than independent open flags.

useConfirmDialog owns one nullable confirm object. showConfirm replaces it with message/callback plus supplied options; it does not queue prior confirmations or invoke cancellation on replacement. Options: title, confirmLabel, secondaryLabel/onSecondary, note and destructive; default destructive presentation belongs to ConfirmDialog. close/dispose simply null state. ModalDialog owns focus trap/restore and scroll locking; this hook itself installs no listener. Asynchronous callback/dismiss semantics are those in Detailed Dialogs, not implied awaiting here.

Evidence: complete use-layout-overlays.svelte.ts, use-confirm-dialog.svelte.ts and shared-ui.ts. Overlay type aliases are compile-time references, not extra mounted features.

## SUPPORT-006 — Blocklist mutation and UI notification

Normalize string by trim/lowercase, strip initial HTTP(S) scheme, take before first slash, strip terminal colon+digits and leading www. No general URL parsing, final-dot/query/fragment cleanup, DNS or public-suffix validation. Parent match is exact or dot-suffix. This is a local disabling preference, separate from directional domain authorization. get returns stored autofillBlocklist/default[] without runtime array sanitation; malformed storage is not repaired by this helper.

Add/remove/toggle share autofill_blocklist_lock. Add is no-op if any parent already blocks supplied site. Remove deletes exact/parent entries responsible for blocking supplied site; it does not remove separately listed child entries when removing their parent. Toggle does read/check/remove-or-add within one lock and returns changed/blocked. Raw setter replaces supplied list with retrying write, without normalization/dedupe/lock of its own. Mutex scope limitations are documented in storage architecture.

Settings wrapper skips invalid/no-op changes, reloads list into parent, launches notification without await, then localized toast. Duplicate add is info; no wrapper-local error catch. Remove toast uses caller-provided domain; add/toggle use normalized domain. Notification queries all tabs and sends autofillBlocklistChanged to numeric tab IDs with no frameId override; each send and outer query failure are swallowed because next scan can read storage. This is best-effort propagation, not acknowledged receipt in every frame.

Evidence: complete utils/content/autofill-blocklist.ts and features/settings/blocklist-settings.ts; existing content lifecycle/blocklist consumer contract.

## SUPPORT-007 — Tour startup/completion persistence

Keys productTourCompleted, pendingProductTour, productTourVersion; current version3. Completion reader requests completion/version but only checks completion truthiness: an older version still counts completed; no automatic replay on version bump. Pending reader also uses truthiness. Read failure→false. mark completed writes true/version3/pending=false in one retrying write; clear pending separately writes false.

Settings start checks allAddresses and accounts; if both empty, best-effort clear pending and return without opening/navigating/toast. Otherwise navigate mailbox then open. Finish closes immediately, tries mark-completed then clear-pending in one try, swallows failure, navigates mailbox and shows completion toast even if persistence failed. Skip is same persistence/navigation without success toast. There is no automatic account creation in this helper; target measurement/steps and per-step behavior are in [Verification Panel and Tour](../02-interface/Verification-Panel-and-Tour.md).

Evidence: complete settings/product-tour.ts, product-tour/tour-storage.ts and tour-types.ts.

## SUPPORT-008 — Selector hints are heuristic, not guaranteed locators

Dependency-free buildSelectorHint shared by field-map layer and content bridge. Non-HTMLElement returns lowercased tag only. HTMLElement precedence: nonempty id→tag#CSS.escape(id); name→escaped attribute; autocomplete→escaped attribute; nonempty aria-label with length<40→escaped attribute; nearest form→index of element among **all descendants of same tag** plus1 in `form tag:nth-of-type(index)`; else tag. Exactly40-character aria-label does not qualify. Form fallback uses descendant rank although nth-of-type is sibling-relative; nested/heterogeneous form layout therefore need not resolve the original field. No selector uniqueness, DOM stability, CSS.escape fallback or cross-realm HTMLElement guard is added here. Field-map consumers validate applicability rather than treating a hint as proof of correct field ownership.

Evidence: complete utils/dom/selector-hint.ts and both re-export imports; full selector-hint.test.ts confirms function identity, preference, escaping and simple flat-form behavior, not every nested-layout resolution.

## SUPPORT-009 — Mail row and text-derived toast icon adapters

Mailbox surface adapter delegates selected>active>highlighted>unread precedence to rowSurface. Add font-semibold when selected OR active. subject/sender use primary ink, preview/meta meta ink, star icon ink. Selected starred glyph uses selected row's own ink rather than tertiary color; resting starred tertiary, unstarred on-surface/25. Unstarred selected uses contract-selected ink. It does not independently choose fill colors; see Design System/row-surface tokens.

Legacy toast inference precompiles case-insensitive escaped word-boundary regexes once, in the following insertion order. First matching keyword anywhere in message wins; no score, localized stemming or last-action precedence. Fallback success. Group ordering matters: “copy failed” matches copy before failed. Toast codes/explicit types in other producers bypass prose inference; this export's presence does not mean all toast producers use it.

| Ordered keywords within group                                    | Result vocabulary |
| ---------------------------------------------------------------- | ----------------- |
| delete, deleted, remove, trash                                   | deleted           |
| archive, archived, unarchive, unarchived                         | archived          |
| copy, copied, clone                                              | copy              |
| export, exported, download, downloaded                           | download          |
| edit, edited, modify, modified, update, updated, change, changed | edit              |
| extend, extended, renew, renewed, auto-extend, auto extend       | auto-renew        |
| save, saved                                                      | success           |
| create, created, add, added, new                                 | plus              |
| login, logged in, authenticated, auth, signin, signed in         | shield            |
| error, failed, fail, cannot, unable, invalid                     | error             |
| warning, warn                                                    | warning           |
| expire, expired, expiry                                          | expired           |
| undo, undone, revert                                             | back              |
| info, information                                                | info              |
| back, return, go back                                            | back              |
| stat, stats, statistics, analytics, chart                        | chart             |
| notification, notify, alert                                      | bell              |
| open, expand, show                                               | chevron-down      |
| close, collapse, hide                                            | chevron-up        |
| email, message, mail                                             | envelope          |
| filter                                                           | filter            |
| search, find                                                     | search            |
| hot, trending, popular                                           | flame             |
| github, external, open in github                                 | github            |
| web, internet, online, website                                   | globe             |
| inbox, mailbox                                                   | inbox             |
| lock, secure, private, protected                                 | lock              |
| screen, display, monitor                                         | monitor           |
| dark, night, dark mode                                           | moon              |
| light, day, light mode                                           | sun               |
| qr, qrcode, scan                                                 | qr                |
| refresh, reload, sync                                            | refresh           |
| setting, settings, config, configure, preference                 | settings          |
| tag, label, category                                             | tag               |
| user, profile, account                                           | user              |
| success, completed, done, complete, finished, ok, ready          | success           |

Evidence: complete mail-row-state.ts, iconMapping.ts and shared-ui.ts. ToastType names such as bell/user are a separate vocabulary from Material Icon's public names; do not rename payload types solely to match icon catalog spelling.

## SUPPORT-010 — Common setter groups

useCommonSetters is a forwarding factory, not a persistence/state owner. It returns six grouped objects: address, settings, theme, QR, export and login. Properties retain supplied function references; address/settings share notification/sound/expiry/toast setters, settings also receives shortcut/refresh/preview/default-domain and load/optional-confirm callbacks, theme only mode/custom-color/contrast, QR open/canvas/toast, export toast/load, login savedLogins. It does not invoke setters, normalize values, clone reactive state, acquire locks or add catches. Supplying a functional setter in the configuration preserves that function's own behavior; no generic functional-update resolution is introduced here. Evidence: complete features/settings/use-common-setters.ts; AppLayout destructuring/wiring. Existence of a settingsSetters return does not mean every caller consumes that group.

## Acceptance cases

| ID             | Preconditions / action                                                                                              | Expected current behavior                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| AC-SUPPORT-001 | Validate empty string provider ID, empty operations, lowercase method, unsafe function and malformed nested fields. | Only enumerated runtime checks apply; unsafe literal path tokens reject with key/values; schema and request guards remain separate. |
| AC-SUPPORT-002 | Migrate known/unknown pin; toggle last instance with stale disabled IDs.                                            | Exact blacklist migration and size-based guard; no automatic stale-ID repair or fallback enabled instance.                          |
| AC-SUPPORT-003 | Add custom URL with query/hash; delete with failure after list write.                                               | URL trimming, generated ID, shared custom lock; ordered blacklist cleanup without rollback.                                         |
| AC-SUPPORT-004 | Reauthenticate supported/unsupported/no-token/provider-failure address.                                             | Auth-less username call, keyed outcomes, canonical address retained, fresh-session flags and best-effort history restore.           |
| AC-SUPPORT-005 | Batch reauth duplicate IDs, empty input and mixed provider failures.                                                | Sequential probes, single list write, last outcome per ID re-expanded in request order; empty success true.                         |
| AC-SUPPORT-006 | Open tag from selected/unselected row; reject batch versus fail reload after successful persistence.                | Correct target scope and one request; false keeps dialog open but does not prove remote persistence was rolled back.                |
| AC-SUPPORT-007 | Replace confirm; open two overlay flags; dispose layout with QR timer.                                              | Confirm replaced without queue; flags independent; overlay cleanup only clears QR timer.                                            |
| AC-SUPPORT-008 | Block parent and child; remove parent versus toggle child; tab notification fails.                                  | Directional disabling/removal rules, locked toggle and best-effort propagation; no permission inference.                            |
| AC-SUPPORT-009 | Start tour without addresses; finish with storage failure; completion from earlier version.                         | No empty tour; completion UI can succeed despite persistence failure; prior version remains completed.                              |
| AC-SUPPORT-010 | Build nested-form hint; infer icon for copy-failed/localized text; combine row states.                              | Hint is not guaranteed locator; ordered English first-match/fallback; shared row-state precedence preserved.                        |
| AC-SUPPORT-011 | Construct common setter groups and inspect state/storage without invoking callbacks.                                | Six groups forward references only; no implicit mutation, serialization, validation or persistence.                                 |
