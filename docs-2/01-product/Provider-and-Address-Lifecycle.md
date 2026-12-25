# Provider and address lifecycle

**Status:** IMPLEMENTED except where explicitly qualified. This specification describes active behavior, including differences between manual and automatic renewal. An address is a provider mailbox session, not merely an email string. Preserve its native ID, provider, token, instance URL, and selected display alias independently.

## FEAT-001 — Provider registry

The bundled product offers two provider families. The ordered declarative configuration is supplied in [`providers.json`](../03-architecture/configuration/providers.json), with its structural schema in [`providers.schema.json`](../03-architecture/configuration/providers.schema.json). These are reconstruction inputs, not illustrative examples.

| Provider ID | Display name   | Endpoint                                 | Authentication                                            | Lifetime      | Renewable                                       | Custom local part |
| ----------- | -------------- | ---------------------------------------- | --------------------------------------------------------- | ------------- | ----------------------------------------------- | ----------------- |
| `guerrilla` | Guerrilla Mail | `https://api.guerrillamail.com/ajax.php` | Browser cookie `PHPSESSID`; returned `sid_token` retained | 3,600,000 ms  | Yes, operation `setEmailUser`, label auto-renew | Yes               |
| `burner`    | Burner.kiwi    | Instance base URL                        | `X-Burner-Key` header, raw opaque token                   | 86,400,000 ms | No                                              | No                |

Burner bundled instances are Alphac (`https://alphac.qzz.io/api/v2`), Raceco (`https://raceco.dpdns.org/api/v2`), and Burner.kiwi (`https://burner.kiwi/api/v2`). The version segment is **v2**. No external service availability is implied by inclusion in the registry.

Guerrilla aliases, in configuration order: `guerrillamail.com`, `sharklasers.com`, `guerrillamail.info`, `grr.la`, `guerrillamail.biz`, `guerrillamail.de`, `guerrillamail.net`, `guerrillamail.org`, `guerrillamailblock.com`, `pokemail.net`, `spam4.me`.

### Registry rules

- **RULE-001:** The first bundled real provider is the default (`guerrilla`). A synthetic `demo` configuration exists separately and is excluded from real provider pickers and editable exports.
- **RULE-002:** Invalid bundled configurations fail initialization. A missing provider ID raises a typed provider-not-found error; an old comment claiming an unknown ID silently becomes Demo is not the active behavior.
- **RULE-003:** A user override replaces the real provider registry as a whole. It must be nonempty, contain unique IDs, and pass provider validation. Validate before persisting; replace the runtime map only after persistence succeeds. Reset removes the override and restores the bundled registry. Keep the synthetic Demo entry after either operation.
- **RULE-004:** Provider-dependent background operations await initialization of stored overrides. Failure to load overrides leaves bundled defaults available and resolves the readiness barrier.

Evidence: `src/config/providers.jsonc`; `src/utils/email/email-service.ts`: `asProviderArray`, `loadProviderConfig`, `validateOverrideList`, `applyProviderConfigArray`, `saveProviderOverridesToStorage`, `providerConfigsReady`.

## FEAT-002 — Address creation

### Preconditions and inputs

Inputs are optional provider ID, optional instance ID, optional custom local part, and optional site-rejected domain list. The creation helper first reads the selected provider and rejects a missing selection, even when an explicit provider argument was supplied. The active provider is the explicit argument when present, otherwise the selected one.

Creation requests share a process-local promise queue. A failed request must not poison the queue. Prepared onboarding work can be cancelled before it starts its queued operation.

### Creation sequence

1. If a nonblank custom local part is requested, check the current address list under the address lock before contacting the provider.
2. Resolve configuration and the instance pool. An explicitly pinned instance produces a one-entry pool and must exist. Otherwise use all enabled instances in shuffled order. A multi-instance provider with no enabled instance fails.
3. If every configured alias is forbidden for the destination site, fail with the site-email-unavailable validation result before creating an inbox.
4. Execute `createInbox` with fresh-session settings. For a pool, try instances sequentially until one succeeds; record provider health and, after fallback success, a `lastInstanceFailover` record containing requested display name, used display name, and time. This helper does not itself switch provider families.
5. If a custom local part was supplied and `setEmailUser` exists, call it with the new token. Prefer its returned address, ID/address, token, and timing data; otherwise use the constructed address and prior token. This call's current implementation does not forward the instance URL.
6. Use response ID when present; otherwise use the native returned address as ID. A permitted alternative alias can change the displayed address while retaining the native ID and token.
7. Require a nonempty address. An empty token is tolerated at creation; renewal can later reject missing authentication.
8. Derive timestamps and create the address record. `autoExtend` starts from global `autoRenew`, default **true**, even for a provider without renewal support. Initialize expiry notification flags false.
9. For normal creation, adopt the record through the locked commit below. For onboarding preparation, return the draft without adding it to address storage, analytics, polling, or onboarding completion.

### Duplicate rule

**RULE-005:** Comparison is case-insensitive and considers the same local part anywhere in the saved address list a collision, even across domains/providers. Exact full addresses also collide. A live collision produces `duplicate_live`; otherwise choose archived, then expired, then the first match and produce `duplicate_inactive`, with IDs and supported recovery hints. Recheck at the final commit; the pre-request check alone is insufficient.

### Adoption postconditions

Acquire address lock then email-storage lock. Re-read addresses and seen IDs; reject a duplicate; append the record; reset the case-insensitively resolved seen-ID entry; increment accounts-created analytics; persist addresses; set active address ID and `onboardingComplete=true`. Emit address-created activity after committing. Ask every open tab to ensure autofill is ready; individual tab-refresh failures are logged and do not undo creation.

**REQ-001:** Successful creation makes the new inbox the selected mailbox regardless of whether initiation came from UI or context menu.

**Failure:** Typed extension errors retain their classification. Other failures are logged, reflected in provider health where possible, and wrapped in an API failure. A remote inbox may have been allocated before a later local failure; creation is not a distributed rollback transaction.

Evidence: `src/entrypoints/background/address/address-manager.ts`: `createAddress`, `_createAddress`, `throwIfDuplicateUsername`, `adoptPreparedAddress`.

## FEAT-003 — Lifecycle vocabulary

Persist `accountStatus` as `active`, `archived`, or `deleted`. Expired is a **derived display state**, not a fourth persisted status. An expiry timestamp greater than zero and at or before now is expired; zero/absent expiry is treated as no expiry by liveness helpers.

| Predicate                | Definition                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------- |
| Deleted                  | Persisted status is deleted                                                         |
| Archived                 | Persisted status is archived and not deleted                                        |
| Live                     | Record exists, is neither archived nor deleted, and is not time-expired             |
| Expired but not archived | Not deleted, not archived, positive elapsed expiry                                  |
| Display precedence       | Missing/deleted → deleted; archived → archived; expired → expired; otherwise active |

Archive reasons are `manual`, `expired`, `auto-renew-failed`, `auto-extend-failed`, `scheduled`, or `import-policy`. Retain `archivedAt` and optional `unarchiveAfterRenewal`. Renewal uses the historical field name `autoExtend` for both auto-renew and auto-extend modes; the configured renewal label chooses the wording.

**PARTIALLY IMPLEMENTED provider metadata:** `expiry.lifetime` (`finite`/`never`/`unknown`), renewal mode, post-expiry support, and recovery window are declared for future providers. The current timing helper still computes from duration and response timestamp fields. Do not infer that `lifetime: never` alone disables expiry or that a recovery window is enforced by the scheduler.

Evidence: `src/utils/address/address-status.ts`; `src/utils/types.ts`: `Address`, `AddressStatus`; `src/utils/email/email-service.ts`: `ProviderConfig`; `src/utils/provider/provider-expiry.ts`.

## FEAT-004 — Expiry calculation and automatic renewal

### Timing

Response field names default to `created_at`, `expires_at`, and `ttl`, with configured overrides and camel-case/timestamp fallbacks. Positive numeric strings and numbers are accepted. Timestamp normalization handles seconds and milliseconds. A usable absolute expiry must exceed the creation base. TTL can represent an absolute timestamp or a relative duration using the helper's magnitude rules; otherwise use configured duration or one hour. A renewal explicitly resets the creation base to the current time so an old creation timestamp cannot make the renewed lease immediately expire.

The automatic lead window is the greater of the user lead-time floor and measured network latency plus buffer. Default user floor is **one minute**; the helper's provider-only fallback floor is five minutes. Default buffer is **25%**. Use the address's valid measured latency, otherwise the most recently renewed sibling on the same provider **and instance**. The settings UI constrains the user lead time separately; the helper accepts any positive numeric value.

### Automatic state machine

```mermaid
stateDiagram-v2
    Live --> Renewing: renewal enabled and lead window reached
    Live --> AutoArchived: expired, archive preference
    Live --> Removed: expired, permanent-delete preference
    Renewing --> Live: provider succeeds
    Renewing --> RetryWait: failure, retry policy, lease still valid
    Renewing --> AutoArchivedRetry: failure and expired or archive policy
    RetryWait --> Renewing: retry deadline
    AutoArchivedRetry --> Renewing: retry deadline
    AutoArchivedRetry --> Live: successful renewal and no intervening manual archive
    Live --> ManualArchived: user archive (renewal disabled)
    ManualArchived --> Renewing: user enables renewal and request becomes due
    Renewing --> ManualArchived: success, user chose keep archived
```

The checker has a process-local reentrancy guard. Deleted records are skipped. Archived records with renewal disabled are dormant; nonmanual auto-archives can still receive a previously suppressed expiry notification when notifications are enabled again.

For enabled renewal, require a declared renewable capability **and a renewal operation**. Capability without an operation does not extend a timestamp. Near expiry, unsupported renewal produces a warning; after expiry it notifies without pretending the lease renewed.

Before making a provider request, re-read the address under the lock. Skip a record that disappeared, became deleted, disabled renewal, or changed archive generation. Persist a short-lived `renewalInProgressAt` marker. Require token or sidToken, use the current local part, and forward the mailbox's original instance URL.

On success: retain a nonblank returned token, otherwise captured cookie, otherwise existing token; set future expiry; clear per-cycle notice flags; increment renewal count; record latency and last-renewal time; clear failure count and backoff. Routine success is silent; recovery from a prior failure streak sends a renewed notification. Add auto-extend activity.

**RULE-006 — Retry:** Failure count starts at one when the previous failure is absent or more than ten minutes old; otherwise increment. Delay is `min(60,000 × 2^(count−1), 1,800,000)` ms. Keep `lastFailureAt` and `nextRetryAt`. Global policy defaults to `retry`; `archive` archives after the first failure, even before the lease expires. Under retry policy, expiration also archives the failed mailbox while retaining enabled renewal and retry metadata.

On a failure before expiry, show one expiring-soon notice per failure streak. After expiry, send the expired notice once. A retry deadline spaces network requests but must not postpone an expiry notice. A policy change to archive triggers a check immediately.

### Archive race rule

**RULE-007:** Apply asynchronous patches against a fresh address list. If `archivedAt` or the renewal setting changed during network work, discard stale failure/expiry patches. A successful remote renewal still saves the new lease and token, but must preserve an intervening archive. Automatically reactivate an archived address only when renewal remains enabled, the archive generation is unchanged, and the reason is nonmanual or `unarchiveAfterRenewal=true`. Restore saved mail before reactivation. Remove archive metadata on reactivation. Clean only the progress marker owned by the completed attempt.

### Expiry without renewal

Default `expiryAction=archive`. Mark archived with reason expired and a monotonic archive timestamp; move stored mail to saved/offline history. If preference is delete, use the same permanent-delete lifecycle as an explicit user delete. If deletion fails, archive instead. Failure to read the preference also falls back to archive. Notifications use one browser card ID per address so warning/recovery/expiry replace one another. Notice flags are set only when a notice is shown, allowing later backfill.

When archived-address capacity is exceeded (`0` means unlimited), move oldest archived records by creation time to a recoverable overflow list. Preserve encrypted raw credentials in overflow; do not store decrypted tokens there. This is address-list overflow, distinct from per-message retention.

Evidence: `src/entrypoints/background/address/expiry-manager.ts`: `checkAddressExpiry`; `renewal-retry.ts`: `getRenewalFailureUpdates`; `provider-expiry.ts`: `deriveAddressTiming`, `effectivePreExpiryWindowMs`.

## FEAT-005 — Manual archive, restore, delete, and renewal

Batch inputs are deduplicated string IDs. Return one outcome per resolved request ID in request order; missing records produce isolated not-found failures. An empty request returns an empty result list.

| Operation               | Active implementation                                                                                                                                                                                                                                                                                                 |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Archive                 | Read encrypted raw records under address lock; set archived, reason manual, monotonic archivedAt; set renewal false and clear disposition; atomically commit address state with archived mail through the email helper                                                                                                |
| Unarchive               | Restore archived email bags to live bags, clear archive reason/time/disposition, persist active; this background helper itself does not reject an expired/nonrenewable address                                                                                                                                        |
| Renew batch             | Hold address lock for the batch; provider requests use concurrency three; reject missing capability/operation or missing token per address; on success restore saved mail, persist active, clear archive reason/time, save token/lease/counters; failure bookkeeping joins retry lane only when autoExtend is enabled |
| Permanent delete        | Best-effort provider forget operation where declared, concurrency three; local deletion continues when remote forget fails. Remove address, live and saved bags, bag index/metadata, read/label/star/seen/timestamp state; clear/recompute latest OTP; best-effort remove intelligence references                     |
| Delete preserving email | Remove address but move stored mail into saved history rather than purge both maps; clean related session bookkeeping                                                                                                                                                                                                 |

**Important distinction:** A direct batch/manual renewal currently reactivates on success. The automatic checker honors the manual archive disposition. Do not silently unify these paths in a reconstruction. The single-address runtime handler and settings prompt must be considered alongside this contract; their full reconciliation remains a documentation review item until those call paths are inspected.

Toggling renewal re-reads the record under lock, flips the stored value, and clears retry history in either direction. For a manually archived record being enabled, store whether the caller chose unarchive or keep archived. Reload while preserving selection and computed UI fields. Enabling on a renewable address already expired or within **ten minutes** calls the single-address renewal handler immediately, showing progress then success/warning. This ten-minute UI trigger is separate from the configurable automatic lead window.

Global apply-to-all updates every nondeleted record whose setting differs, including archived records, and clears their retry metadata. It does not itself collect a per-record manual-archive disposition.

Evidence: `address-manager.ts`: `deleteAddresses`, `archiveAddresses`, `unarchiveAddresses`, `renewAddresses`; `src/features/address/address-management.ts`: `toggleAutoExtend`, `applyAutoRenewToAll`; `address-lifecycle.ts`: `removeSingleAddress`.

## FEAT-006 — Fetching and offline continuity

An archived, deleted, or expired address is read from live plus archived local bags without a provider fetch. Mark messages local-only with a retained first-local timestamp and apply the same filters as live mailboxes.

A live mailbox fetch always retrieves unfiltered provider messages. UI filters apply after merging. On a network-class fetch failure, record mailbox-refresh failure and return filtered cached mail. Other provider errors retain their typed classification and reach the caller. Store refresh failure only when kind/key changes; a successful fetch clears it.

Merge by mailbox-scoped message identity. Ignore stored records clearly owned by another inbox, stamp API results to the requested inbox, prefer current API content, sort descending by received time. A stored message absent from the provider response becomes local-only. Independent provider message retention can also make it local-only even when the server still returns it. Guerrilla message retention is one hour, independent of renewed inbox lifetime. Leftover archived bags are restored before merge when possible. Persist changed local-only flags under the email lock after rechecking that the address still exists; a late fetch must not resurrect a deleted mailbox.

Evidence: `address-manager.ts`: `checkNewEmails`, `isRetentionExpired`; provider configuration `emailFetching`, `expiry.messageRetentionDuration`. Detailed message ingestion and detection are specified separately after their consumers are reviewed.

## FEAT-007 — Background deadlines

### Polling

`checkEmails` is a shared **one-shot** alarm. Refresh interval zero disables automatic polling. Interval updates reject values outside zero–3,600,000 ms; positive values normalize to at least 10,000 ms. Recompute from the stored base deadline and eligible retry deadlines; no live inbox clears the alarm.

At a normal deadline, check eligible live addresses; at a retry-only wake, check only retries due. Selected address goes first, then previous/next neighbors expanding outward in stored order. Await the first candidate alone, then process remaining candidates in batches of three. Isolate failures. Failed polling retries use a different backoff from renewal: `min(30,000 × 2^(count−1), 900,000)` ms. Persist per-address retry state; clear on success. Finally schedule the next deadline.

### Expiry

`expiry_scheduler` chooses the earliest actionable warning, pre-renew deadline, expiry, or renewal retry. Past-due events schedule at least one second ahead. A retry suppresses stale consumed deadlines but not future warning/expiry events that precede it. Coalesce reschedules within one second. Recompute after startup, relevant storage writes, and checks. Run an immediate startup pass and piggyback on email-check wakes. Clear the legacy periodic expiry alarm.

### Other deadlines

- `cleanupStoredEmails`: first delay five minutes, then every 360 minutes. Live retention uses configured days; saved retention is three times that. Also attempts promotional cleanup and quota hygiene.
- Site-rule archive scheduling is independent of polling. Due records become archived with reason scheduled and renewal disabled. Failed processing leaves schedules available for retry.
- `near_expiry_badge`: chain one-minute one-shots only while the selected/fallback inbox is within thirty minutes of expiry and renewal is off. Badge shows localized minutes, minimum one; otherwise show unread count. Badge countdown stops when irrelevant.

Evidence: `periodic-checks.ts`: `scheduleNextEmailPollingAlarm`, `updateRefreshAlarm`, `prioritizeAddresses`, alarm listener; `expiry-alarms.ts`: `computeNextExpiryEvent`; `address-manager.ts`: `ensureBadgeCountdownAlarm`; `background/index.ts`: `setupUnreadBadge`.

Exact scheduler supplement: [Polling and Expiry Scheduling](../03-architecture/Polling-and-Expiry-Scheduling.md) qualifies this overview with actual eligibility predicates, timer tolerance, input validation, stored-preference ownership, process-local concurrency and independent failure paths. In particular, renewal's ten-minute streak reset means a real sixteen-minute retry wait resets the next failure to count1; the thirty-minute formula cap must not be read as a guarantee of indefinitely increasing real retries. Existing tests are mapped separately from native/provider execution.

## FEAT-008 — Onboarding preparation and adoption

The first screen is a blocking welcome surface. Hold the centered 64 px public welcome icon and single-line title for 1,500 ms, then translate upward and fade over 420 ms with `cubic-bezier(0.2,0,0,1)`. The title/icon disappear without reserved space. Reduced motion skips the intro. Content is inert during the intro. Focus is trapped; first-page focus targets the surface rather than the language dropdown.

The revealed first page contains language selection, three feature cards, page dots/developer note, and Import Backup/Get Started actions. Import disconnects preparation before opening import. Page two has one comparison table: feature column plus one column per configured real provider. No provider is selected initially. Header radio selection is required before Create Address enables. Table rows are custom local part, renewal, expiry, multiple instances, alternate-domain count, and ping. Boolean support uses green tick/red cross plus localized accessible names. Table minimum width is `110 + providerCount × 106` px and scrolls horizontally when necessary. A ping failure distinguishes DNS/validation/unreadable/request outcomes. Creation disables selection/back, displays localized loading, and retains a retryable error if it fails. Queue product tour only after success.

**Preparation:** A trusted extension page opens the `onboarding-preparation` runtime port. Assign an owner UUID and ten-minute session lifetime. Begin queued drafts for real providers and their enabled instances; drafts live in `storage.session.onboardingPreparedDrafts`, not the saved address index. On request, adopt one unexpired draft for the chosen provider only while the session is active, there are no saved addresses, and Demo is off. If preparation has no successful result, normal creation remains available. Protect adopted/preexisting mailboxes from cleanup. Disconnect/expiry removes unused drafts and attempts provider forget only where supported; a provider without a deletion operation cannot be guaranteed to destroy the remote unused session. The cleanup alarm is `onboarding_preparation_cleanup`.

Evidence: `src/ui/blocks/overlays/Onboarding.svelte`; `src/entrypoints/background/address/onboarding-preparation.ts`; `src/features/onboarding/onboarding-actions.ts`.

## Acceptance cases

These are reconstruction acceptance specifications, not a claim of a fresh test run.

| Test ID     | Requirement/rule | Preconditions and steps                                                 | Expected result                                                                    |
| ----------- | ---------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| AC-LIFE-001 | REQ-001          | Create a valid inbox while another is selected                          | New address saved once, selected, onboarding complete; creation activity added     |
| AC-LIFE-002 | RULE-005         | Save `name@a.example`; request `NAME@b.example`                         | Duplicate result before adoption; no second saved local-part session               |
| AC-LIFE-003 | RULE-004         | Stored provider overrides load slowly; polling wakes                    | Provider-dependent operation waits for readiness and uses override                 |
| AC-LIFE-004 | RULE-006         | Renewable live inbox fails before expiry under retry policy             | Remains live, fail count one, retry in one minute, one warning                     |
| AC-LIFE-005 | RULE-006         | Same setup under archive policy                                         | Archived with renewal-failure reason; retry remains scheduled                      |
| AC-LIFE-006 | RULE-007         | Begin automatic renewal; manually archive before response               | Save returned token/lease but preserve manual archive and disabled renewal         |
| AC-LIFE-007 | RULE-007         | Auto-archived failure; renewal succeeds without intervening user change | Saved mail restored, inbox active, archive metadata cleared, recovery notice       |
| AC-LIFE-008 | FEAT-005         | Batch contains duplicate IDs and a vanished ID                          | One outcome per unique request ID in order; vanished ID fails independently        |
| AC-LIFE-009 | FEAT-006         | Live provider becomes unreachable; cached mail exists                   | Cached mail remains readable; visible failure state retained                       |
| AC-LIFE-010 | FEAT-007         | Automatic refresh disabled, site archive deadline arrives               | Site archive still runs; no email polling alarm                                    |
| AC-LIFE-011 | FEAT-008         | Open onboarding then close without creating                             | No draft added to saved addresses/analytics; cleanup protects preexisting sessions |
| AC-LIFE-012 | FEAT-008         | Open provider table without selection                                   | Create disabled; radio selection enables it; failure allows retry                  |
| AC-LIFE-013 | FEAT-007         | Active inbox plus seven others, one provider fails                      | Active fetched first; remaining bounded to three; other results persist            |
| AC-LIFE-014 | FEAT-004         | Notifications off across expiry, then on                                | Backfill eligible notice once; manual archive stays quiet                          |

## Known reconstruction cautions

The drag resolver checks providerSupportsRenew directly for archived-and-expired records, returning unarchive_and_renew when supported, otherwise unarchive. Ordinary canAutoRenew remains live-only and rejects archived/deleted records. This offers the existing renewal prompt; it does not establish provider success. External uptime, account acceptance, operating-system delivery and rendered geometry remain separately verified boundaries.
