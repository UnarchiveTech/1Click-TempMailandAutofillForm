# Verified mailbox performance costs

Subsequent implementation: [hydration, cache lookup and startup reads](Hydration-Cache-and-Startup-Reads.md) replaces the linear evidence-cache lookup, adds source/result-checked compressed display hints and cooperative hydration, and removes per-translation preference reads. Its measurements retain mixed cold first-row results rather than claiming all startup work is solved.

Status: **IMPLEMENTED**, except where a limitation is explicitly identified below.
This supplements [mailbox profiling](Mailbox-CPU-Profiling.md) and
[Brave startup](Brave-Cold-Startup-and-Tab-Visibility.md). Measurements use local
synthetic messages and separate browser profiles, never personal inboxes.

Current follow-up: [Mailbox reuse and poll deltas](Mailbox-Reuse-and-Poll-Deltas.md)
supersedes the original cache budgets and lack of persisted classification
reuse below. It also covers the scoped address-switch projection, optional
poll deltas and exact-source sanitizer memo.

The subsequent [cold-mail and shared-shell follow-up](Cold-Mail-Processing-and-Shared-Shell.md)
defers unused route wrappers, shares exact normalization within classification
and memoizes repeated inline CSS only during one sanitizer call. Its static
dependency graph comparison supersedes the earlier unsplit-shell limitation.

## Claim review

| Claim                                                                | Verified behavior and qualification                                                                                                                                                                                                                                     |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Display mapping repeatedly classifies messages                       | Confirmed. `mapEmailForDisplay` calls `classifyEmailCodes`. Ingestion already stores coupon, deal, newsletter and reminder results as well as OTPs; the claim that only OTPs are stored is inaccurate. Cold legacy/imported messages still require evidence validation. |
| Startup performs roughly 100 separate reads                          | Confirmed for the measured built full-page fixture: 102 UI `storage.local.get` calls before this change. This is a count for one returning-user fixture, not a universal constant or a count of background-worker reads.                                                |
| Interaction-only UI is eager                                         | Partly confirmed. Several dialogs, onboarding, tours and provider menus were static. Backup import, backup export, email export and QR were already lazy. The original 150 KB estimate was not a measured reduction.                                                    |
| Arrival writes a whole mailbox bag                                   | Confirmed, but only after deduplication finds at least one new message. Empty/duplicate polls do not rewrite the bag through this branch. The 100-message cap and atomic bag/index/metadata commit remain.                                                              |
| Storage accounting and hygiene both broadly read storage on an alarm | Partly confirmed. Detailed accounting is an explicit runtime request, not that alarm. Hygiene invokes orphan cleanup, which previously read all storage before separately reading logical mail maps.                                                                    |
| Content gate is already deferred                                     | Confirmed. The measured static script was 13,511 bytes; the full runtime is loaded on discovering a form. Late and shadow-root discovery remains enabled. No new probe limit is introduced. The claimed exact 40k-node timing is not independently established here.    |
| Derived passes, CSS and locale sizes                                 | Source confirms several derived list passes and lazy non-English UI dictionaries. Source-file size is not runtime CPU. The quoted 1–2 ms list-pass cost and additional 17 MB heap were not independently established by this review.                                    |

## PERF-REUSE-001 — Reuse immutable classification evidence

`classifyEmailCodes` preserves its original classification algorithm behind an
exact-input memoizer. All five inputs participate: subject, supplied body, OTP
candidate, raw MIME source and sender. Null/undefined optional strings normalize
to the same empty input where the existing algorithm treats them equivalently.
Any changed evidence requires validation. Exact-input memo hits use no hash.
The subsequent persisted fast path additionally validates a complete result,
version and source/result fingerprint; imported stamps are discarded.

Reuse expires five minutes after insertion, with a FIFO cap of 2,048 entries and
96 MiB of retained UTF-16 input text per JavaScript context. An entry exceeding
4 MiB or the configured cache-wide ceiling bypasses retention. Oversized inputs
bypass retention. Result arrays and deal objects are copied on storage/hit so a
caller cannot corrupt another caller's result. This cap accounts for input text,
not total engine heap; parsed outputs and ordinary runtime allocations remain.
Expired entries are removed on a subsequent access; no timer wakes an idle page
merely to clear them. Bounds and context teardown also retire entries.

The display mapper still computes read state, age, retention and verification
expiry dynamically. Cached classification does not freeze those values. The
in-memory memo is not shared across processes or advertised as eliminating
all cold parsing. Ingestion now also persists disposable classification
version/fingerprint fields without changing the mailbox storage schema.

Evidence: `src/utils/email/text-evidence-cache.ts`,
`src/utils/otp/email-code-evidence.ts`, `src/utils/email/email-mapper.ts`;
tests `tests/unit/utils/classification-cache.test.ts` and existing multilingual
OTP/coupon/MIME suites.

The same bounded factory owns a separate MIME-part cache in `mime-html.ts`.
Its key is the exact raw source plus HTML/plain part kind; it accounts for both
source and decoded-result text inside its own 32 MiB limit. Previews and
classification share decoding, including fresh storage clones. The original
multipart depth/part limits, charset handling, attachment exclusion and null
fallbacks remain. Cached HTML stays untrusted and is sanitized at rendering.
These two instances have a combined accounted-text ceiling of 128 MiB per context,
not a bound on total JavaScript heap. The follow-up documents the additional
preview, magic-link and per-reader caches. Tests: `mime-decode-cache.test.ts` plus the
existing MIME, Unicode, image-privacy and rendering regressions.

## PERF-READ-001 — Batch concurrent preference reads

`readLocalStorage` combines participating requests pending in one microtask into
one union-key read. It returns only each caller's requested, present keys, with
an independent cloned value graph for each caller. A rejected native read
rejects the whole batch; a later request can recover. No completed or in-flight
snapshot is retained for future requests, so a read after an awaited write
performs a fresh native read.

The shared shell, mailbox preference readers and locale readers opt into this
helper explicitly. Browser APIs are not monkey-patched. Other readers and
lock-protected mail writers retain their existing paths. Startup therefore
still performs more than a handful of reads: this is incremental coalescing,
not a claim of one global boot snapshot.

Evidence: `src/utils/storage/storage-read-batch.ts`, `AppLayout.svelte`,
`MailboxView.svelte`, `i18n.ts`, `i18n-shared.ts`;
`tests/unit/utils/storage-read-batch.test.ts`.

## PERF-SCOPE-001 — Scope selected-mailbox rebuilds

All changed active bags still update the broad retained-message projection,
including removals and inactive inboxes. Rebuilding the selected list occurs
for read-state changes, address-list changes, or an active/archived bag owned by
the selected inbox. Stable IDs and legacy address-keyed bags are recognized;
address matching remains case-insensitive. A different inbox receiving mail
does not, by itself, force a selected-inbox read and mapping pass.

Evidence: `src/utils/email/mailbox-change.ts`, `setupEmailSync` in
`AppLayout.svelte`, `tests/unit/utils/mailbox-change.test.ts`.

## PERF-LAZY-001 — Load optional surfaces when requested

The shell dynamically imports onboarding, Create Address, its Tag dialog,
Command Palette, Keyboard Shortcuts and Product Tour on first use. The address
split shell's Tag dialog and the sidebar/footer provider menu follow the same
rule. The page-guide controller stays mounted so first-visit detection works,
but defers its Product Tour renderer until a guide is actually claimed.

The established lazy-component state shares a resolved import within its
owner; the browser also caches the module. Existing props, callbacks and
animations remain on the original components. A readiness getter observes
resolution without starting imports; formerly always-mounted surfaces stay
mounted after their first successful load, preserving their close transitions
and reopen lifecycle. Loading and import failure use
a closable shared modal, including Escape and focus cleanup; onboarding uses
the existing page fallback. Imports that fail remain failed for that owner,
matching the existing lazy-view contract; dismissing does not retry them.

Evidence: `AppShell.svelte`, `AddressesSplitView.svelte`, `Footer.svelte`,
`SidebarNav.svelte`, `PageTour.svelte`, `LazyOverlayFallback.svelte`;
`tests/e2e/lazy-shell.e2e.ts`.

## PERF-INSPECT-001 — Inspect keys and sizes without broad payload reads

Storage inspection feature-detects `getKeys` and `getBytesInUse`. When both are
available, detailed accounting asks the browser for per-key byte counts with
at most eight concurrent calls. It never imports mail values into JavaScript
merely to serialize and measure them. Native values include the platform's own
key/value accounting; older platforms retain JSON-value byte estimates.
These numbers are consequently not guaranteed byte-identical between platforms.

Orphan cleanup retains the mail-storage mutex and removes unindexed bags by
key without loading their contents. Indexed bags are still read to identify
empty arrays precisely; orphan metadata is still pruned. Without `getKeys`, a
single broad snapshot supplies the original compatible behavior. This does
not eliminate the actual all-mail read required by retention hygiene, and
native byte accounting is bounded IPC rather than a free operation.

Evidence: `src/utils/storage/storage-inspection.ts`, `storage-keys.ts`,
`getStorageUsage` in background `email-storage.ts`;
`tests/unit/utils/storage-inspection.test.ts`, `email-storage-keys.test.ts`.
API references: [Chrome storage](https://developer.chrome.com/docs/extensions/reference/api/storage),
[Mozilla StorageArea.getKeys](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage/StorageArea/getKeys).

## Remaining boundaries

Whole-bag persistence was unchanged at this report's initial checkpoint. The
subsequent [per-message migration](../03-architecture/Per-Message-Mailbox-Migration.md)
implements coordinated storage listeners, backup hydration, import, undo and
hygiene changes; its separate profiling/validation results appear below. A genuinely cold, unique
message still pays the original classification cost, and fresh object clones
can still pay preview cleanup and clone allocation. MIME decoding is reused
within the bounded cache; expiry/eviction or oversized messages require decoding
again. Cache limits intentionally bound reuse.

## Controlled profiling evidence

On 2026-10-26, a sandboxed, isolated Brave renderer compared the original
uncached classifier and MIME decoder with the memoized versions, using 100 **distinct** synthetic
HTML/MIME messages. The diagnostic build exposes the unchanged private
uncached implementation only inside the ignored profiling bundle; application
source exports and production flags are unchanged. The uncached comparison also
restores direct MIME extraction inside that diagnostic bundle. Nine timed warm iterations
and nine fresh-object iterations ran for each mode, after one cold mapping.

| Brave source-mapping workload                     |  Uncached |   Cached |
| ------------------------------------------------- | --------: | -------: |
| First mapping of 100 distinct messages            |  422.3 ms | 277.9 ms |
| Repeated mapping, same objects, median            |  221.7 ms |   0.9 ms |
| Repeated mapping, fresh structured clones, median |  413.8 ms |  20.7 ms |
| Renderer task time across the measured exercise   | 6117.2 ms | 484.2 ms |

All 100 outputs matched on OTP, coupon array, deal summary, deal/newsletter and
reminder flags. The first classification-only experiment left cold parsing
roughly unchanged (414.8 versus 397.0 ms) and fresh-clone mapping at 132.9 ms;
profiling that residual led to shared MIME reuse. The final cold result benefits
from avoiding repeated decoding within the first mapping, but each unique
message still needs classification. Fresh clones still pay preview cleanup and
clone allocation. Task time is a controlled renderer metric, not the whole browser's
CPU percentage. End heaps were not forced-GC peak measurements and are not used
to promise a particular memory saving.

A separate isolated Chromium build comparison used the unchanged earlier
fixture: 100 equivalent synthetic messages for mapping, and the standard
one-message demo mailbox for UI boot. Startup UI reads fell from 102 to 90.
First row was 791 ms before; after-change samples were 597, 622 and 708 ms,
with 708 ms on the final MIME build. The final sample's long tasks were
52/101/79/110 ms versus the earlier 101/81/133 ms. These are **individual boot samples**, not a
latency distribution, Brave extension startup proof, or a causal allocation of
the saving among batching and lazy loading. The shared shell chunk changed
from 546,852 to 500,208 raw bytes; use the actual build manifest
for current hashed names. CSS and animations remain.

Ignored evidence: `.wxt/perf-claims/before.json`, `after.json`, `after-final.json`,
`after-mime.json`, `brave-comparison.json`, `brave-mime-comparison.json` and the
corresponding `brave-*.cpuprofile` files. The profiling
scripts use separate test profiles and enable the browser sandbox. They are
diagnostics, not an external-service performance test or a release benchmark.

## Schema-2 mailbox write profile

**IMPLEMENTED:** [MAILREC-001–005](../03-architecture/Per-Message-Mailbox-Migration.md) replaces the earlier whole-bag limitation. Per-message records are staged before ordered root manifests and coupled metadata are published. Existing arrays migrate on write; unsupported shapes or insufficient migration staging headroom retain compatible array storage. There is no startup rewrite of every inbox.

Native Chromium 156.0.8078.4 on Windows, separate synthetic profile, 100 distinct messages totalling 3,998,851 JSON bytes, nine capped arrivals per representation:

| Measurement                                           |            Legacy array |       Migrated records |
| ----------------------------------------------------- | ----------------------: | ---------------------: |
| Mean serialized bytes sent to storage.set per arrival |               3,998,947 |                 52,428 |
| Median read/add/cap/write/retire wall time            |                173.8 ms |                56.1 ms |
| Observed wall-time range                              |          140.2–240.7 ms |           49.5–78.9 ms |
| New body records written per arrival                  | Whole 100-message array |                      1 |
| Native set calls per arrival                          |                       1 | 2 (stage then publish) |

This fixture writes **98.7% fewer bytes**; median operation wall time is **67.7% lower**. The new path still reads complete bodies. Initial conversion is separate: 244.3 ms and 4,023,333 serialized bytes written, with temporary storage headroom for both original and staged data. This is not a claim of reduced total browser CPU by either percentage, nor a real-inbox latency distribution. Baseline ran before migrated mode within one diagnostic session; cache/order and machine load affect wall time.

Every iteration compared complete fields and message order using canonical object-key ordering. A full browser close/relaunch retained 100 messages in each representation and matched each canonical SHA-256 content hash. Native storage can reorder object properties; object-key insertion order is not treated as message data. The core unit fixture separately spies on hashing and proves only the new body is hashed after a hydrated capped arrival.

The profiling extension is an isolated copy of the current build with the normal manifest and a minimal non-resetting diagnostic worker. This avoids treating command-line reinstall initialization as returning-user startup. It loads the production adapter bundle, uses actual native StorageArea get/set/remove/getKeys, retains the browser sandbox and normal script policy, and never opens external services. The unmodified production background is covered by the separate rescan/reload/live-publication browser test. An initial full-app diagnostic run produced arrival measurements but failed restart because install initialization cleared its synthetic data; that failed run is excluded from the final table. Several minimal-manifest launch attempts timed out; only the successful normal-manifest run supplies the committed results.

Committed evidence: [native samples and restart results](../05-traceability/evidence/mailbox-records/native-storage-profile.json), [CPU profile](../05-traceability/evidence/mailbox-records/native-storage.cpuprofile). Local reproduction scripts are `.wxt/perf-mailbox-profile.ts`, `.wxt/perf-mailbox-entry.ts` and `.wxt/perf-mailbox-browser.ts`; these diagnostic scripts are ignored, not product dependencies. Reconstruct the fixture with 100 Unicode subjects/attachment names, distinct HTML paragraphs and raw-source strings (~40 KB per message), read the current root, prepend one new message, cap at 100, publish a coupled iteration marker, record UTF-8 JSON write bytes and elapsed time, then verify complete contents and restart hashes. Profile initial migration separately from the nine steady-state arrivals.

### Final migration validation

- Typecheck: zero errors/warnings; 940 TypeScript-only files checked in addition to Svelte diagnostics.
- Full isolated unit suite: **4,112 passed**, zero failed, **24,217 assertions**, 373 files. This includes capped production ingestion, duplicate/casing-owner late-arrival import, and malformed-index reachability preservation.
- Audit: **28/28 gates passed**. The remote branch-protection lookup retains its existing skip when no repository is configured; this is not remote protection certification.
- Production builds: Chrome, Firefox and Safari passed; all three freshness checks passed.
- Browser checks against fixed copies of those builds: **12 native Chromium passed**, plus **24 identical Firefox/WebKit engine-preview checks passed**. Scenarios include migration/rescan/reload/live publication, real import-dialog restoration of a generated Unicode backup, cross-window undo/badge state, mailbox navigation, existing links/tags/renewal controls and deferred-dialog keyboard/failure behavior. Preview results do not certify installed Firefox or Safari extension permissions/storage.

The opt-in `backup-import-local.e2e.ts` audit now resolves both physical formats when comparing fields, counts and rescanned detections. Its old array-only assertions were updated without dropping message-field checks. It dismisses an existing completed dialog through Escape, while accepting the normal automatic dismissal. The setup-only immediate reload was removed: a Firefox trace showed that it cancelled the first boot's module import and reported a page error. Full error assertions remain, with stack/message capture instead of names alone. The final synthetic import retained both messages, attachment metadata, identity and selected preferences, with no runtime errors.

Preservation review reconstructed eight starting application source versions from the saved initial diff and compared only this migration's additions. Existing application changes and animations were retained; the reserved responsive-button-layout file matches its starting hash. No application source file was deleted, and the staged diff remains empty. An unrelated untracked input fixture from the initial inventory is absent at the final inventory; the migration did not delete it. Shared package/lock updates were left intact.

See the [validation summary](../05-traceability/evidence/mailbox-records/validation.json) for the recorded check counts. The native storage timing table remains a controlled fixture measurement; remaining mailbox reads, unique classification, initial migration and real-user Brave CPU are not represented as eliminated costs.
