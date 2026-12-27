# Concurrency, storage retries and shared reads

Status: **IMPLEMENTED**, from complete reads of src/utils/mutex.ts, storage/storage-write.ts, storage/rmw.ts and perf/coalescer-stats.ts, plus named runtime consumers. This refines [state management](State-Management.md), [runtime contracts](Runtime-Handler-Contracts.md), [security](Security-Specification.md) and [scheduling](Polling-and-Expiry-Scheduling.md). Source-derived limits are preserved as actual behavior; this review changes no application code. Six existing test owners were read completely, not executed. Native multi-context browser guarantees remain **UNVERIFIED** by this pass.

## LOCKHELP-001 — Same-context queue and timeout recovery

Mutex starts with a resolved queue tail, activeCount0 and constructor acquireTimeoutMs default10,000. Each runExclusive increments activeCount immediately, creates a private release promise, snapshots the prior tail, and appends its node to the tail on either prior resolution or rejection. It races the prior tail against its acquisition timer. On acquisition it clears the timer and invokes task through a promise continuation, so synchronous task throws reject the returned promise.

The timeout limits waiting for predecessors, **not task execution**. Once acquired, await task to completion, return its value or propagate its error, release the node, clear timer and decrement activeCount. A task that never settles holds the queue indefinitely; later waiters can time out but do not preempt the holder. activeCount includes both running and waiting calls, rather than counting only holders.

A timed-out waiter resolves its own node, but that node is still chained behind the earlier holder. Later callers therefore cannot use its timeout as a hole through an active holder. When the holder eventually releases, resolved timed-out nodes drain and later calls can acquire normally. There is no cancellation API, reentrant-owner token, task-duration watchdog or constructor timeout validation. Reentering the same mutex while awaiting the nested call waits behind itself until acquisition failure.

Evidence: complete mutex.ts, Mutex.runExclusive. This primitive serializes one JS context only; cross-context exclusion is a separate layer.

## LOCKHELP-002 — Named lock and Web Locks layer

withLock finds or creates a process-local Mutex per exact lockName. After acquiring that local queue, it resolves navigator.locks safely. If a callable request exists, request Web Lock named `1click:<lockName>` with an AbortController signal. The helper starts an abort timer(default10seconds), awaits the API's returned promise and clears the timer in finally. It does **not** independently race that promise against a rejection: an implementation that ignores the signal can remain pending. There is no fallback/retry after a present Web Locks API rejects, and a task error never causes the callback to run again under another mechanism.

setWebLocksTimeout accepts a positive finite override per exact name; undefined deletes it. get returns override or10,000. It affects the **second-stage** Web Locks/IndexedDB acquisition, not the named Mutex's fixed default local10second acquisition. Thus total waiting can include both stages; one timeout value is not a whole-operation bound. Search found no production setWebLocksTimeout call outside this owner; the configurable seam is exercised by tests and is not a user preference.

Only inside the granted callback does the helper increment heldTaskCounts(name), await task and decrement/delete the marker in finally. isLockHeld reports whether **any task in this context** currently holds that name; it is not an async-owner identity, cross-context query or proof the caller itself acquired it. The email-bag writer assertion checks this marker in nonproduction and compiles out in production; *Unlocked helpers remain a distinct sanctioned path.

### Exact canonical names

These identifiers coordinate otherwise independent owners; their spellings are part of the contract.

| LOCKS member            | Name                         |
| ----------------------- | ---------------------------- |
| ADDRESS_STORAGE         | address_storage_lock         |
| EMAILS_STORAGE          | emails_storage_lock          |
| ANALYTICS               | analytics_lock               |
| ACTIVITY_EVENTS         | activity_events_lock         |
| IDENTITIES              | identities_lock              |
| LOGIN_INFO              | login_info_lock              |
| SESSION_CREDENTIALS     | session_credentials_lock     |
| CUSTOM_INSTANCES        | custom_instances_lock        |
| AUTOFILL_FAILURE_COUNTS | autofill_failure_counts_lock |
| PROVIDER_HEALTH         | provider_health_lock         |
| SITE_PROFILES           | site_profiles_lock           |
| SEARCH_HISTORY          | search_history_lock          |
| FIELD_MAPS              | field_maps_lock              |
| ADDRESS_LIFECYCLE       | address_lifecycle_lock       |
| IDENTITY_STICKY         | identity_sticky_lock         |
| MAILBOX_RULE_STATS      | mailbox_rule_stats_lock      |
| SMART_SETTINGS          | smart_settings_lock          |
| VAULT_UNLOCK_LOCKOUT    | vault_unlock_lockout         |
| GESTURE_TOKENS          | gesture_tokens_lock          |
| VAULT_ACTIVITY          | vault_activity_lock          |
| SYNC_MIRRORING          | _sync_mirroring_lock         |

LockName also accepts other strings. Named mutexes remain registered for the module lifetime; there is no production eviction or TTL. heldTaskCounts removes completed names; timeout overrides live until explicitly removed. PERSISTENT_LOCK_TTL_MS=30,000 belongs to interrupted session guards, **not** mutex ownership. __clearMutexRegistryForTests clears only the registry, not existing holder tasks, session data, held markers or overrides; separate hooks clear overrides/close the cached IDB connection. Test reset is not production cancellation.

Evidence: mutex.ts, withLock/getWebLocks/requestWebLockWithTimeout/timeout setters/held marker and hooks; storage/storage-keys.ts, assertEmailsStorageLockHeld. Lock ordering remains owned by [STATE-002](State-Management.md#state-002--locking-and-atomicity).

## LOCKHELP-003 — IndexedDB fallback and settlement

If Web Locks is unavailable, use IndexedDB database `1click-cross-context-locks`, version1. Cache its open promise. Upgrade creates one object store named `lock:<name>` for each canonical lock above and these additional names: archive_alarm_lock, archive_schedule_lock, site_rules_lock, mailbox_rules_lock, autofill_blocklist_lock, background_storage_write_lock, clipboard_purge_lock, email_labels_lock, latest_otp_lock, vault_rekey_lock, content_reload_required_tabs_lock. Duplicate activity/analytics names collapse in the Set. Also create stores lock:webmcp_action_cooldown_lock and lock:**unknown_lock**.

Any name starting webmcp_ and ending _cooldown_lock maps to the shared WebMCP store. Other known names use their own store; every unknown string shares **unknown_lock**. This preserves exclusion for the same unknown name but also serializes different unknown names. Nesting two differently named unknown locks can therefore contend on the same fallback store even though their local Mutex names differ. Do not promise arbitrary nested independent locks on this path.

Missing IndexedDB rejects without invoking task. Open success installs versionchange→close connection/clear cached promise. Asynchronous open error clears cache and rejects. There is no onblocked handler or timeout around the initial awaited database open. A synchronous indexedDB.open throw rejects the newly constructed promise; the executor's cache-clear assignment occurs before the outer promise assignment, so that rejected promise can remain cached. This exact ordering is not covered by the reviewed fake-IDB tests.

requestIndexedDbLock opens a readwrite transaction for its mapped store and issues get('**keepalive**'). The acquisition timer starts **after** database open and transaction/store creation. First successful get starts the callback once, clears acquisition timer and starts repeated get requests to keep the transaction active. After callback success/failure, stop queuing keepalives. Return only after **both** callback settlement and transaction completion/abort settlement. Callback failure takes precedence over transaction error, which takes precedence over callback value. A transaction that completes before callback acquisition rejects. Request/transaction errors are recorded and handlers settle the operation according to that two-part rule.

Acquisition timeout records an error and aborts only if callback has not started; browser transaction events settle the promise. The abort call's exception is swallowed. There is no explicit task abort signal or rollback of external writes. If a transaction aborts after callback started, the callback still runs to settlement; eventual rejection does not undo its side effects. Keepalive failure does not forcibly cancel callback. Unexpected synchronous request/setup errors are not a uniformly timer-cleaned acquisition path. Native IDB transaction exclusion/keepalive behavior and worker termination need separate browser tests; the in-process fake is not that proof.

Evidence: complete mutex.ts, fallbackLockStoreName/openFallbackLockDatabase/requestIndexedDbLock. The fallback stores hold coordination transactions, not application records or a persistent “locked” flag.

## WRITEHELP-001 — Failure classification and quota probing

classifyStorageWriteError reads string name/message and numeric code from the supplied value; it does not unwrap causes or interpret a bare string as its message. Lowercase message checks in order:

1. `/per[_\s-]?item/`→permanent, even without another quota token.
2. “extension context invalidated”, “context invalidated” or “message port closed”→permanent.
3. name QuotaExceededError or code22→quota.
4. message containing quota→quota.
5. Anything else, including null or plain strings→transient.

Permanent means replaying the **same payload** stops immediately. Quota here means total-space failure may improve after other cleanup, so it is retryable. The separate isQuotaStorageError answers whether cleanup might help: inspect at most5truthy chain nodes for name/code/message quota; follow originalError??cause. It includes per-item quota and can see through StorageWriteError. A nonnull originalError hides a separate cause; cycles stop only at the5node bound. No tree-wide cause search is implied.

Evidence: complete storage-write.ts, classifyStorageWriteError/isQuotaStorageError. Callers still own payload shrinking and user feedback.

## WRITEHELP-002 — Retry engine, timing and errors

writeWithRetry computes Object.keys(items), returning immediately for an empty payload. removeWithRetry wraps a string as one-key array, skips empty arrays and uses the same engine. Removal preserves the writer's StorageWriteError/translation key; there is no separate remove-error class. Each operation resolves its area once, then replays the same payload/list reference; it does not clone, reread, merge, validate schema, acquire a lock, clear quota or recompute user intent.

Default policy:4attempts including initial, base50ms, nominal maxDelay400ms, total scheduled sleep budget400ms, jitterRatio0.25. Attempt numbering is1-based. On failure classify; stop for permanent or when attempt count reached. Otherwise compute remainingBudget=totalBudget−alreadyScheduled. If<=0, stop early even when attempt count remains.

For retry after attempt a, nominalStep=min(maxDelay,base×2^(a−1)); jitterMultiplier=1−ratio+random()×ratio×2; proposed=max(1,round(nominalStep×multiplier)); actual=min(proposed,remainingBudget). Add actual to budget, synchronously call onRetry with attempt/allowed attempts/delay/kind/keys/raw error, then await sleep. There is no sleep after the last allowed attempt. The nominal maxDelay caps **before jitter**, so it is not generally a hard per-step cap after jitter; total budget supplies an additional clamp. Default midpoint randomness yields50/100/200ms; maximum randomness gives63/125/212ms after the budget clamp, preserving all4attempts.

This is a scheduled-sleep budget, **not** a maximum lock-hold or elapsed duration. Storage operations, logging, hooks and timer lateness can take arbitrary additional time. A pending operation is not timed out. If an onRetry callback throws or sleep rejects, that exception escapes directly rather than being wrapped by the final StorageWriteError path. The helper does not catch those seams as storage failures.

After ordinary exhaustion/permanent/budget stop, log warning with keys, attempts actually made, classification, scheduledDelayMs and last error message; throw StorageWriteError containing key joined with comma+space, attempts/kind/keys context and Error-converted original failure. Error code STORAGE_WRITE_FAILED, severity HIGH, translation errors.storageWriteFailed. Non-Error failure converts through String. No secret payload values are intentionally put into this context, but key names and original error prose are included.

Options are typed but not runtime-range validated. For example attempts0/NaN makes zero transport attempts then throws with undefined converted as original error; fractional positive attempts are controlled by the numeric loop rather than integer normalization. A zero total budget permits one initial attempt but no retry. random is assumed sensible rather than clamped0–1; negative/nonfinite/custom option behavior is not normalized into the default policy. Do not claim all injected policies retain the default finite bound.

Evidence: complete storage-write.ts, retryStorageOp/nextDelayMs/writeWithRetry/removeWithRetry; errors.ts, StorageWriteError.

## WRITEHELP-003 — Area resolution and injected receivers

resolveLocalArea reads the imported wxt/browser storage.local at **call time**, preferring a truthy module area, then falls back to globalThis.browser.storage.local. It does not verify that each required method is callable. Removal follows the same precedence. No available area leads to failure on invocation, normally classified/retried as transient, rather than an explicit unavailable result. Empty payload skips resolution entirely.

areaOf(ext) and removeAreaOf(ext) capture the supplied area's method and bind invocation with the original ext.storage.local receiver; native methods must not lose that receiver. Missing/falsy method returns empty options, which means downstream **default-area fallback**, not “read-only, refuse write.” Callers requiring isolation must guard absent methods before using these adapters. A truthy nonfunction is not runtime validated. Option area overrides default resolution completely. These helpers do not route every arbitrary caller's reads automatically; read/write/remove halves must all use the intended area.

Evidence: complete storage-write.ts, resolveLocalArea/resolveLocalRemoveArea/areaOf/removeAreaOf. Current tests install module and global fake to the same area in several suites; those fixtures cannot independently prove which precedence won.

## READHELP-001 — Shared promise, TTL and invalidation

InFlightCoalescer is not a mutex: same-key callers receive the same promise instead of executing serially. On cache hit, call onReuse synchronously if present and return stored promise. On miss, invoke task **synchronously**, attach finally and store resulting promise before its asynchronous continuations. Completion, including rejection, schedules an eviction timer for ttlMs **after settlement**. Timer deletes only when the currently mapped promise is the same promise, so an older timer cannot delete a replacement. TTL is callback-based, not an expiresAt comparison in has/run; delayed timers can retain entries beyond nominal wall-clock TTL.

delete(key)/clear remove future sharing, not already running tasks or pending timers. Existing sharers still receive their original result/rejection; a new caller can start a second overlapping task after invalidation. has includes in-flight and retained entries; keys returns a new array snapshot. There is no capacity/LRU limit or in-flight timeout, so a task that never settles remains until explicit invalidation or context death. Promise values are not cloned/frozen by the primitive.

Synchronous task throws happen before an entry is installed and are not retained failures. A non-Promise return has no valid finally method. onReuse can throw instead of returning the retained promise. Same-key synchronous reentry from task before installation is not protected. These differ from the normal async rejection-sharing contract. Constructor TTL and callbacks have no runtime normalization/exception isolation.

TtlReadCache adds encodeKey(input), optional onRun/onReuse and invalidate(input)/invalidateAll()/invalidateWhere(predicate). The same encoder drives read/has/exact invalidation. Predicate scans a snapshot of live encoded keys; mutation does not cancel sharers. onRun executes only on a cache miss before task, including misses after retained failures expire. Encoder/onRun exceptions can escape synchronously; they are not guaranteed telemetry-only failures. Runtime's actual telemetry wrappers detach imports and swallow import/mark rejection. Context restart empties all entries; no persistence/replication exists here.

Evidence: complete mutex.ts, InFlightCoalescer/TtlReadCache. [STATE-004](State-Management.md#state-004--read-coalescing-and-ui-mirrors) covers UI mirrors separately.

## READHELP-002 — Runtime cache families and key encoding

Runtime caches all use the shared primitive but remain distinct instances. Their TTL starts after underlying task settlement. Key prefixes do not by themselves authorize a request.

| Handler family        | Retained TTL | Actual encoded key                                                     | Invalidations                                                                                 |
| --------------------- | ------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Smart settings        | 1,000ms      | settings                                                               | Local smartAutofillSettings change                                                            |
| Wizard session        | 500ms        | session\|rawDomain\|tabId-or-empty                                     | Successful handler upsert/advance exact input; clear tab-specific or all for tabless caller   |
| Active metadata       | 250ms        | JSON serialization of [host,rejectedDomains]                           | Local activeAddressId/addresses; changed exclusion input yields another key                   |
| Field map             | 1,000ms      | map\|rawDomain                                                         | Handler hit/override exact raw domain; local siteFieldMaps_v1 change all                      |
| Raw storage           | 250ms        | ext/content prefix plus sorted unique requested keys joined with comma | Written/changed keys intersect parsed requested keys                                          |
| Selected provider     | 250ms        | provider                                                               | Local selectedProvider change                                                                 |
| Provider display name | 1,000ms      | providerName\|providerId                                               | Local providerConfigOverrides change all                                                      |
| Replay preference     | 500ms        | replay\|normalizeDomain(domain)                                        | Handler recorded outcome normalized domain; local siteProfiles all                            |
| Inbox check           | 3,000ms      | addressId\|JSON.stringify(filters), or empty suffix when undefined     | Separate explicit test clear; no general write invalidation supplied in this cache definition |

For active metadata, UI extension sender host is empty; content derives exact document host and loads rejected domains before the cached task. This contradicts an older adjacent “one global key” comment. Field map uses raw domain even though the delegated repository normalizes; casing can split cache entries, and direct exact raw-key invalidation differs from full-map storage-change invalidation. Replay normalizes its key, including write-through. Null/undefined wizard tab IDs intentionally share the empty suffix; tab0 is distinct. Inbox filter JSON preserves property insertion order; semantically similar object orders need not share, while undefined versus{} also differ. Serialization failure is not repaired by the encoder.

Raw-storage encoding normalizes only the cache key; its underlying read receives the first caller's original requested array. Comma/pipe delimiters are not escaped. For arbitrary extension-owned key names, ['a,b'] and ['a','b'] collide, and comma-splitting invalidation cannot faithfully recover literal comma keys. Content allowlists restrict normal content keys; this encoding is not a generic collision-free storage-key representation. No cross-user/process persistent cache exists.

Evidence: runtime/message-handler.ts, cache constants/factory/key functions/definitions and each referenced handler. These are targeted caller reads, not a claim that this large file was reread entirely. [API contracts](API-Specification.md) and [intelligence](Intelligence-Algorithms.md) own the underlying task results.

## READHELP-003 — Authorization, write-through and listener boundaries

getStorageViaBg validates request shape, readable-content-key allowlist and individual latestOtp opt-in **before** invoking shared cache. Sender class is part of cache key so internal/unredacted and content/redacted data are never intentionally shared. Redaction occurs inside the cached task. After sharing, create fresh outer object; content address exclusions are loaded per exact site, addresses filtered into another array and activeAddressId repaired only when exclusions exist and the retained selection is no longer present. This per-site projection is outside the shared task, so sites can share base redacted reads without sharing exclusion results. The cache itself does not deep-copy nested values; actual messaging transport is outside the primitive contract.

setStorageViaBg invalidates intersecting requested keys after its locked write completes; failure before completion does not run that explicit invalidation. The module also installs a local storage-change listener at import for external writers. It clears the family sets listed above and intersects all changed keys with raw-read key suffixes. Session/sync changes are ignored. Repeated installReadInvalidation calls add listeners again: no singleton flag/remove handle exists in this exported installer. Normal import occurs once per worker module lifetime; tests deliberately call installer again against their fake. Do not call the installer itself idempotent merely because module imports are cached.

Wizard session storage events do not invalidate wizardSessionCoalescer through this local listener; writes are intended to invalidate through handlers. Direct session writes rely on TTL. __clearReadCoalescersForTests clears the eight read-cache instances, not the separate inbox-check coalescer or pending tasks/timers. Most storage-change invalidations rely on browser delivery after commit and do not supply a cross-message transaction or cancel previously shared responses. These helpers reduce duplicate underlying work; they do not eliminate the incoming runtime message round trips themselves.

Evidence: message-handler.ts, getStorageViaBg/setStorageViaBg/installReadInvalidation/reset helpers and wizard/map/replay handlers. Full permission/redaction field contracts remain in [Security](Security-Specification.md).

## READHELP-004 — Recorded hit/run statistics

coalescerFamilyOf returns text before first pipe, or whole key if none. aggregateCoalescerStats ignores every mark except bg.readCoalesced and bg.readRun; missing/nonstring meta.key uses '(unknown)', while empty string remains an empty family. Count hits/runs per family and compute hits/(hits+runs). Sort descending runs, then descending hits, then lexical family using `<`, with no locale collation. Empty input yields[]. Do not count bg.inboxCheckCoalesced: its miss counterpart is absent and mixing it into read rates would misstate the denominator.

Rates describe only the supplied recorded marks; missing/filtered/capped or asynchronously delivered telemetry is not a lifetime request counter or latency measurement. Active metadata currently emits its JSON key rather than an active-meta prefix; absent pipe, the whole JSON string becomes family. Old comments describing every key as a short named prefix are therefore broader than the implementation. No sorting, normalization or grouping by semantic cache identity happens beyond first-pipe splitting.

Evidence: complete perf/coalescer-stats.ts and runtime perfMarkReadCache wrappers. [Content support/telemetry](Content-Support-and-Telemetry.md) owns mark retention/reporting.

## RMWHELP-001 — Additional whole-key/parser precision

Complete rmw.ts confirms the [STATE-010](State-Management.md#state-010--whole-key-queues-and-read-state-acknowledgement) queue contract. Additional reconstruction details: parseStringList retains only string entries, preserving duplicates/empty/whitespace/casing. parseBooleanRecord/parseStringRecord reject arrays/nonobjects and keep only appropriately typed own enumerable values; parseNumberRecord additionally requires finite numbers. No key normalization or prototype-free map is supplied. Parser/updater exceptions reject that queue link; defaults/access hooks are caller-owned rather than proof of schema validity.

toggleDomainListItem lowercases comparison only, removes every case variant, and on add appends the supplied original spelling at the end. It does not trim or normalize host syntax; removing a missing key still returns a filtered new array. The subsequent duplicate check on that already-filtered list does not preserve old casing/order. mergePrefUpdate spreads defaults→current→patch shallowly; explicit undefined can overwrite a default, and nested objects are replaced rather than recursively merged. updateStoredObject resolves its area at execution time and returns updater intent after writer success, not necessarily the writer's normalized representation. None of these helpers upgrades same-context serialization into a cross-context transaction.

Evidence: complete storage/rmw.ts; read/write callers remain in the state/record owners. This pass does not claim a newly executed parser/queue test suite.

## Acceptance scenarios

Authored specifications only; source-confirmed surprising outcomes are preserved for faithful reconstruction, not silently redefined as improved behavior.

| Test ID          | Requirement      | Preconditions and steps                                                                                               | Expected result / boundary                                                                                                                             |
| ---------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-PRIMITIVE-001 | LOCKHELP-001     | Hold A; B/C time out behind it; release A and request D                                                               | B/C never enter; no bypass; D later succeeds; activeCount includes waiting then returns0                                                               |
| AC-PRIMITIVE-002 | LOCKHELP-001/002 | Long granted task, local contention and per-name timeout override                                                     | Acquisition timer is not execution bound; local wait remains default10s; override affects second stage only                                            |
| AC-PRIMITIVE-003 | LOCKHELP-002     | Web Locks absent/present-rejecting; task throws after grant                                                           | Use IDB only when Web Locks absent; present rejection/task failure propagates once; no unlocked retry                                                  |
| AC-PRIMITIVE-004 | LOCKHELP-002/003 | Query held marker outside owner; two unknown nested names; clear test registry                                        | Marker context-wide only; IDB names can collide; registry reset does not cancel holder or clear all other state                                        |
| AC-PRIMITIVE-005 | LOCKHELP-003     | IDB acquisition then async success/failure and transaction completion/abort                                           | Wait both settlement parts; callback error priority; never replay callback; no rollback/cancellation on late abort                                     |
| AC-PRIMITIVE-006 | LOCKHELP-003     | Missing IDB, blocked open, synchronous open throw and queued acquisition timeout                                      | Missing rejects before callback; database-open wait unbounded; synchronous rejection can remain cached; acquisition timeout aborts pending transaction |
| AC-PRIMITIVE-007 | WRITEHELP-001    | Bare string quota, named/code22 quota, per-item, invalid context and wrapped quota                                    | Bare string transient; named/code quota; per-item/context permanent; five-node quota probe unwraps selected chain                                      |
| AC-PRIMITIVE-008 | WRITEHELP-002    | Four transient failures with random0.5 then1                                                                          | Default attempts4; sleeps50/100/200 then63/125/212; sum≤400ms; exhaustion retains classification/keys/cause                                            |
| AC-PRIMITIVE-009 | WRITEHELP-002    | Permanent, empty payload/list, custom300ms budget and slow pending transport                                          | Permanent one/no sleep; empty zero/no area resolve; budget can stop early; no elapsed transport deadline                                               |
| AC-PRIMITIVE-010 | WRITEHELP-002    | onRetry throws, sleep rejects or attempts0                                                                            | Hook/sleep exception escapes without guaranteed wrapper; zero attempts throws without transport; custom inputs not normalized                          |
| AC-PRIMITIVE-011 | WRITEHELP-003    | Differing module/global areas; native receiver-sensitive injected area; absent injected method                        | Module area wins; original receiver bound; absent method adapter falls back unless caller guards                                                       |
| AC-PRIMITIVE-012 | READHELP-001     | Share pending/success/rejection, expire TTL, invalidate while in flight                                               | Same promise for existing entry including rejected; TTL after settlement; invalidation starts fresh without canceling old sharers                      |
| AC-PRIMITIVE-013 | READHELP-001     | Let stale timer actually fire after replacement; never-settling task; delayed timer                                   | Old timer cannot evict replacement; pending entry not TTL-timed out; retention can exceed nominal time until callback runs                             |
| AC-PRIMITIVE-014 | READHELP-001     | Synchronous task/encoder/hook throw or same-key synchronous reentry                                                   | No general error isolation; synchronous task failure not retained; no installed-entry protection before task returns                                   |
| AC-PRIMITIVE-015 | READHELP-002     | Vary wizard tab, raw map domain casing, normalized replay casing, active-site rejection inputs and inbox filter order | Encode with actual family rules; isolation/sharing differs; active metadata not one global key; JSON property order can split inbox cache              |
| AC-PRIMITIVE-016 | READHELP-002/003 | Privileged arbitrary key containing comma versus two separate keys; invalidate literal comma key                      | Encoding collision and split-invalidation limitation retained; normal content allowlist is separate boundary                                           |
| AC-PRIMITIVE-017 | READHELP-003     | Denied/opted-in latestOtp and identical extension/content reads on two exact-host policies                            | Individual gate precedes cache; audience-separated base reads; exclusions applied per caller after sharing                                             |
| AC-PRIMITIVE-018 | READHELP-003     | Write intersecting keys, unrelated changes, session wizard mutation, repeat installer/reset                           | Precise local/raw invalidation; session ignored; repeated install adds listener; reset does not cancel tasks or clear inbox cache                      |
| AC-PRIMITIVE-019 | READHELP-004     | 2hits/1run, missing/empty/JSON key, unrelated inbox mark and equal run burdens                                        | Rate2/3; exact family extraction; inbox mark ignored; sort runs→hits→lexical; no lifetime/latency claim                                                |
| AC-PRIMITIVE-020 | RMWHELP-001      | Parse corrupt/list duplicate values; add casing variant with whitespace; shallow patch undefined                      | Type-only parser retention; finite number map; append supplied spelling after removing case variants; no trim/deep merge/cross-context lock            |

## Assertion-review boundary

The six full test files are mutex.test.ts, mutex-coalescer.test.ts, storage-write-retry.test.ts, storage-write-wiring.test.ts, runtime/read-coalescer.test.ts and perf/coalescer-stats.test.ts. [Testing Specification](../04-engineering/Testing-Specification.md) maps their actual assertions and missing evidence. Pure helper review and in-memory browser fakes do not verify native locks, IDB lifecycle, every caller's locking discipline, arbitrary keys, production transport serialization, callback failure hooks or cross-browser performance. Those remain explicit reconstruction/testing gaps.
