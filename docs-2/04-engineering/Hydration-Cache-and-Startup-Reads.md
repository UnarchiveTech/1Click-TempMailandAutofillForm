# Hydration, evidence lookup and startup preference reads

Status: **IMPLEMENTED**, source reviewed on 2026-10-27. The controlled measurements
below establish their stated scenarios; they do not establish uniformly faster
cold startup, lower whole-browser CPU, or a completed fix for every Brave spike.

This extends [mailbox reuse](Mailbox-Reuse-and-Poll-Deltas.md) and
[cold mail processing](Cold-Mail-Processing-and-Shared-Shell.md). The immutable
record format and commit/recovery rules in
[per-message persistence](../03-architecture/Per-Message-Mailbox-Migration.md)
remain unchanged.

## PERF-HYDRATE-001: versioned display derivation

`src/utils/email/display-evidence.ts` owns `emailDisplayEvidence`,
`withEmailDisplayEvidence` and migration eligibility. A message can carry optional
`displayEvidence` with this schema:

| Field          | Meaning                                                                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `version`      | Current derivation version, `1`; increment when these derivation semantics change.                                             |
| `fingerprint`  | Disposable source/result fingerprint; not authentication or authorization.                                                     |
| `body`         | Complete normalized search/preview text, or encoded compressed text when `bodyEncoding` is present. Never a truncated preview. |
| `bodyEncoding` | Absent for plain text; `deflate-base64` for a raw DEFLATE byte stream encoded as Base64.                                       |
| `bodyBytes`    | Exact uncompressed UTF-8 byte count for compressed text.                                                                       |
| `subject`      | Original decoded/cleaned subject, without a UI brand prefix.                                                                   |
| `senderName`   | MIME-decoded sender name with the previous address fallback.                                                                   |
| `magicLinks`   | Original-action-labelled links with the same expiry estimates as the previous mapper. Empty arrays retain negative evidence.   |
| `otpExpiresAt` | Existing expiry or the previous estimate, only when a real stored OTP and valid received time permit one.                      |

Sources are subject, body/plain/HTML/raw MIME, sender/name/optional `from_address`,
decoded-field flags, received timestamp, stored OTP/expiry and saved magic-link
flags/records. All result fields participate too. A streaming pair of 32-bit
rolling hashes includes length-prefixed strings, avoiding a full-body JSON copy.
Its purpose is invalidation of local derived data. It cannot prove who sent mail.

For byte-compatible cache reconstruction, source strings are ordered as listed
above, ending with `JSON.stringify([decodedTextFields, received_at, otp,
otpExpiresAt, hasMagicLink, magicLinks])`; absent ordinary text fields become
empty strings. Append body, subject, sender name and `JSON.stringify([magicLinks,
otpExpiresAt, bodyEncoding, bodyBytes])` from the result. For each string, hash
its decimal UTF-16 length followed by `:` and then its UTF-16 units. Start at
`0x811c9dc5` / `0x9e3779b9`; for each unit `c`, respectively apply
`Math.imul(state ^ c, 0x01000193)` / `Math.imul(state ^ c, 0x5bd1e995)`.
The stored fingerprint is `tupleLength:firstUnsigned32:secondUnsigned32`.

Readers check version, required result shape and source/result fingerprint. A
missing, obsolete, edited or corrupt hint falls back to the original derivation.
Compressed output is inflated into a bounded buffer: declared size must be a
nonnegative safe integer, no larger than four times the source tuple's UTF-16
length plus 1,024 bytes. Decode errors fall back to source. Writers compress only
text over 1,024 characters when Base64 plus a 100-character margin is smaller
and the UTF-8 round trip preserves the text exactly. Original fields, MIME,
attachments and message identifiers are retained.

The mapper consumes these derived fields but still calculates current read
state, relative age, provider retention and localized missing-field labels.
Classification keeps its independent, versioned source/result stamp. Receipt,
OTP, coupon, reminder, deal, newsletter and link rules are unchanged here.

## PERF-HYDRATE-002: persistence and upgrade boundaries

`storeNewMessages` prepares the cache after classification. Existing inbox
records missing a current, structurally complete hint are upgraded during normal
provider ingestion/poll handling while the existing `emails_storage_lock` is held.
Preparation works in eight-record batches and yields between batches. A duplicate
poll can publish the upgrade without treating existing messages as new: no new
notification, OTP broadcast or rule replay. Once upgraded, duplicate polls do not
rewrite the mailbox. Classification-only legacy records still use the existing
classifier fallback until ingestion/rescan supplies its independent current stamp.

The normal new-arrival publication includes display hints. If that write fails,
the code retries without display hints before invoking existing retention recovery;
optional cache bytes must not be the cause of deleting original mail. A standalone
cache upgrade failure logs the deferral and leaves the original mailbox available.
AI rescans refresh display hints after applying their current classification and
link results, merging under the existing lock. `backup-actions.ts` discards imported
display hints alongside classification stamps before merging active/archived mail.

Cache preparation/compression errors retain the original input record. Rescan
publication also retries without optional display hints before surfacing a failure,
so cache overhead cannot prevent otherwise fitting classification results from
being saved.

This is lazy migration, not a startup sweep. Untouched archived records, offline
inboxes that never reach ingestion, and imported records retain the complete
source fallback until a corresponding ingestion/rescan. Merely opening a mailbox
does not write its UI snapshot back to storage. Cache metadata is portable in
exports but is rebuilt from originals after import.

## PERF-HYDRATE-003: cooperative, complete-result mapping

`createAsyncEmailDisplayMapper` and `mapEmailsForDisplayAsync` preserve the
synchronous mapper contract while processing eight-record batches. After at
least eight milliseconds of work, they yield before the next batch. Prefer the
runtime's `scheduler.yield()` when available; otherwise use a short-lived
`MessageChannel` closed after its callback, or a zero-delay timer when unavailable.
No browser-brand detection is involved.

The result is published only when complete: counts, search, verification,
selection and threading never see a temporarily truncated mailbox. Each batch
retains the existing scoped optimistic/refresh mapper reuse. It lives with that
operation and is released with it; this is not a global cache. `email-sync.ts`
rechecks generation and selected address after awaiting mapping. Address selection
and refresh paths also recheck their generations before publication so a yielded
old mailbox cannot replace the newly selected one. The synchronous API remains
available to existing synchronous consumers and tests.

Generation is checked after the awaited active-address read as well: a newer
refresh for the same address can supersede an older one while that read is
pending. The regression deliberately delays the older final read and verifies
only the newer result is published. Starting another selection also cancels the
previous loading indication before beginning its own refresh.

Yielding bounds groups of work, not a single pathological message, garbage
collection or the browser's native storage deserialization. Full-body search and
all animations remain enabled. Cooperative scheduling can increase total time
until all rows are ready while reducing the periods in which input cannot run.

The new browser regression also exposed an existing search mismatch: current-list
counts used decoded display bodies, while cross-mailbox groups skipped HTML-only
raw records lacking `body`/`body_plain`. `email-filters.ts` now lazily derives that
missing body from validated display hints or the complete decoded preview. The
lowercase index retains the result, tracks raw HTML/MIME/decoded-flag changes and
invalidates even same-length edits. Subject/sender/plain-body matching retains its
short-circuit order; later keystrokes do not repeatedly decode the body.

## PERF-CACHE-001: exact tuple index

`createTextEvidenceCache` now looks up exact input tuples through a trie of
native string-keyed Maps. Each tuple element is one edge, and only a terminal
entry is a hit. Consequently `[]`, `['']`, `['', '']`, prefixes and strings
containing delimiters remain distinct. There is no probabilistic hash key for
these lookups. A FIFO Set owns admission order; expiry/eviction removes the
terminal entry and prunes unused nodes without dropping siblings or descendants.

Existing limits remain: default 2,048 entries, 96 MiB accounted input/result bytes,
4 MiB per entry and five minutes from insertion. Reads do not renew lifetime or
FIFO position. Oversized entries compute without evicting useful data. Callers
still receive isolated result containers. Body, MIME, classification, link-label
and new display-derivation caches retain their tighter individual budgets.

## PERF-STARTUP-001: preference ownership and fresh explicit reads

`createI18nModule` shares its initial in-flight preference read. Once resolved,
asynchronous translation uses the known locale rather than performing another
storage round trip for each string. `setCachedLocale`, persistence, preloading
and local storage-change events update that ownership. A revision prevents an
older pending read from replacing a newer user selection. Failed reads do not
permanently mark the English fallback as a stored preference; later calls retry.
Partial storage events resolve actual preference priority from storage when
necessary; a canonical-only change cannot override a remaining preferred-language
value, and removing the preferred key resolves the canonical/page fallback.
Explicit `getStoredLocaleAsync()` calls remain fresh apart from coalescing a
currently pending request. Dictionary cache clearing remains supported.

`AppLayout` begins provider/address bootstrap alongside zoom restoration. Locale,
thread-grouping and quota-banner preferences share one startup snapshot. That
snapshot is local to startup, not a general storage-result cache. Handoff,
import and tour action flags keep their dedicated readers/listeners. General
`readLocalStorage` still batches only queued requests and retains no result after
completion, so reads after writes do not silently reuse an older snapshot.

## Verification and practical limits

Regression evidence: `display-evidence.test.ts` verifies complete mapping parity,
source/result invalidation, compressed JSON round trips, Unicode/emoji, full-text
search suffixes, expiry, copy isolation and cooperative results. The cache tests
cover arity/delimiter distinctions, prefix/sibling eviction, TTL and byte bounds.
`i18n-startup-reads.test.ts` covers initial German, repeated translations, English
switch-back, explicit reads, delayed-read races and storage failure recovery.
The ingestion suite covers one-time upgrade, unchanged originals, no repeated
side effects, quota deferral, atomic seen IDs and one-record steady-state writes.
Backup tests verify imported hints are removed for active and archived messages.

Controlled native Chromium measurements use 360×600 popup pages, identical v2
record fixtures, valid negative favicon caching, disabled provider polling and
full animations. First-row time is DOM availability, not physical paint.
The measured tab is explicitly brought to the front; visibility history is
recorded, and a hidden-tab sample fails the capture rather than being accepted.
`0` in the longest-task column means no task crossing the observer's 50 ms
threshold, not zero processing. Each cell is first navigation / reload, in ms:

| Fixture                                    | Before first row | Updated first row | Before longest task | Updated longest task |
| ------------------------------------------ | ---------------: | ----------------: | ------------------: | -------------------: |
| 50 × 12 KB, existing classification        |        739 / 540 |         727 / 495 |           225 / 113 |            217 / 110 |
| 500 × 12 KB, saved links, no display hint  |        897 / 772 |        1091 / 764 |           309 / 332 |            198 / 119 |
| 500 × 12 KB, legacy classifications/links  |      1182 / 1235 |       1372 / 1047 |           595 / 696 |             111 / 87 |
| 500 × 12 KB, common body prefix            |        937 / 751 |         826 / 607 |           371 / 347 |             102 / 85 |
| Saved links, with prepared display hints   |        897 / 772 |        1022 / 797 |           309 / 332 |             191 / 92 |
| Common prefix, with prepared display hints |        937 / 751 |         791 / 614 |           371 / 347 |              91 / 89 |

Startup UI reads were 88→80 (common-prefix fixture 89→81); each locale key
appeared nine→two times. These counts include the 650 ms observation period after
the first row. They are not a promise that every read is removed from first paint.
All 500 records survived, and complete search counts of 72 and 428 were verified
despite only 50 matching rows initially being mounted.

The actual before/after cache implementations were also run inside Brave with
500 long-prefix HTML bodies. Two opposite-order runs measured five hit passes at
294.3/9.7 ms before versus 1.9/0.9 ms after, with exactly 500 producer calls and
identical checksums in every run. The large cold/warm variation is retained;
do not infer a universal speed multiplier. This is a helper benchmark with CPU
sampling, not an installed-Brave full-extension restart measurement.

Preparing the synthetic 500-record display hints took 140–190 ms under Bun,
depending on fixture. Serialized fixture sizes rose 2.7–4.5%, versus almost 100%
for the rejected uncompressed design. Preparation is not free and can occur under
the mail lock; native end-to-end migration latency was not independently profiled.
Heap readings are point-in-time values, not a memory-leak or memory-reduction proof.

Raw evidence is under [hydration evidence](../05-traceability/evidence/hydration/).
Cold first-row performance is mixed; this work establishes cheaper exact-cache
lookup, fewer repeated reads and reduced long blocking periods. Remaining
legacy classification, native body transfer, layout/GC and cold module work must
not be documented as eliminated.

Final validation on 2026-10-27:

- Svelte: zero errors/warnings; TypeScript-only check: 952 files, no errors.
- Isolated suite: 4,162 passing tests across 380 files; 24,528 assertions; zero failures.
- Audit: 28/28 gates pass; Biome check passes.
- Chrome, Firefox and Safari builds pass, each approximately 4.36 MB.
- Browser regressions: 19/19 native Chromium scenarios and the same 19/19 each in
  Firefox and WebKit previews, 57 total. Previews execute production bundles over
  a test API transport; these are not native installed Firefox/Safari assertions.
- Original snapshot: 1,757 files unchanged, 22 deliberately modified, no missing
  files or unexpected changes; the pre-existing staged diff remains byte-identical.
  Classification rules, sanitizer, CSS and responsive-layout implementation remain
  unchanged by this work. Profiling uses isolated synthetic mail, not personal
  browser profiles or user inbox data.

The machine-readable [validation result](../05-traceability/evidence/hydration/validation.json)
and [preservation reconciliation](../05-traceability/evidence/hydration/preservation.json)
record the final checks. The new browser regression verifies complete HTML-only
search beyond the initial viewport and rejection of an untrusted display hint.
