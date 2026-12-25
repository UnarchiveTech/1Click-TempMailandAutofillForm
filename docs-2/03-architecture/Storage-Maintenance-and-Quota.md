# Storage maintenance, retention and quota guidance

Schema-2 continuation: [MAILREC-003–004](Per-Message-Mailbox-Migration.md) defines staged immutable records, quota fallback and reachability GC. When native key listing is supported, orphan inspection reads roots/index/metadata without loading message bodies. Unreachable staging records count as physical removals. Broad-read fallback on older storage APIs remains; retained-message policy and logical cleanup rules below are unchanged.

2026-10-24 update: age-based cleanup, its safe Bin default, custom durations and the independent Bin clock are superseded by [Mailbox cleanup](Mailbox-Labels-Scrolling-and-Cleanup.md). Existing quota/hygiene caps remain separate.

Status: **IMPLEMENTED** from complete reads of storage-hygiene.ts and storageMonitor.ts and targeted email-storage/storage-keys owners. Snapshot recovery was also reread in full; its separate contract is [Record Integrity and Recovery](Record-Integrity-and-Recovery.md#rdata-010--snapshot-capture-and-two-restore-contracts). This supplements [state management](State-Management.md), [retry primitives](Concurrency-and-Storage-Primitives.md) and [polling/cleanup scheduling](Polling-and-Expiry-Scheduling.md). Source describes current behavior, including limitations; no application code, real stored data, browser or tests were modified/executed.

## HYGIENE-001 — Pure caps and mail-bag priority

| Constant                          | Value / meaning                                                                                          |
| --------------------------------- | -------------------------------------------------------------------------------------------------------- |
| maxEmailsPerAddress               | 100 stored messages per logical inbox                                                                    |
| maxAddressBags                    | 80 stored address bags in selected output                                                                |
| maxFavicons                       | 120 per persisted favicon cache                                                                          |
| maxProfilePictureChars            | 683692 encoded characters: 4 × ceil((500 × 1024) / 3) + 1024 header allowance, shared with editor policy |
| storedEmailsSoftBudgetChars       | 4,000,000 JSON characters across stored and archived maps                                                |
| softBudgetFloorPerAddress         | 50 stored messages per bag                                                                               |
| archivedSoftBudgetFloorPerAddress | 10 archived messages per bag                                                                             |

trimEmailList returns original array unchanged when length<=max; it does **not sort** such a bag. When over, copy/sort descending `(received_at||0)` numerically then slice first max. It does not normalize seconds/milliseconds or prefer stored_at/archived_at, and max has no runtime integer/range check. The nonarray guard returns `emails||[]`; a truthy wrongly typed value is not repaired into an array by this helper alone.

pruneStoredEmailsMap maps each input entry to lowercased output address, array-shaped list or[], trimmed list and newest=`trimmed[0]?.received_at||0`. Under-cap unsorted lists therefore use their **first** message, not necessarily maximum receipt time, to rank bags. Session status tests original address against case-sensitive /^session_/. Active preference compares lowercased supplied active addresses; it does not trim. Sort session first, then active, then newest descending; stable ties preserve source enumeration order. Keep first80entries and assign each to output by lowercase address.

Session preference is not an exemption: more than80preferred bags can still be dropped. Duplicate case variants are not merged; if multiple selected entries collapse to one lowercase key, the **last assigned** list wins, potentially replacing an earlier/newer-ranked list. Output can therefore have fewer than80keys. No provider read, permanent remote delete, archive transfer, seen/read/star cleanup or user notification occurs in this pure helper.

Evidence: complete src/utils/storage/storage-hygiene.ts, STORAGE_CAPS/trimEmailList/pruneStoredEmailsMap. Runtime hygiene derives its active list from all current address records, including archived/deleted; “active” in this priority calculation means present in that array, not isLive.

## HYGIENE-002 — Soft budget and actual progress

applySoftEmailBudget computes `JSON.stringify({storedEmails,archivedEmails}).length`, including wrapper keys and encoded string contents. This is UTF-16 string length, **not UTF-8 bytes, decoded mail size or total browser storage usage**. Circular/nonserializable values can throw; the pure helper supplies no catch or input schema validation.

While above budget:

1. If any stored list has length>50, rebuild **all** stored entries, trimming each to max(50,floor(itsLength/2)); then recalculate. Bags already below that target stay unchanged. This is not largest-bag-first trimming.
2. Once no stored bag exceeds50, if any archived list exceeds10, rebuild all archived entries using max(10,floor(length/2)); recalculate.
3. Stop when both sets are at/below floors even if JSON still exceeds budget. Large bodies can keep output above4,000,000characters indefinitely without an error result.

Preserve original map references if no rebuilding occurs. trimmedStored/trimmedArchived report whether the corresponding map reference changed; they do not count removed messages or prove persistence. The helper mutates neither input map directly. Its typed list assumptions are broader than its Array.isArray check inside the rebuilding pass: the prior `.some(list=>list.length...)` is not a complete malformed-member guard. Budget parameter has no runtime range/finite normalization.

Evidence: complete storage-hygiene.ts, applySoftEmailBudget. Do not replace “soft” with a guaranteed quota ceiling in UI/help or reconstruction acceptance criteria.

## HYGIENE-003 — Favicon and avatar backstops

pruneFaviconCache returns the original cache object when count<=max. Otherwise sort entries descending numeric timestamp (typeof number accepted; missing/nonnumber→0), slice max and build a new object. It does not check timestamp freshness, finite value or image validity. Negative timestamps sort below missing0, and NaN can make comparator results nonordering; “missing always last” is true only for ordinary positive timestamps. Stable ties retain original order. This is a backstop over persisted favicon_success_cache and favicon_error_cache, not a network fetch or a proof the in-memory favicon owner has the same cap.

clampProfilePictureDataUrl returns null for falsy input or a string longer than the shared encoded-picture bound; otherwise it returns the supplied value. The editor uses the shared isProfilePictureTooLarge predicate after data-URL conversion and the shared 500 KiB byte bound before conversion. Maintenance applies the encoded bound directly. These length checks do not independently validate MIME, base64 syntax or image dimensions; the editor separately checks image/* MIME.

Evidence: complete storage-hygiene.ts and repository caller search. Favicon fetch/cache ownership remains in [image behavior](../02-interface/Favicon-and-Avatar-Behavior.md).

## HYGIENE-004 — Full pass ordering, locks and acknowledgement

runStorageHygiene initializes false flags and zero avatar/orphan counts. Its outer catch logs at debug level and returns accumulated `{emailsPruned,faviconsPruned,avatarsStripped}` rather than rejecting for ordinary pass errors.

| Ordered stage    | Behavior and boundary                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Initial snapshot | Read persisted success/error favicon caches and identities before email locks. Missing fields allowed; malformed values not universally normalized.                                                                                               |
| Orphan sweep     | Await removeOrphanedEmailStorageBags under that helper's email lock. Positive returned bag-key count sets emailsPruned. Separate catch logs debug and permits remaining work.                                                                     |
| Locked mail work | Acquire EMAILS_STORAGE, get logical maps, then read addresses. Build priority address strings from every current record. Prune stored map and compare output key count/array lengths against original; no deep equality/content/order comparison. |
| Budget           | Apply combined soft budget to pruned stored and current archived. Any rebuilt side sets emailsPruned and logical-change flag.                                                                                                                     |
| Mail write       | If logical-change flag or positive orphan count, await setLogicalEmailMapsUnlockedForLockedCaller under the same lock. The mail RMW lock covers this read through write; the earlier sweep is a separate acquisition.                             |
| Other patches    | From the initial cache/identity snapshot, cap favicon caches above120; null picture strings above the shared683692-character bound. No new identity/favicon lock or transaction is introduced by the limit repair                                 |
| Finish           | If patch nonempty, retry-write it; emit debug summary when patch/orphan/mail flag warrants. Outer failure can skip later stages but does not undo earlier writes or reset computed flags.                                                         |

Case-only output-key changes or same-length content replacements are not necessarily detected by the count/length check. If no other change triggers logical persistence, a normalized pure output is not automatically written. If later mail/budget/orphan work triggers a write, those projected values can be included. Return flags/count are computed outcomes, **not a transaction receipt**: a writer may have failed after flags changed, or an orphan sweep may already have committed before later failure. Conversely metadata-only orphan cleanup can commit while emailsPruned remains false.

Periodic cleanup invokes hygiene after retention and optional promotional purge; the precise360minute/initial5minute schedule is owned by [SCHEDULE-004](Polling-and-Expiry-Scheduling.md#schedule-004--independent-archive-and-cleanup-alarms). No user-facing completion toast is emitted by this helper.

Evidence: complete runStorageHygiene and named caller in background/address/periodic-checks.ts.

## HYGIENE-005 — Physical orphan and metadata sweep

findOrphanedEmailStorageBagKeys requires a nonarray record index whose every ID trims nonempty and every address is a nonblank string. A missing/malformed index yields[], preventing bag deletion under unknown ownership. Build expected storedEmailsByAddress_<id>/archivedEmailsByAddress_<id> key set. Among recognized physical bag keys, return any not indexed, plus indexed keys whose value is an empty array. An indexed malformed nonarray value is not classified empty here.

removeOrphanedEmailStorageBags holds EMAILS_STORAGE and reads **all** local storage. If index is not a record return0. Await raw local.remove of returned bag keys, then separately prune metadata entries whose IDs are absent from index and retry-write metadata. Return only removed **bag-key count**, not removed message/metadata count. Bag removal and metadata commit are separate, without rollback. Bag removal failure skips metadata pass and rejects; hygiene catches that at its independent sweep boundary.

The mutation helper tests only index object shape before metadata pruning; the deeper index-value validation above applies to bag selection. An object with invalid address values can therefore suppress bag deletion yet still cause metadata IDs absent from its keys to be pruned. The raw remove is not the shared retrying removal helper; do not infer universal removal retry from the surrounding system. Reading every key is not uploading those values or adding them to logs.

Evidence: complete targeted storage-keys.ts functions findOrphanedEmailStorageBagKeys/removeOrphanedEmailStorageBags. Ordinary logical writer/index/metadata contracts remain in [data models](Data-Models.md) and [state](State-Management.md).

## HYGIENE-006 — Retention timing and archived global cap

getEmailRetentionDays: missing→30; finite numeric<=0→0(never-delete); positive round to whole days, clamp1–365. Nonnumber/nonfinite→30. It does not persist repaired setting. cleanupOldStoredEmails defaults active30days/archived90days/skipLockfalse. If **both** supplied windows<=0, return before reads, locking, empty-bag processing or archived-count cap. Otherwise acquire email lock unless explicitly skipLock for an already-locked caller; this flag itself is not a capability or ownership check.

Read logical stored/archived maps. Compute each cutoff independently as Date.now−days×86,400,000, or null for a nonpositive window. Stored age uses truthy stored_at directly, else toMs(received_at). Archived age uses truthy archived_at directly, else toMs(received_at), **not stored_at**. A positive cutoff keeps strictly age>cutoff: equality expires. stored_at/archived_at are not normalized through toMs in these retention comparisons; seconds-valued historical/imported fields can therefore differ from received_at conversion. Unknown/invalid timestamps have no universal keep policy; direct NaN retention arguments can yield NaN thresholds and remove all rows. The persisted reader supplies finite normalized values, but the leaf does not validate every direct caller input.

For each side remove empty logical bags, replace partially filtered arrays and increment totalCleaned only for actual removed messages. After age filtering, enforce global archived cap500: flatten, rank descending normalized archived_at via toMs or received_at fallback, select newest objects by **object identity**, filter each original bag by that membership and delete empty bags. Reused provider IDs in different inboxes do not deduplicate merely because their IDs match. Emit warning when hard-cap rows evicted. This is distinct from the80stored-bag preference and10archived soft-budget floor.

Persist logical maps only when totalCleaned>0. Thus removing solely preexisting empty bags from the projected maps does not itself trigger persistence in this helper. Existing cleanup test combines empties with expired messages, causing that writer to run; it does not prove empty-only cleanup. Independent physical orphan sweep can later remove empties. Persistence failure is logged/caught, leaving cleanup resolved without a durability acknowledgement; failures reading maps/acquiring lock can still reject. No read/star/label/seen-map purge is performed directly by this retention loop.

Evidence: targeted complete cleanupOldStoredEmails/enforceMaxArchivedEmailsLimit, background/address/email-storage.ts; getEmailRetentionDays and CONSTANTS.MAX_ARCHIVED_EMAILS=500. [Mail lifecycle](../01-product/Provider-and-Address-Lifecycle.md) defines callers; [mail presentation](Mail-Presentation-and-Print.md) defines shared timestamp interpretation.

## HYGIENE-007 — Quota estimation and permission assumptions

getStorageUsage calls the module browser.local.getBytesInUse without keys; on failure log and return0. isStorageNearLimit/critical compare this usage alone with4.5×1,048,576 and4.8×1,048,576bytes respectively; they do not consult unlimited permission or forecast a payload. STORAGE_LIMIT is5×1,048,576; the helper's blocking threshold is the earlier4.8MiB, not a comparison with actual browser-specific maximum.

hasUnlimitedStoragePermission returns true when navigator.userAgent lowercased contains firefox; otherwise query permissions.contains(unlimitedStorage). Any error returns true under the required-manifest assumption. This is feature policy, not a cross-browser quota measurement. requestUnlimitedStorage Firefox path returns true immediately and does not clear warning. Other paths observe required permission or attempt legacy permissions.request; grant best-effort raw-writes storageQuotaWarning=false. Request/check failure logs and returns true. False may be a real declined request; error is not treated as false. Those cosmetic raw writes intentionally bypass retry and swallow failure.

beforeStorageWrite estimates currentUsage+suppliedSize, not net replacement delta. Always reads usage before checking permission. Unlimited→permit/no prompt. Otherwise at/above critical→block/prompt; at/above warning→permit/prompt; below→permit/no prompt. estimatedSize is typed but not runtime validated: negative/NaN has no explicit rejection. The returned shouldPromptPermission is guidance; this function opens no dialog or permission prompt itself.

safeStorageSet(ext,data) initially checks permission through the **module** browser. When limited, estimate TextEncoder UTF-8 bytes of JSON.stringify(data); serialization failure logs and substitutes Number.MAX_SAFE_INTEGER. Then beforeStorageWrite performs another usage/permission check; answers are not one atomic snapshot. If prompt guidance true, retry-write storageQuotaWarning=true to **ext.storage.local** before deciding whether data is blocked. Warning-write failure prevents the later data write through the outer catch. If blocked returnfalse; otherwise retry-write data with retry-warning logs and returntrue; any caught error logs/returnsfalse. No retry rereads or quota cleanup happen here.

Quota reads/permission checks and target writes can therefore use different stores when an injected ext differs from imported browser. Native application callers normally use the same extension API; injection is not universal full-area isolation. Unlimited path skips estimate/usage and does not automatically clear a previous warning flag. The wrapper does not protect every storage mutation, reserve space, bound total elapsed write time or bypass browser enforcement.

Evidence: complete storageMonitor.ts. [WRITEHELP-001–003](Concurrency-and-Storage-Primitives.md) defines retries/areas separately; required permission declaration is in deployment/manifest specifications.

## HYGIENE-008 — Byte display and validation distinction

formatBytes selects1024-based tiers **before rounding**: below1,024 use supplied number with storageBytes; below1,048,576 divide1024/toFixed(1); below1,073,741,824 divide1,048,576/toFixed(2); otherwise divide1,073,741,824/toFixed(2). GB remains terminal, including terabyte-sized inputs. One byte below1MiB displays1024.0KB; boundary itself1.00MB. Every unit comes from background-safe locale keys; higher-tier numeric text uses ASCII decimal strings from toFixed, so French unit localization does not imply comma decimal formatting. Below-KB input is not rounded by this formatter despite “integer bytes” comments; fractional/negative values are passed to interpolation. NaN/Infinity are not rejected and reach terminal-tier text conversion.

backup-actions re-exports this function. The unit's filesystem uniqueness assertion searches source text for definitions named formatBytes; it does not verify arbitrary differently named formatters, all files through shared discovery, rendered visual fit or every locale. The helper never calls storage or changes the numeric quota values.

Evidence: complete storageMonitor.ts and complete tests/unit/utils/storage-monitor-format-bytes.test.ts. Localization engine behavior remains in [Localization and Time](Localization-and-Time.md).

## Acceptance scenarios

These14cases supplement existing STATE/RDATA cases; they are authored specifications, not tests executed in this review. Snapshot cases are in their existing owner rather than duplicated here.

| Test ID        | Requirement     | Preconditions and steps                                                                                     | Expected current result / boundary                                                                                                                                |
| -------------- | --------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-HYGIENE-001 | HYGIENE-001     | Unsorted list below cap, then above cap; mixed receipt units                                                | Below returns same unsorted array; above copies/sorts numeric received_at only; no unit normalization                                                             |
| AC-HYGIENE-002 | HYGIENE-001     | More than80session/active bags, original Session_ casing, duplicate lowercase collisions                    | Priority then slice80; no permanent session exemption; prefix case-sensitive; last selected collision assignment wins                                             |
| AC-HYGIENE-003 | HYGIENE-002     | Stored and archived above budget, multiple sizes; both already at floors with huge bodies                   | Halve all stored first, archived only later; preserve newest on trim; stop at floors even above budget; flags reference-based                                     |
| AC-HYGIENE-004 | HYGIENE-003     | Favicon boundary plus avatar at shared encoded limit and one over                                           | Exact-limit avatar retained; oversized avatar nulled. A 500 KiB editor upload's base64 URL is retained; no MIME guarantee follows from length                     |
| AC-HYGIENE-005 | HYGIENE-004     | Concurrent cooperating ingest during prune; separate identity edit after initial snapshot                   | Email lock spans read/write; initial avatar/cache snapshot has no matching lock/generation protection                                                             |
| AC-HYGIENE-006 | HYGIENE-004     | Case-only/same-length projection; logical write or final patch fails after flag set                         | Length/key-count detection can miss normalization-only change; accumulated flags may survive failed persistence; no rollback                                      |
| AC-HYGIENE-007 | HYGIENE-005     | Missing/corrupt index, indexed empty/nonarray bag, orphan metadata only and raw remove failure              | Unknown ownership protects bags; empty arrays qualify; nonarray indexed value not empty; metadata-only work not bag count; removal failure rejects/skips metadata |
| AC-HYGIENE-008 | HYGIENE-006     | Read0,negative,0.4,2.6,9999,NaN/string retention settings                                                   | 0/0/1/3/365/30/30; normalized read without rewriting preference                                                                                                   |
| AC-HYGIENE-009 | HYGIENE-006     | Both retention off, each side off separately, exact cutoff, seconds-valued stored_at/archived_at            | Both off early no cap; independent windows otherwise; exact cutoff drops; truthy override timestamps used without conversion                                      |
| AC-HYGIENE-010 | HYGIENE-006     | Only empty bags; then expired+empty bags; archive>500 with reused IDs                                       | Empty-only projection need not persist; positive removal triggers write; cap ranks timestamp/object identity rather than bare ID                                  |
| AC-HYGIENE-011 | HYGIENE-007     | Usage failure, Firefox UA, permission contains/request rejection, warning/critical exact boundary           | Usage failure0; Firefox/permission errors assume unlimited; limited warning permits, critical blocks; helper only returns prompt guidance                         |
| AC-HYGIENE-012 | HYGIENE-007     | Replacement-size estimate, JSON serialization failure, warning write failure and mixed injected/global APIs | Estimate additive payload bytes; failure uses huge estimate; failed warning prevents data commit; quota reads not injected with target                            |
| AC-HYGIENE-013 | HYGIENE-008     | KB/MB/GB boundaries and just below, huge/fractional/nonfinite inputs, French/Arabic units                   | Implemented precision/terminalGB/locale units; no general integer/finite validation or localized decimal separator promise                                        |
| AC-HYGIENE-014 | HYGIENE-004/007 | Metadata-only prune, partial pass failure, limited/unlimited write and preexisting warning                  | Computed flags not complete durable-work receipt; completed earlier effects remain; unlimited safe write does not automatically clear warning                     |

## Evidence not yet established

Seven complete existing test files were read in this continuation, including snapshots, retention normalization, ID-keyed bags and cleanup. Their body-level mapping is in [Testing Specification](../04-engineering/Testing-Specification.md). Still **UNVERIFIED**: real quota/browser permission lanes, concurrent native cleanup/identity changes, corrupt-index/metadata permutations, hard-cap and cutoff timestamp edge fixtures, failed write acknowledgement, malformed snapshot/partial restore behavior and blind reconstruction. Review does not execute destructive cleanup or restore against user data.
