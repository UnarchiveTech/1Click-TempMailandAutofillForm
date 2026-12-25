# Incremental mailbox persistence

**IMPLEMENTED:** replaces whole-body bag rewrites on ordinary arrivals while retaining the logical mailbox API. This document supersedes schema-1-only descriptions in older semantic-review checkpoints. Evidence: `src/utils/storage/mailbox-record-storage.ts`, `storage-keys.ts`, `storage-snapshot.ts`, `features/settings/backup-actions.ts`, `features/address/email-sync.ts`, `AppLayout.svelte` and `web-demo/broker.ts`.

## MAILREC-001 — Durable representation

Schema marker is `emailStorageSchemaVersion: 2`. Existing root key names and address-ID encoding are unchanged. Each active or archived root can independently be a legacy message array, an empty `[]` tombstone, or this manifest:

```json
{ "format": "email-records-v2", "keys": ["<ordered owning-message-record-key>"] }
```

Record keys are `emailRecord_v2_` + `encodeURIComponent(rootKey)` + `_` + a 64-character lowercase SHA-256 hex digest. Each value is one complete message, including raw MIME, HTML, Unicode, attachments and local flags. Order and repeated message IDs are preserved by the ordered key list. Identical full messages can share a record within one owning root; cross-root deduplication is deliberately absent. No new provider-message-ID uniqueness constraint is introduced.

The digest is an immutable-content identifier, not encryption or an authentication boundary. A tagged structural serialization distinguishes omitted properties, undefined, array holes and negative zero. Unsupported native object graphs, aliases/cycles, excessive nesting and arrays with custom properties retain compatible array storage. This is a mixed-format migration on writes, not an eager startup conversion; marker 2 does not mean all roots are manifests.

An older extension build whose reader accepts arrays only cannot read newly written manifests directly. Portable exported backups remain arrays; direct in-place downgrading of the storage reader is not supported by this migration. Native StorageArea serialization still determines representable values and object-property order; the adapter does not promise preservation of an input shape the browser itself normalizes.

## MAILREC-002 — Read and change-event contract

`readMailboxBags` first reads all requested roots together, then their distinct referenced records in one batched read. Legacy arrays still use the prior ID-defined entry filter. Each manifest reference must belong to its exact root and end in a valid digest. References to settings/secrets or another mailbox are rejected before any record fetch. Missing or invalid message records fail closed; they never silently become an empty or partial inbox.

A reader racing retirement of a previous manifest's records refetches current roots, up to three attempts. This resolves ordinary concurrent replacement without keeping every old body forever. It does not claim a global snapshot across an index read and subsequent root reads. Duplicate references hydrate as separately mutable objects.

Physical record staging/deletion events do not count as logical mailbox changes. Existing root-key watchers still trigger on publication. AppLayout hydrates changed roots asynchronously and guards each root with a generation and component-disposal flag. A slower obsolete read cannot overwrite a newer projection. Read failures are logged; selected-mailbox refresh reports a localized storage error and keeps prior state. Popup, app and sidepanel share this path.

## MAILREC-003 — Locked two-phase write

Caller owns `emails_storage_lock` throughout staging, logical commit and retirement. Public asserting per-address helpers, global writers, import persistence and snapshot restore use that existing boundary; the adapter does not recursively acquire the nonreentrant lock.

1. Read touched old roots and discover available previous record keys. Use native `getKeys` when supported, otherwise batch-read the previous references.
2. Snapshot/hash new or changed messages, in batches of eight. A weak proof attached to hydrated objects reuses a record only when its owning key still exists and its entire supported structure is unchanged. Nested edits invalidate the proof. Immutable strings are shared in the structural proof; no strong global body cache or idle timer is added.
3. Retry-write all new immutable records before any new manifest can be published.
4. Retry-write the small root manifests together with the caller's index, metadata, seen IDs and other coupled fields. This remains the logical commit point. Unchanged ordered manifests are omitted. Empty sides publish `[]` in the same patch before optional physical root removal.
5. Remove retired prior records after success. Cleanup failure logs a warning and leaves recoverable garbage; it does not undo committed mail.

An uncertain commit rejection retains staging: the browser might have persisted the manifest before reporting interruption. Reachability cleanup later decides which records are unused. A staging quota failure reclaims only new staging keys and keeps array representation for that root; it never drops existing or incoming messages just to complete conversion. The eventual logical write can still fail and report its normal error if storage genuinely cannot fit the data.

First migration temporarily needs both the original array and staged records. After migration, a capped 100-message arrival writes one new message record and a roughly 100-key manifest; 99 unchanged bodies are neither rewritten nor rehashed. Reads still acquire full message bodies, and large imports/rescans can change many records. This change does not eliminate every mailbox CPU or storage cost.

## MAILREC-004 — Export, import, undo and cleanup

Backup JSON/ZIP/WebDAV payloads remain portable logical message arrays; physical manifests and record keys are not exported as the backup's message representation. Hydration includes retained overflow mail. Import persists via the same adapter under the email lock; merge rebases messages from current live roots so an arrival after preview is not overwritten by the prepared message snapshot. Existing conflict and secret policies remain.

The live rebase combines all indexed IDs with case-equivalent email addresses before combining prepared/imported arrays. Exact and casing-variant duplicate owners therefore preserve late arrivals from either physical ID. It retains the existing import rule of first message per stringified ID; the normal physical writer itself does not impose that import-only deduplication rule. Regression cases inject an arrival after preparation and before the locked persistence read for both owner spellings.

Import undo captures full arrays from migrated roots while holding the email lock, making it independent of subsequent record retirement. Restore writes through the adapter and couples captured index/address/metadata with restored roots. An absent side in a captured side-map is restored empty, including mail added to that side by import. Older snapshots without that entire side-map keep their compatibility behavior. General delete/action-history restore continues to work through the logical-map writers.

Orphan cleanup runs under the same email lock. Enumerate keys; fetch indexed roots, index and metadata, not all referenced bodies when native key listing is available. Retain records reachable from indexed manifests; remove unreachable staging and unindexed roots. Root and record cleanup share the same index-validity predicate: every ID and address must be a nonblank string. With an absent or malformed index, preserve every physical root and its metadata, and remove only records not referenced by any of those roots. A regression fixture verifies that an invalid index cannot preserve a root while deleting its referenced message. Older browser fallback can still read all storage through the existing inspection helper. Returned removal count is physical keys, now including record keys, not messages.

## MAILREC-005 — Acceptance coverage

| Test ID        | Preconditions/action                                                              | Expected result                                                                                     |
| -------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| AC-MAILREC-001 | Write legacy Unicode/duplicate-ID mail                                            | All fields and order survive; new roots hydrate completely.                                         |
| AC-MAILREC-002 | Read 100 migrated messages, add one, cap at 100                                   | One new body/hash, small manifest, exact retained content.                                          |
| AC-MAILREC-003 | Edit primitive or nested field after hydration                                    | Changed message gets a new immutable record; no stale proof.                                        |
| AC-MAILREC-004 | Interrupt staging or logical commit, including commit-then-reject                 | Original or committed root remains readable; staging retained when outcome uncertain.               |
| AC-MAILREC-005 | Fail cleanup or exhaust staging headroom                                          | No committed data loss; logged cleanup deferral or compatible-array fallback.                       |
| AC-MAILREC-006 | Foreign-root ref, missing record, stale root race                                 | Scoped rejection; no partial mailbox; current-root retry on retirement race.                        |
| AC-MAILREC-007 | Export migrated live/saved mail; import then undo after deleting original records | Complete arrays exported; self-contained undo restores content and originally empty sides.          |
| AC-MAILREC-008 | GC with/without index and with abandoned staging                                  | Reachable data retained; only unreachable physical keys removed.                                    |
| AC-MAILREC-009 | Production rescan then reload; stage arrival then publish root                    | Migration visible after reload; staging alone invisible; publication and later reload show arrival. |

Evidence: `tests/unit/utils/mailbox-record-storage.test.ts`, `email-storage-keys.test.ts`, `storage-import-undo.test.ts`, `storage-snapshot.test.ts`, `features/settings/backup-actions.test.ts`, background ingest/rescan/seen-loop suites, and `tests/e2e/mailbox-record-storage.e2e.ts`. Measured results belong in the engineering performance report, separately from these source contracts.
