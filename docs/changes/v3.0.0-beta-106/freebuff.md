# Freebuff — v3.0.0-beta-106

Rename the directory if the next release lands under a different version.

## Per-address delivery trace

Added a bounded, storage-backed record of each inbox's recent delivery activity
and surfaced it on Address Detail.

- **Model.** `src/features/diagnostics/delivery-trace.ts` stores `deliveryTrace`:
  fetch outcomes (start, finish, success, new-message count, error code) and
  OTP-wait start/end, keyed by normalized address. Bounds are 12 events per inbox,
  50 inboxes and 24-hour retention, pruned on every write. Writes go through
  `writeWithRetry`; a trace failure is logged, never thrown.
- **Recording.** Instrumentation sits on the shared per-inbox core
  (`checkEmailsForBatchUncoalesced`), so single checks, bulk checks, polling and
  the content-script refresh each record exactly once, including coalesced runs.
  The wait-OTP panel records start and end, guarded so repeated cleanup writes
  once.
- **Surface.** Address Detail gains a Delivery trace card: last check, last
  message received, last failed check (reason shown only when it is a
  translatable error code), an active verification-wait row, and refresh. A
  newer success clears an older failure.
- **Localization.** Keys added to `en, ar, de, es, fr, ja, th, zh`. Background and
  content locale sets are unchanged because the new code adds no `t()` calls in
  those graphs.
- **Known limits.** A wait panel opened without an address records nothing. A wait
  torn down without `cleanup` (tab close, crash) can read as active until the
  24-hour retention prunes it.
- **Tests.** `tests/unit/features/diagnostics/delivery-trace.test.ts` (8 cases).

## Escape tiers

`identities` and `loginInfo` now return to `autofill`, and `autofill` returns to
`mailbox`. Covered by `tests/unit/features/keyboard-shortcuts/escape-tiers.test.ts`.

## Sanitizer retry is bounded

`MailView.svelte` retried DOMPurify initialization indefinitely (1s → 30s) and
re-sanitized the whole thread on each attempt. It now retries five times per
failure episode, logs once, and rests on the text fallback; a successful load
resets the episode. Not unit-tested: there is no component harness for the view's
sanitize scheduling.

## AI cache hashing

`ai-detection.ts` fingerprints email content with SHA-256 instead of the 32-bit
FNV-1a that produced real cache collisions.

The shipped hashing path is `hashEmails`: it groups emails by their summed
subject/body/from size up to `HASH_CHUNK_BYTES = 2 MB`, hashes each group with
`Promise.all`, and keeps input order. It replaced an interim
`runWithConcurrency(emails, 4, …)` — unit-count batching is gone, and the bound is
now memory, which is what actually needed bounding. A worker count capped the
wrong resource: each digest is a thread hop, so a small pool serialized the batch
behind that latency instead of limiting peak copies.

Measured (median of 7 runs after 2 warmups, hashing only):

| Case                 | old FNV-1a | serial SHA | pool of 4 | byte budget 2 MB |
| -------------------- | ---------: | ---------: | --------: | ---------------: |
| 50 × 32 KB           |    24.1 ms |    38.1 ms |   14.2 ms |          13.2 ms |
| 500 × 4 KB (rescan)  |    29.2 ms |     377 ms |   47.6 ms |          34.1 ms |
| 200 × 128 KB (25 MB) |     384 ms |          — |    241 ms |           147 ms |

The old hash is faster only for many tiny bodies; SHA wins elsewhere and by 2.6×
on large bodies. A pool of four was the wrong shape — each digest is a thread
hop, so in-flight depth matters more than worker count. The byte budget matches
unbounded throughput on small bodies while capping the copies a large rescan
holds at once.

## Delivery trace batching

The trace keeps the whole record under one storage key, and every inbox in a
sweep did its own read → normalize → prune → write. A 50-inbox bulk check paid
50 read-modify-writes of a 56 KB record, and two writers could interleave those
reads and drop one event.

Events are now queued in the context that produced them and committed by the
handlers that own the sweep (`requestInboxCheck` and `checkEmailsBulk`, in a
`finally`) in ONE read-modify-write. The commit runs under a new
`delivery_trace_lock` (Web Locks, with the IndexedDB fallback every lock uses),
so the content-script OTP panel and a finishing background batch cannot
overwrite each other. `loadDeliveryTrace` flushes this context's queue before
reading, so Address Detail never answers from a record one batch stale.

Measured (50 events, fresh storage per run, median of 7):

| Path                                                 | Storage writes |    Time |
| ---------------------------------------------------- | -------------: | ------: |
| `recordDeliveryEvent` per inbox (the previous shape) |             50 |  2.9 ms |
| queue every inbox, then one `flushDeliveryTrace`     |              1 | <0.1 ms |

Covered by `tests/unit/features/diagnostics/delivery-trace-batch.test.ts`: one
write for a mixed-case three-event sweep, concurrent recorders merging both
events, and a summary flushing a queued event before it reads.

## Performance follow-ups

Four structural findings from the change review are fixed, each measured against
the path it replaces. Numbers come from `bun test scripts/bench/perf-lab.test.ts`
(a Map-backed storage fake that clones on read, median of 7-9 runs; jsdom for the
DOM case), so the before/after pair differs only in the code under test.

| Change                                                                       |            Before |            After | Effect                                                              |
| ---------------------------------------------------------------------------- | ----------------: | ---------------: | ------------------------------------------------------------------- |
| Delete-undo snapshot narrows bags AND read state to the deleted inboxes      | 31.3 ms / 7.00 MB | 5.8 ms / 0.39 MB | -81% time, -94% payload; no second read-state read                  |
| Mark-all metadata uses per-bag read overrides, not the account-wide read map |  2.20 ms / 134 KB |  0.02 ms / 921 B | one fewer full-map read                                             |
| Label-name collision rides the rename pass instead of flattening assignments |           6.70 ms |          3.93 ms | -41% on 20k messages x 3 labels (rewrite unchanged)                 |
| Table scroll controls are created on first overflow, not per table           |          27.95 ms |         12.81 ms | -54% for 40 fitting tables; 4 nodes + 2 listeners removed per table |

Snapshot shape: 120 inboxes x (30 stored + 5 archived) messages of ~50 KB, with
6 deleted. `captureStorageSnapshotForLockedCaller` gained an optional address
list plus read-state options; omitting them keeps the original whole-live-list
behavior. The capture stays INSIDE the email lock, because the delete's own read
must see the same window, and manifest bags still hydrate through one batched
record read. The permanent branch passes the `readEmails` map it already read and
snapshot capture filters it to the deleted prefixes; the preserve branch passes
`null`, because archiving leaves read-state keys in place. The whole-account
read-state read is therefore gone from BOTH delete paths, and an absent bag side
is still captured as empty. Four unit tests cover the targeted shape, and the
delete-batch suite now undoes a permanent delete end to end: the address, both
mail bags, read state, seen ids, timestamps and the pruned star all return.

Mark-all passed the full `readEmails` map - one key per message across every
inbox - only to recompute one address's counts. The bag being marked already
names every key `recomputeEmailStorageMetadata` consults, so the handlers build
that sparse map instead.

The rename check moved into the loop that rewrites assignments. It still rejects
a name carried only by message labels (not the catalog), and a same-name rename
keeps a separate scan so case-variant collisions still fail.

Two findings were measured and deliberately not changed:

- **Per-address delivery-trace keys.** The write side is coalesced above; the
  READ side still loads the whole record (0.55 ms / 56.6 KB at the 50 x 12 caps).
  Splitting it per address needs an index to prune retention and would change
  the undo-free migration story for a sub-millisecond gain, so it stays as is
  until the caps grow.
- **Audit gate concurrency.** Earlier shelved as unmeasured; now measured and
  shipped with ordered output - see "Parallel audit runner" below.

## Change-note gate

The change-note rule was advisory: `pr-validation.yml` ignores `docs/**`, so a
code PR with no note passed every gate. `scripts/check-change-notes.ts` (new
`check-change-notes` audit gate) now fails when a changed `src/`, `scripts/` or
root build-config path - `tsconfig*.json`, `vite.config.*`, `wxt.config.*`,
`biome.json(c)`, `bunfig.toml`, `playwright*.config.*`, `lefthook.yml` - has no
changed `docs/changes/<release>/<agent>.md`.

Build configs joined the rule in a follow-up: they decide what ships and how it
is checked, so a changed `target`, `include`, plugin, lint rule or gate wiring
owes the same note as a `.ts` edit. `package.json` and the lockfile stay out of
scope because dependency-bump PRs have their own review path and a note demanded
on every version change is a note nobody reads. Nested configs
(`docs-site/tsconfig.json`) are excluded too - the patterns are root-anchored.

Changed files come from an explicit list, else `CHANGE_NOTES_BASE` (a
base..HEAD diff, supplied by the PR and push workflows after checking out full
history), else `git status` including untracked files for the local hook. An
undeterminable diff fails closed. Tests and docs alone owe nothing; any note in
the set satisfies the release-level rule, matching the append-per-agent
convention.

Covered by `tests/unit/scripts/check-change-notes.test.ts` (the pure rule) and
the existing audit-membership test that requires every gate to be a package
script.

## Parallel audit runner

`bun run audit` ran its 29 gates strictly one at a time. Each gate is a separate
Bun process doing read-only checks, so the chain spent most of its wall time on
startup and file reads that never conflict.

`mainAsync` in `scripts/audit.ts` now runs up to `AUDIT_CONCURRENCY` gates at
once (default 4, capped by the machine's cores; `AUDIT_CONCURRENCY=1` restores
the old behaviour). Each gate's output is buffered and flushed only when every
earlier gate has printed, so the report is byte-identical to the sequential
chain: same gate order, same verdict lines, same failure summary. The
sequential `runGates`/`main` path stays as the reference the pooled tests check
against. An executor that throws is reported as that gate's failure instead of
taking the remaining gates down with it.

Measured on this Windows laptop, back-to-back with no other work running:

|                                 | 29 gates |
| ------------------------------- | -------: |
| `AUDIT_CONCURRENCY=1`           |   47.5 s |
| `AUDIT_CONCURRENCY=4` (default) |   22.8 s |

2.08x. The gate headers are `md5sum`-identical between the two runs and a diff of
the full reports has zero lines apart from the summary's elapsed time and
concurrency suffix. An earlier standalone timing of the same chain (31.6 s
serial, 14.6 s at width 4) shows the ratio holds; absolute times move with
machine load on Windows.

Known limits: the pool competes for CPU, so a 2-core CI runner should expect
less than this laptop; each gate's full output is held in memory until its turn;
and gates must stay read-only, because two that wrote the same artifact would
now race.

CI sizes the pool from the runner instead of assuming a width. The PR, main-push
and web-demo workflows export `AUDIT_CONCURRENCY` from `nproc`, capped at 4, so a
4-core runner uses 4 and a 2-core runner uses 2. That matches the runner's own
`min(4, cores)` default; making it explicit keeps the value visible in the job
log and tunable per workflow.

## Audit verdict cache

`bun run audit` is the pre-commit gate, the CI gate and part of `bun run all`;
on an unchanged tree it repeated identical work. `scripts/audit-cache.ts` now
remembers each PASSING gate against a fingerprint of its inputs and replays the
verdict when that fingerprint is unchanged.

Inputs are declared per gate. `AuditGate.inputs` names the roots a gate reads -
`src/locales/` for `check-translations`, `tests/` for `check-mock-restore`,
`src/ui/` for `check-ui-typography` - and the cache keys that gate on just those
files. A gate that declares nothing (`check` over the whole repo,
`check-unused-locales`, `check-providers`,
`check-responsive-button-layout-module`) keeps the whole-tree fingerprint, the
conservative default. Three rules keep a declaration from becoming a skip: every
declared gate ALWAYS depends on `scripts/` (its logic and baselines),
`package.json`, `bun.lock` and `.gitignore`; a root that matches no file (typo,
deleted directory) degrades that gate back to the whole tree rather than to a
constant; and a unit test refuses a declaration that matches nothing, is
absolute, or looks like a glob. Completeness stays a review duty - a gate that
starts reading a new root must add it, exactly as it must update its baseline.

Failures are never stored, so a fix is always re-proved. Two gates are never
cached: `check-change-notes` (its verdict depends on the changed-file SET, not
tree content) and `check-branch-protection` (live GitHub settings). Cache access
is best-effort - absent, corrupt or unwritable entries are misses, never a
failure or a wrong pass. `AUDIT_CACHE=0` disables it; `AUDIT_CACHE_DIR` moves the
gitignored `.cache/audit` directory.

Measured on this laptop at concurrency 4, 29 gates:

| run                   | wall time | served from cache |
| --------------------- | --------: | ----------------: |
| cold (empty cache)    |    13.7 s |                 0 |
| warm (unchanged tree) | 0.2-0.5 s |                27 |
| one test file edited  |     5.2 s |                20 |
| that tree restored    |     0.3 s |                27 |
| one src file edited   |    11.9 s |                 6 |
| that tree restored    |     0.2 s |                27 |

The single-file edit is no longer a cold run. Editing
`tests/unit/scripts/audit-cache.test.ts` re-ran 7 of 29 gates - the three that
declare `tests/`, the four whole-tree gates and the two never-cached ones - in
5.2 s instead of 13.7 s. Editing `src/utils/version-sanitize.ts` re-ran 21: most
gates genuinely scan all of `src/`, so that case stays close to cold by design,
while the locale-only gates, `check-mock-restore` and `check-locale-messages`
hit. Restoring either file byte-for-byte returned the next run to 27 cached in
0.2-0.3 s, because each gate keeps its last three trees.

Each gate remembers its last three trees instead of one. A single entry per gate
meant the other tree's verdict REPLACED the one you were returning to, so a
branch switch re-ran everything; now A -> B -> A hits again, and the directory
stays bounded (older entries are pruned on write, ordered by mtime). Entry files
are named by a hash of the gate name, not the name itself: a name prefix let the
`check` gate's prune match every `check-*` entry and delete 20 of them on write -
caught while measuring, and pinned by a unit test. Measured end to end: tree A
cold 16.5 s, A warm 0.3 s (27 cached), tree B with one added file 16.1 s, then A
again 0.3 s (27 cached) - 54 entry files for the two trees.

Entries no live gate can read again are swept once per run, before the pool
starts: a file whose gate left `AUDIT_GATES` (renamed or removed), a file from
another `AUDIT_CACHE_VERSION`, an unparseable file, and `*.tmp` writes abandoned
for over an hour. Without it the directory only ever grew - a renamed gate left
its old slug behind forever. The sweep uses the real chain's gate list, so a
caller running a subset through the injected executor never deletes entries the
real chain owns. The version bump is what retires the previous recipe: the
existing 55-file directory dropped to the 27 live entries on the first run
afterwards, and a planted dead-gate entry plus an aged temp file were removed on
the next.

Known limits: most gates legitimately read all of `src/`, so a source edit still
re-runs most of the chain - the narrow declarations help for edits to `tests/`,
locale files and docs, and for the gates with a narrow root; and switching among
more than three trees re-runs the ones that fell out of the window.

CI takes the warm path too: the PR, main-push and web-demo jobs restore
`.cache/audit` under an exact `runner.os` + `github.sha` key, so a re-run of the
same commit hits and a new commit misses. The key does not need to encode the
tree, because the runner validates each entry against its fingerprint - a
restored cache from another tree is a miss, never a skipped gate.

## Firefox and Edge store listings

`scripts/generate-store-listings.ts` (`bun run generate-store-listings`) derives
per-locale listing files for the other two stores from the Chrome listing that
`generate-locale-messages.ts` already owns: `store-listing/firefox/<locale>.json`
(name, summary, description, ordered screenshots) and
`store-listing/edge/<locale>.json` (name, short description, description,
ordered screenshots). Both are written for `en-US`, `ar`, `de`, `es`, `fr`,
`ja`, `th` and `zh-CN`, and the screenshot order is copied verbatim - the same
five images in the same order as Chrome, `mailbox-overview` first.

Store limits are enforced at generation time: AMO name <= 50 and summary <=
250 characters; Edge description 250-10 000 characters and at most six
screenshots; the Edge name and short description come from the manifest
(`__MSG_extName__` / `__MSG_extDescription__`, read-only in Partner Center) and
are length-checked against the Chromium caps. The Japanese and Chinese
descriptions were extended because Edge's 250-character minimum rejected their
shorter translated text.

Known blocker for upload, not for the text: the docs screenshot rasters are
360x600. Edge accepts only 640x480 or 1280x800, and AMO recommends 1280x800, so
the generator emits a warning per file; the images must be re-rendered or
recomposited at 1280x800 before either listing can be submitted. The listing
JSON already records the right order and captions.

## Docs updated

`docs/PRODUCT_CONTEXT.md`, `docs/contribution/interface-specification.md`,
`docs/ARCHITECTURE.md` (new `features/diagnostics/` entry) and
`docs-site/content/mailbox.md`.

## Verification

`bun run format`, `bun run check` (1588 files), `bun run typecheck` (986 files,
0 errors / 0 warnings), `bun run build` (Chrome MV3) and the focused suites -
storage snapshot (11, including the four targeted-capture cases), delete→undo
integration (1), change-note gate (8, including the build-config and exclusion
cases), audit runner (22, including ordered output,
concurrency limits, executor failures and the declared-input roots that must
match real files), audit verdict cache (24, including declared-input narrowing,
invalidation, corrupt entries, the never-cached gates and the dead-entry
sweep), email-body
scrolling, email-label catalog (24, including assignment-only collisions),
delivery trace (8 + 3 batching), AI detection (52), sanitizer suites (101 across
three files) - all passing. `check-mock-restore`, `check-stale-caches` and
`check-storage-rmw` are clean with the new queue, lock and commit path.
`bun test scripts/bench/perf-lab.test.ts` reproduces the numbers above (6 cases);
it is run explicitly and is deliberately not part of the CI suite.

Both audit modes were executed end to end: `AUDIT_CONCURRENCY=1` and
`AUDIT_CONCURRENCY=4` each report 29/29 gates passing with the same ordered gate
report (the sole differences are the summary's elapsed time and concurrency
suffix). The table's timings come from those two runs.

The Delivery trace card was not visually inspected, and the EmailBody change is
verified by its component test (controls appear, hide and reappear on overflow)
rather than in a live page.

## Action-row fitting no longer re-measures on every DOM mutation

`responsiveButtonLayout` (`src/utils/ui/responsive-button-layout.ts`) observes
its own row with a `MutationObserver` (`childList`, `characterData`, and `class`
anywhere in the subtree) and re-fits from a coalesced `requestAnimationFrame`,
then runs a settle pass one frame later. Every one of those passes forced layout
several times over: `getClientRects()` per control to filter the visible set,
`getComputedStyle()` per control to read `flex-direction`, the row/container
`clientWidth`, then a write-then-`getBoundingClientRect()` measure. Opening a
message re-renders the whole reader area, so one tap paid that cost for **every**
fitted row in the view, twice.

Measured on the built Chrome extension (`app.html?view=mailbox`, 200-message
inbox, 1440×900, headed Chromium, focused tab, background throttling disabled;
`scratch/inp-mailbox.ts`, LoAF + `event` timing + a CDP sampling profile):

|                                                 | before                   | after (2 runs)                  |
| ----------------------------------------------- | ------------------------ | ------------------------------- |
| INP (worst interaction)                         | 328 ms                   | 200 ms / 168 ms                 |
| open-message tap                                | 264 ms                   | 200 ms / 168 ms                 |
| fitter self time in the window                  | 248 ms                   | 66 ms / 63 ms                   |
| forced `getClientRects`+`getBoundingClientRect` | 249 ms                   | 15 ms / 12 ms                   |
| worst interaction long frame                    | 255 ms (blocking 202 ms) | 143 ms / 123 ms (blocking 0 ms) |
| cold load → list painted                        | 2 645 ms                 | 2 502 ms / 2 390 ms             |

Handler time was already 1 ms: INP here is presentation delay. The fix is a fit
signature (`measureFitSignature`) recorded on every **committed** evaluation -
tier, row/container classes, candidate count, the two widths `groupWidth` is
derived from, and each control's class + text. An evaluation whose signature is
unchanged returns before touching the DOM, so the mutation storm from a row open
collapses to one layout read instead of a measure-and-write cycle. Font arrivals
(`document.fonts`) and `update()` clear the signature and always measure, because
neither shows up in the DOM. The observer still forces a measure for structural
attribute mutations (`hidden`, `data-action-tier`, the interior opt-in), since
those add or remove a control at an unchanged width.

What is left after the fix is rendering, not scripting: the remaining long frames
during a tap report 0–2 ms of style/layout and no blocking time, so the residual
presentation delay is the newly mounted reader's paint. That is out of scope here
and unmeasured beyond the frame breakdown.

### Verification

`bun run format`, `bun run check` (1641 files), `bun run typecheck` (0 errors /
0 warnings, 1014 files) and `bun run build` (Chrome MV3, 4.41 MB) all pass. The
focused suites pass: `responsive-button-layout-performance` (which pins one
direction read per control per evaluation, and one width measurement per control
per fitting step), `action-btn-gap`, `action-btn-tiers` and
`visible-button-layout` - 25 tests, 0 fail.

Not verified: the browser visual fitting checks. `check:responsive-button-layout`
runs a GENERATED copy of the fitter (`tests/visual/preview-responsive-button-layout-module.js`),
and that copy cannot be regenerated here - the generator pins Bun 1.4.4 and the
environment runs 1.4.5, so `generate-responsive-button-layout-module` (and its
`--check`) refuse. The module in the tree predates this change, so a run of the
visual check would exercise the OLD fitter and prove nothing about this one
(it does pass, 24/24 panels, on that stale copy). Regenerate it under Bun 1.4.4
and re-run `check:responsive-button-layout` before treating the fitting as
visually verified. No visual inspection of a fitted row in the extension was
made either. The fit signature's coverage of class-only restyles - a label whose
class changes its metrics without changing its text or the row width - is
reasoned, not measured.

### Injected-UI host is restyled only when it was stripped

`applyHostStyle` (closed-shadow host for every injected button, chip, tooltip,
popup and panel) ran `host.style.cssText = HOST_STYLE` - a ~330-character reparse
that also wipes and re-applies ~40 theme/typography custom properties. It was
called unconditionally from `getOrCreateShadowRoot()`'s existing-host branch, so
**every** injected-UI append restyled the host, and `protectShadowHost()` (the 4 s
runtime tick) did the same. A breakpoint on the built function counted **43 calls
on a 38-node page and 46 on a 15,039-node page** in one 12 s session with a
7-field form - not one per page load, one per UI element.

`hostStylesIntact()` now checks the five properties we actually depend on
(`position`, `display`, `visibility`, `opacity`, `z-index`, all inline with their
`!important` priority) and `ensureHostStyled()` rewrites only when one is missing
or overridden. The site-stripping guard (`startHostGuard`) uses the same predicate
instead of checking `display`/`visibility` alone, so a site that clears the whole
inline style still gets it back - that path is stricter than before, not looser.
Creation and re-attachment keep the forced write.

Measured with `scratch/host-page-perf.ts` (dev build, headed Chromium, fixture
host page, CDP profile attributed by code position + breakpoint call counts):

| pass (nodes)                 | style writes before → after | style-write self ms before → after | content-script total before → after |
| ---------------------------- | --------------------------- | ---------------------------------- | ----------------------------------- |
| base (38)                    | 43 → 1                      | 68.9 → 0.6                         | 270.7 → 200.2                       |
| bulk (15,039)                | 46 → 1                      | 64.8-75.0 → 0-0.6                  | 350.8 → 249.1                       |
| bulk + churn                 | 46 → 1                      | 65.7-67.2 → 0.6                    | 370.5 → 251.0                       |
| idle frame (15,015, no form) | 0 → 0                       | 0 → 0                              | 24.4 → 25.7                         |

The write was flat in page size (~1.5 ms per call on both a 38-node and a
15,039-node page), so the saving is proportional to how many UI elements a page
mounts, not to its DOM. `dom-pierce`'s `queryAllDeep` (60.8-75.9 ms on the same
page) is now the largest content-script cost and is untouched here.

**Verification:** `bun run format`, `bun run check` (1641 files, 0 warnings),
`bun run typecheck` (0 errors / 0 warnings, 1014 files) and `bun run build`
(Chrome MV3) pass. `bun run check-change-notes` passes. Not verified: no visual
inspection of the injected buttons/tooltips after the change - the harness proves
the UI mounts and fills (the fill path drives 7 fields) but not that the host
paints identically; the predicate is inline-property equality, and the "43 → 1"
count is the evidence that subsequent calls found the style intact.

### Deep shadow-surface walk: no element list, and it backs off on a static page

`hasAuthOrFormSurfaceDeep` materialised every element (`Array.from(root.querySelectorAll('*'))`)
just to find open shadow hosts. On a 15,015-node form-less document that cost **8.2 ms
per call**, and the top frame's 8 s shadow probe called it on every tick - the single
largest thing an idle frame's content script did (16.8-18.3 ms of a 24-28 ms session,
~40 %).

Two changes:

1. `forEachElement()` walks the tree with `firstElementChild`/`nextElementSibling`
   pointers instead of building a NodeList. Same elements, no per-node allocation.
2. The 8 s probe backs off to one walk per 8 ticks (64 s) while the gate observer has
   seen **no** light-DOM mutation, because a static document cannot gain a new shadow
   host without one - only a form rendered _inside an already existing_ open shadow root
   can appear unseen, and that is what the remaining periodic walk covers. Any mutation
   restores the 8 s cadence, and the boot, gate-message, focus and mutation checks are
   untouched.

Measured with `scratch/host-page-perf.ts` (dev build, fixture host page, in-frame
micro-benchmark of the real minified function + breakpoint call counts) and with
`scratch/walk-bench.ts` (isolated parts on a 15,005-node document):

|                                                                 | before                                          | after                            |
| --------------------------------------------------------------- | ----------------------------------------------- | -------------------------------- |
| per call on a 15,015-node form-less document                    | 8.2 ms                                          | 4.9-5.3 ms                       |
| native `querySelector('form, input, select, textarea')` (floor) | 1.8-2.2 ms                                      | 1.8-2.2 ms                       |
| shadow-root discovery                                           | 6.7 ms (`querySelectorAll('*')` + `Array.from`) | 1.9-2.9 ms (pointer walk)        |
| probe walks in a 26 s statically idle session                   | one per 8 s tick (3)                            | 1 (at 8 s; none at 16 s or 24 s) |
| gate deep-scan calls, form page (38 nodes)                      | 2                                               | 2                                |

`walk-bench.ts` also pins parity: on a document with nested open shadow roots the pointer
walk enumerates exactly the hosts `querySelectorAll('*')` does, and the light-DOM query
still misses a password field that lives inside a shadow root.

The remaining floor is the native query plus the traversal (~3-5 ms); the walk still has
to visit every element to be sound about shadow hosts.

**Verification:** `bun run format`, `bun run check` (1641 files, 0 warnings),
`bun run typecheck` (0 errors / 0 warnings, 1014 files) and `bun run build` (Chrome MV3)
pass. `bun run check-change-notes` passes. Not verified: no unit test covers
`hasAuthOrFormSurfaceDeep` (the module has none), and no e2e run was made - the parity
check above and the fixture-host traces are the evidence. The idle-frame session length
changed from 12 s to 26 s to cover three probe ticks, so its whole-session totals are not
comparable with the earlier run; the per-call cost and call times are.

### Shadow/iframe piercing discovers hosts once per call, not once per selector

`dom-pierce.ts` found shadow hosts with `Array.from(root.querySelectorAll('*'))` -
a full element materialisation of the whole root - inside `queryAllDeep`,
`collectFormsDeep` and `collectInputsDeep`. `collectFormsDeep` paid it **twice**
(once for `form`, once for `iframe`) and `collectInputsDeep` once more, so a single
form+input scan over a 15 k-node page did three whole-document walks on top of the
native queries. That is the 66-79 ms the host-page trace attributed to
`queryAllDeep` / `collectFormsDeep` / `collectInputsDeep`.

All collectors now share one discovery step: `collectPiercedRoots()` walks the
tree once with `firstElementChild`/`nextElementSibling` pointers (no NodeList, no
`Array.from`), collecting open shadow roots up to the same 10-level cap, and each
collector then runs just its own selector against those roots. NodeLists are
iterated by index instead of spread into `push`, and hosts are pushed reversed so
discovery order still matches the old recursion.

Measured with `scratch/host-page-perf.ts` (dev build, fixture host page, breakpoint
call counts + in-frame micro-benchmark of the real minified walk):

|                                                 | before                                            | after                                      |
| ----------------------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| whole-document walks per forms+inputs scan      | 3                                                 | 0 (`querySelectorAll('*')` no longer used) |
| profiler self time attributed to `queryAllDeep` | 60.3-71.7 ms                                      | 0 (pattern gone)                           |
| pierce walk per call, 15,039 nodes              | - (3 materialisations, ~6.7 ms each in isolation) | 2.4-5.6 ms                                 |
| pierce walk total per 12 s session (25 calls)   | 66-79 ms                                          | ~28 ms                                     |
| content-script total, 15 k-node pass            | 248.3 ms                                          | 199.2 ms                                   |

`scratch/walk-bench.ts` isolates the parts on a 15,005-node document: the old
`querySelectorAll('*')` + `Array.from` discovery is 4.4-6.7 ms per root, the pointer
walk 1.9-2.9 ms.

What is left at the top of the same trace: the shared `forEachElement()` helper at
29.5-32.4 ms, called once per added node by `nodeHasFormSurface()` during a 5,000-node
injection (each call walks that node's small subtree - not a document walk, and it was
`querySelectorAll('*')` per node before this change), and the action-row fitter at
~24 ms.

**Verification:** `bun run format`, `bun run check` (1641 files, 0 warnings),
`bun run typecheck` (0 errors / 0 warnings, 1014 files), `bun run build` (Chrome MV3)
and `bun run check-change-notes` pass. Not verified: no unit test covers
`dom-pierce.ts` (none existed before either) and no e2e run was made; discovery-order
preservation and shadow-root coverage are reasoned from the code plus the earlier
parity check in `scratch/walk-bench.ts`, not asserted by a test. The churn pass read
289.8 ms against 238.1 ms before - that run carries an unrelated 41.6 ms
promise/GC node, so treat the churn delta as noise; the no-churn pass and the
per-call measurements are the signal.

### One shared pointer walk, with a test that pins shadow-root discovery

The allocation-free walk that replaced `querySelectorAll('*')` in the auth probe had
been copied into `dom-pierce.ts`, so two copies of the same traversal could drift
apart. It now lives once in `src/utils/dom/element-walk.ts` (`forEachElement`) and both
`entrypoints/content/content-frame-gate.ts` and `features/intelligence/dom-pierce.ts`
import it; the walk's body is unchanged, so the measured per-call costs stand.

Deduplicating it exposed a correctness bug that was invisible in the browser: the
boundary test was `root instanceof Element`. `Element` is a loader global, not a given
(`typeof Element === 'undefined'` under Bun, and it is the wrong constructor for
elements from another realm), so the call threw `ReferenceError` and
`hasAuthOrFormSurfaceDeep`'s catch turned that into `true` - "assume there is a form".
`tests/unit/entrypoints/content/form-surface-mutations.test.ts` failed on exactly that
(`nodeHasFormSurface(<p>)` returned `true`) before the fix and passes after it. The
walk now decides by `nodeType === 1`, which needs no global and is realm-agnostic.

New `tests/unit/features/intelligence/dom-pierce-shadow-roots.test.ts` (jsdom, 6 tests)
pins the behaviour the walk has to preserve: it enumerates exactly
`querySelectorAll('*')`'s elements in the same order from a document, an element root
and a shadow root, never visits the root itself; and on a page with two shadow hosts,
one nesting a second open shadow root, `queryAllDeep`, `collectFormsDeep` and
`collectInputsDeep` each return matches from every root in document order
(light DOM -> host-a -> nested -> host-b -> leaf), with `collectInputsDeep` still
filtering hidden/submit inputs and both collectors still deduped.

**Verification:** the new file plus `form-surface-mutations.test.ts` pass (11 tests,
0 failures), `bun run format`, `bun run check`, `bun run typecheck`, `bun run build`
(Chrome MV3) and `bun run check-change-notes` pass. Not re-measured: no performance
claim is made here - the traversal is byte-for-byte the one already measured, only its
root-boundary predicate changed.

### Pre-injection attribute records: one scratch `<span>`, no subtree walk

`isFormSurfaceAttributeChange` runs once per attribute record the runtime's
`document.body` observer receives, and it only runs at all while the injected
buttons are absent (`!autoFillButtonsInjected`) - the boot window, a post-SPA-nav
window, and pages where no form is ever matched. Measured on a class/style churn
fixture (50 nodes x 1 class + 2 inline styles per frame, 150 records/frame, 120
frames, `autofillFeatureEnabled=false` so the runtime and its observer stay alive
with no buttons), it cost two things per record: a `createElement('span')` to
parse the old inline style, and `nodeHasFormSurface()`'s deep
`hasAuthOrFormSurfaceDeep()` walk for every target that was not itself a surface
(84 % of the fixture's nodes).

Both were avoidable. The old-style parse now reuses one detached `<span>` per
document (a module-level `WeakMap<Document, HTMLElement>`, so an iframe's scratch
element dies with its document) instead of allocating a fresh element per record,
and an attribute record is now tested against the selector on the changed element
only (`isSurfaceAttributeTarget`). An attribute mutation cannot insert nodes, so
the subtree it "reveals" already existed: the deep walk was answering a question
that record could not change, and the childList path (`nodeHasFormSurface`) still
asks it for arriving subtrees.

Before/after, per 120-frame window (~18 000 records, 12 000 of them `style`):

| measure                                     | before           | after          |
| ------------------------------------------- | ---------------- | -------------- |
| runtime self time in the window             | 44.7 / 49.3 ms   | 38.4 / 39.0 ms |
| per batch (150 records)                     | 0.37-0.41 ms     | 0.32-0.33 ms   |
| `isFormSurfaceAttributeChange` self         | 13.45 / 12.74 ms | 5.02 ms        |
| deep walk (`forEachElement` + pierce roots) | 8.8 ms           | 0              |
| `createElement` in the window               | 396 (all spans)  | 0              |
| spans per frame                             | 15.8             | 0              |
| long tasks / LoAF                           | 0 / 0            | 0 / 0          |

Reproduce with `PRE_ONLY=1 MODE=churn bun scratch/host-page-perf.ts` (gitignored
harness); `scratch/host-page-churn-pre.json` holds the raw pass results.
`Document.createElement` is counted exactly by wrapping the prototype inside the
content script's own world, so "0" is a measurement, not an inference.

**Known limit / behaviour change:** a container that merely _holds_ a form no
longer forces a rescan when its own `class`/`style` changes (that is exactly the
walk that was removed). A form revealed by restyling an ancestor is still found by
the 4 s form-watch tick, which calls `findSignupForm()` and re-injects, and any
newly inserted subtree still arrives as a childList record that takes the deep
path - so the worst case moves from "immediate rescan" to "next 4 s tick".

**Verification:** `bun run typecheck` (0 errors), `bun run format`,
`bun run check` (one pre-existing, unrelated `organizeImports` finding in
`src/ui/views/mailbox/MailboxView.svelte`, which is part of other uncommitted
work in this tree), `bun run build` (Chrome MV3), `bun run check-stale-caches`,
`bun run check-change-notes`, and
`tests/unit/entrypoints/content/form-surface-mutations.test.ts` (7 tests) - two
added there pin the new contract: an attribute record on a wrapper that contains a
form is not a surface change while the same wrapper still is when it arrives as a
node, and the reused scratch element does not carry one record's `oldValue` into
the next. Not verified: no e2e run, and the "revealed ancestor" regression case
was reasoned from the observer's call sites, not exercised in a browser.

### One document-wide mutation observer instead of three

`content-runtime.ts` opened two MutationObservers over the page (`document.body`:
the surface scan with the eight-attribute filter, and the disposable-hint scan
with `childList` only) and `dom/shadow-dom.ts` opened a third over
`document.documentElement` for the injected host guard. Each observer kept its own
record queue and ran its own callback for every batch the page produced.

New `src/entrypoints/content/dom/document-mutations.ts` owns one observer on
`document.documentElement` and one delivery loop. Features subscribe with
`observeDocumentMutations(listener, { attributes })` and receive an unsubscribe
function; the observer is rebuilt only when the wanted attribute set changes and
disconnected when the last subscriber leaves, so the surface scan's filter is paid
for only while it is subscribed. `content-runtime` registers its surface handler
(attributes, old values) and its added-node handler (childList), and the host
guard registers through the same hub. The gate script keeps its own observer: it
runs before the runtime bundle exists and retires when the runtime takes over.

Measured with the gitignored harness (pre-injection window, 120 batches, both
builds run back to back in one browser session, `MUTATE_CHILDREN=1
CHILD_NODES=N MODE=churn`, extension-owned nodes appended and removed per frame so
nothing else in the runtime reacts):

| workload                                  | records/batch | runtime self, before | after   | delta        |
| ----------------------------------------- | ------------- | -------------------- | ------- | ------------ |
| 20 nodes/frame                            | 40            | 83.9 ms              | 69.5 ms | -17%         |
| 20 nodes/frame (repeat)                   | 40            | 14.0 ms              | 17.7 ms | inside noise |
| 200 nodes/frame                           | 400           | 124.3 ms             | 97.1 ms | -22%         |
| attribute churn (the previous fix's load) | 150           | 53.3 ms              | 51.3 ms | -4%          |

Deliveries were counted in the same runs: 25 hub deliveries for 25 batches after
the change, against one callback per observer before. The no-churn baseline of
each pass is 0-1.5 ms of runtime self, so the delta is the batches and not idle
scan work. `scratch/hub-ab/*.json` holds the raw pass results; the harness gained
`MUTATE_CHILDREN`/`CHILD_NODES` (childList-only churn) and a `hubDeliveries`
count for this.

**Known limits:** a subscriber receives the batch as queued, attribute records
included, so it must check `record.type` itself (the added-node handler
short-circuits on an empty `addedNodes`, as before). Rebuilding the observer (the
first subscriber that wants attributes, or the last one leaving) disconnects and
re-observes, which drops a batch queued but not yet delivered; subscriptions
change only at boot and when the injected host is first created, and that host is
created from a scan that is already running on a delivered batch. The
feature-local observers (`username-recovery`, `multi-step-otp`,
`email-domain-recovery`) watch one form, not the document, and are untouched.

**Verification:** `tests/unit/entrypoints/content/document-mutations.test.ts` (4
tests: one batch per subscriber through one observer, unsubscribe stops
delivery, no observer while nothing is subscribed, observer rebuilt only when the
attribute set changes) and `form-surface-mutations.test.ts` pass together (11
tests); `bun run format`, `bun check --no-script --project
./tsconfig.ts-only.json` (1 034 files), `bun run build` (Chrome MV3),
`bun run check-stale-caches` and `bun run check-change-notes` are green. At the
end of the session `bun run typecheck` (svelte-check) and `bun run check` (Biome)
reported four findings confined to `src/ui/blocks/layout/AppShell.svelte`,
`src/ui/views/mailbox/mailview.svelte`,
`src/ui/blocks/addresses/MailboxNotificationButton.svelte` and
`src/ui/components/composites/EmailBody.svelte` - files another in-flight change
edited while this work ran; none is in a file this change touches, and both gates
were green over these paths earlier in the session. Not verified: no e2e run, and
the timings are the sampling profiler's self-time attribution - its run-to-run
spread is why the low-amplitude repeat is reported as unresolved instead of as a
win.

### One frame for every position tracker, reads before writes

Every injected button that follows a field (`dom/positioning.ts`,
`trackElementPosition`) owned its own `requestAnimationFrame`. A scroll event
scheduled one frame per tracker, and each frame ran its own cycle: resolve
`getComputedStyle` + read the field's rect for the visibility test, write the
button's `display` back on, read the field's rect AGAIN for the positioner, then
write `position`/`top`/`left`. Every button's writes invalidated the layout the
next button's reads then had to resolve, so a page with several followed fields
paid a per-tracker layout cycle on every scroll frame - and the tracker read the
same rect twice per frame for no reason.

The trackers now share one frame queue (`frameJobs` / `runFrame` /
`scheduleFrame`) with four phases: `measure` (visibility + the single rect, read
once and reused by the positioner), `reveal` (display write), `place` (the
positioner's own reads), `commit` (position and final visibility). All reads of a
phase finish before the next write phase starts, so the whole page resolves
layout once per frame instead of once per button. `reveal` also skips the write
entirely when a button's display state is unchanged (`displayState`), which is
every steady-state scroll frame, so the layout `measure` just read stays valid
through `place`. The rect reuse is safe because the button is `position: fixed`
and appended to `body`: its own display change cannot move the field it points
at. `getComputedStyle` is now only paid for an element with a non-zero box (a
zero box is `display: none` and the style cannot change that answer).

Workload: `SCROLL_CHURN=1 MODE=churn` in `scratch/host-page-perf.ts` - the
signup fixture with the runtime's injected UI, a 3 000 px spacer, and a real
`window.scrollTo` alternating between two offsets on each of 120 frames (≈2 s,
matching the no-scroll baseline's wall time). The injected UI lives in a CLOSED
shadow root, so the page world cannot see the buttons; the harness therefore
proves engagement and counts the work in the extension's own execution context
via CDP `Runtime.evaluate` on that context's id, patching its
`Element.prototype.getBoundingClientRect`, `getComputedStyle` and
`requestAnimationFrame` (`trackerProbe` in the report). Two rounds, alternating:

| Per scrolled frame (extension world) | before     | after        | delta                                         |
| ------------------------------------ | ---------- | ------------ | --------------------------------------------- |
| `requestAnimationFrame` callbacks    | 9.88       | 2.94, 2.91   | -70%                                          |
| `getBoundingClientRect` calls        | 30.43      | 22.50, 22.13 | -27%                                          |
| `getComputedStyle` calls             | 16.93      | 13.00, 12.78 | -24%                                          |
| runtime self time, 2 s scroll window | 65.7, 54.6 | 44.4, 38.9   | -34% (mean over the 1.1-4.3 ms idle baseline) |

Seven trackers were live (the ~7 callbacks merged into one frame; the remaining
~2.9 are unrelated rAF loops in the runtime), which is why ~8 of the ~30 rect
reads disappear. The self-time ranges do not overlap across rounds, so the
direction holds; the magnitude is still a sampling profiler's self-time
attribution on the DEV bundle and should be read as ±10%.

**Known limits:** the scroll listeners are still one per tracker (plus one per
scrollable ancestor) - only the frame is shared, so a scroll event still
dispatches N listener calls before coalescing. A tracker queued after `runFrame`
snapshotted its job set runs in the next frame, as before. The frame is skipped
entirely once the last tracker is cleaned up. Not verified: no e2e run, no real
host page - the numbers come from the fixture and the dev build, whose mangled
locals are why the profiler markers (`positionTrackerFrame`,
`positionTrackerMeasure`) resolved to zero and the probe counters carry the
engagement proof instead.

**Verification:** `bun run format`, `bun run check` (Biome) on the changed file,
`bun check --no-script --project ./tsconfig.ts-only.json` (1 035 files) and
`bun run build` (Chrome MV3) are green; `scratch/scroll-ab/{before1,after1,`
`before2,after2}.json` hold the raw passes and `run.sh` reproduces them.

### Added-node surface probe: no deep shadow walk per appended node

`handleDocumentMutations` asked `nodeHasFormSurface()` about every element node a
page inserted. That predicate is `matches()` **or** `hasAuthOrFormSurfaceDeep()`:
it walks the arriving subtree for open shadow hosts and then their roots. A
framework that appends a container per frame paid a whole-subtree walk per frame,
and a page that inserts a block of rows pays it per node.

Added nodes now go through `nodeHasFormSurfaceShallow()`: the node itself, a
surface anywhere in its own light subtree, or a surface in its **own** open
shadow root. Hosts nested deeper are not descended. The gate script keeps the
deep walk - its answer is a one-shot boot decision, not a per-batch one - and the
removed-node path (which only runs while buttons are injected) keeps it too.

Workload: `MUTATE_CHILDREN=1 CHILD_NODES=200 CHURN_PAGE_NODES=1 MODE=churn` in
`scratch/host-page-perf.ts` - 200 **page-owned** rows (each a `div` with three
children) appended and removed per frame in the pre-injection window, so the
runtime and its observer stay alive with `autoFillButtonsInjected` false. That
delivers 400 childList records per batch, 25 batches / 10 000 records in the
counting pass and 24 000 added-node probes over the 120-frame timing window. The
existing extension-owned churn mode would have measured nothing here: those
nodes are skipped by the ownership filter before the probe runs, which is why
this run uses the new `CHURN_PAGE_NODES` flag. Two rounds, alternating:

| 120-frame window (≈2 s)              | before           | after            |
| ------------------------------------ | ---------------- | ---------------- |
| runtime self time                    | 195.8 / 178.8 ms | 134.2 / 149.4 ms |
| mean over the two rounds             | 187.3 ms         | 141.8 ms         |
| same window with no churn (baseline) | 0.7 / 1.7 ms     | 0 / 0.8 ms       |
| delta over baseline                  | 186.1 ms         | 141.4 ms         |
| ≈ per added node                     | 7.8 µs           | 5.9 µs           |

-24% (−25% over the idle baseline); the two rounds do not overlap. Attribution
is by construction: the only source difference between the two builds is that
one call. The profiler's `nodeHasFormSurface` marker reads 7.68 / 10.35 ms
before against 1.75 / 4.40 ms after, but it under-reports the walk because the
dev build inlines it into the added-node loop, whose marker carries most of the
delta.

**Known limits / behaviour change:** a form appended inside a shadow root two or
more levels below the added node is no longer an immediate rescan trigger. It is
still found by the scheduled scan (`findSignupForm` → `queryAllDeep`, which
pierces every root) and by the 4 s form-watch tick, so the worst case moves from
"immediate rescan" to "next scan tick". A surface in the node's own subtree or
its own shadow root is detected exactly as before.

**Verification:** `tests/unit/entrypoints/content/form-surface-mutations.test.ts`
(8 tests, one added: the shallow probe answers for the node, its light subtree and
its own shadow root, ignores extension-owned UI, and reports `false` for a host
nested two shadow levels down while `nodeHasFormSurface` still reports `true`).
`bun run format`, `bun run check` on the touched files, `bun check --no-script
--project ./tsconfig.ts-only.json` (1 035 files) and `bun run build` (Chrome MV3)
are green. Raw passes: `scratch/added-node-ab/{before1,after1,before2,after2}.json`
with `run.sh` reproducing them. Not verified: no e2e run and no real host page -
the timings come from the fixture and the dev bundle.

## Raw storage writes are gated

A raw `browser.storage.local.set/remove` skips the retry policy that
`writeWithRetry` / `removeWithRetry` (`src/utils/storage/storage-write.ts`) exist
to apply, so one transient failure reaches the caller as a lost write. Two sites
in `address-automation.ts` were found skipping it by hand, and nothing would have
caught the next one.

New `scripts/check-storage-writes.ts` (`check-storage-writes`, the 30th audit
gate) flags every raw `.storage.local.set(` / `.remove(` in `src/`, whatever the
receiver (`browser`, or an injected `ext` area that must be written through for
the same reason). It also closes a measurement gap the audit itself had: five of
the 56 sites are spelled across lines (`browser.storage.local` then `.set({`), so
a single-line `grep` for this class reports 51 and misses them.

The starting state is a count-per-file ratchet in
`scripts/baselines/storage-writes.txt` (`<path> <count> [# reason]`, counts may
only shrink): it recorded **56 sites across 21 files** when the gate landed, and
**7 across 4** after the removal sweeps below. One row carries a reason — the
deliberate exemption: `storageMonitor.ts`'s two `set({ storageQuotaWarning: false })`
calls, cosmetic best-effort writes in a permission branch. Every other row is
pre-existing debt and shrinks with `--update` as a site is routed through the
wrapper. Any NEW raw mutation — or one more in a listed file — fails the gate.

There is no path exemption and no listing mode: a baseline row with a reason is
the only way to declare a deliberate exception, and the wrapper's own module needs
none (it resolves the area and calls `set`/`remove` on it, never the raw name).

Known limits: a detached method (`const { set } = browser.storage.local; set(…)`)
is invisible (no such call site today); `.svelte` markup text counts as code, so a
docs string spelling the call would be a false positive, never a missed write; and
`storage.session` / `storage.sync` are out of scope because the wrapper resolves
`local` only. Covered by `tests/unit/scripts/check-storage-writes.test.ts` (12
cases: the scanner, the ratchet, and the shipped baseline covering every current
site).

### Removals routed through `removeWithRetry`

All 49 baselined removals now go through the wrapper. A first pass covered
`storage-keys.ts` (7), `app-state-restore.ts` (7), `vault-lock.ts` (5),
`view-handoff.ts` (5), and one each in `storage-snapshot.ts`, `search-history.ts`,
`favicon.ts`, `constants.ts` and `email-service.ts`; a file-at-a-time sweep then
finished the background handlers (`email-storage.ts` 3, `address-manager.ts` 2,
`message-handler.ts` 2, `latest-otp-shortcut.ts`, `periodic-checks.ts`,
`ai-detection.ts`, `webmcp/tools.ts`), `AppLayout.svelte` (4),
`use-retention-cleanup.ts` (2), `demo-mode.ts` (2) and `DiagnosticsView.svelte`.
Every feature handed a storage area passes `removeAreaOf(ext)` /
`removeAreaOf(deps.ext)`, so the remove half stays in the same store as the read
half; everything else uses the live area.

Behaviour differences worth knowing: a single-key remove is now sent as a
one-element array (`remove(['k'])` instead of `remove('k')` — identical to the
browser, and `removeWithRetry` needs the list), an empty key list is skipped
instead of round-tripping, and an awaited removal that fails now retries (bounded
at 350 ms of backoff) before rejecting with `StorageWriteError` wrapping the
browser error, where it previously rejected on the first failure. Existing
best-effort `.catch(() => {})` chains are unchanged apart from that delay.

The baseline now lists 7 sites, and none of them is a removal: the `set` writes
remain in `vault-lock.ts` (3: the lockout record and the rekey stash),
`email-storage.ts` (1: the `aiRescanProgress` probe), `message-handler.ts` (1: the
provider-failover marker) and the two exempt `storageMonitor.ts` flags. Routing
those is a separate judgement — each is a one-shot marker whose caller already
owns the failure path — so they stay as rows rather than being wrapped blind.

### Retry telemetry

`writeWithRetry` / `removeWithRetry` now count their retries by label and storage
key (`storageRetrySnapshot()`), because the 350 ms budget was reasoned and never
measured: `onRetry` is per call, so nothing saw the policy as a whole. A key that
never appears costs no budget; one that retries on every sweep is saying its
payload or its contention is wrong for the policy wrapping it.

The map is bounded and aged so a long-lived service worker cannot accumulate it
(the rule `check-stale-caches` enforces): entries expire 10 minutes
after their last retry, at most 50 keys are held (least recently retried
evicted), and `resetStorageRetryTelemetry()` clears it. Nothing logs per retry
and no UI reads it yet - the read side exists for tests and the perf bench, so
the signal stays free until a diagnostics surface asks for it.

### Injected-area parity, and two refreshed sources

The `removeAreaOf` parity test was mostly there already: the receiver test in
`tests/unit/utils/storage-write-retry.test.ts` asserts `this` is the injected
area's own object. What it did not assert - and now does - is that an injected
removal leaves the LIVE area untouched (the exact `areaOf` bug: a caller writes
into a store its test never looked at) and that an area without `remove` yields
no override, matching the write twin's fallback.

Two stale sources of truth were refreshed. AGENTS.md claimed 2,491 keys x 8
languages at 1,323 KiB; the dictionaries carry 3,371 keys and 1,848,573 bytes
(1,805 KiB). `audit/AUDIT_REPORT.md` was a 2025-01-20 snapshot whose god-file
counts no longer matched - it now states the snapshot date, the re-measured
counts (message-handler 1,255 -> 4,599 lines, AppLayout 5,884 -> 4,518,
background/index 1,185 -> 1,884, content/index 881 -> 289) and the current tree
size (1,288 tracked `.ts`/`.svelte` files, 316,411 lines), with a note to
re-derive any other count. That file is tracked but under the ignored `audit/`
directory, so no gate sees it.

### `toError` is shared, and two writes retry

`toError(error: unknown): Error` now lives in `src/utils/errors.ts` beside
`getErrorMessage`; `storage-write.ts` imports it instead of keeping a private
copy, and the two `browser.storage.local.set(patch)` calls in
`address-automation.ts` became `writeWithRetry(patch)`. The ~55 other inline
`error instanceof Error ? … : new Error(String(error))` normalizations are
untouched — adopting the helper at each one is a cross-file refactor, not part of
this fix.

### Repo root is guarded

`.codex-attachments/` was never in `.gitignore`, and eight attachment
screenshots/GIFs were staged as new files — one commit from permanent history.
They are unstaged (`git rm --cached`; the files stay on disk) and the directory is
ignored. The same rules now cover root junk: `/nul`, which a Windows "discard the
output" redirect (a redirect to the reserved device `nul`) creates as a real
multi-MB file at the root (7 MB had landed there), and
`bunext-*.tgz`, a package tarball that sat tracked-then-deleted at the root.

## Verification

`bun run format`, `bun run check` (1,778 files) and `bun run typecheck` (0 errors /
0 warnings, 1,119 files) pass, and `bun run audit` reports 29/30: every gate is
green except `check`, which fails on two UNTRACKED files another agent added while
this round was in progress (`scripts/e2e-native-workers.ts` and its unit test are
unformatted; both are outside this change set and were left alone).
`check-storage-writes`, `check-stale-caches` and `check-change-notes` are green.
The gate's unit file passes 12/12 and `storage-write-retry.test.ts` 27/27 (including
the two parity assertions and four telemetry cases) under `--isolate`, and the
suites the removals
touch pass under `--isolate`: `tests/unit/utils/` + `tests/unit/features/navigation/`
(2,053 tests), `tests/unit/entrypoints/background/address/` +
`tests/unit/features/backup/` (172 tests), and after the second sweep
`tests/unit/entrypoints/background/`, `tests/unit/features/demo/`,
`tests/unit/features/navigation/` and `tests/unit/features/settings/` (742 tests,
59 files). `grep -r 'storage.local.remove(' src` now returns nothing.

Not verified: the full `bun test` suite (4,669 tests), `bun run build`, and e2e —
this tree carries unrelated in-flight changes from other work, so only the touched
paths were checked. The routed removals were not exercised against a live browser
storage backend; the unit suites stub the area, so retry/backoff timing there is
asserted by `storage-write.ts`'s own tests rather than by these call sites. The 56-site count and the baseline are the gate's own scan
output, not a hand audit. The first `bun run typecheck` of this session crashed
while initializing svelte-check's `tsgo` provider (no diagnostics were printed);
the immediate re-run was clean, and it is reported as green on that re-run.

### The ratchet is closed, and its budget claim is now measured

Four follow-ups from the audit's ranked list. The first is a behaviour change; the
rest are the gate's own rules and its evidence.

**The last five raw writes are routed** - `vault-lock.ts` ×3, `email-storage.ts`,
`message-handler.ts` - which were the only baseline rows left without a reason.
`vault-lock.ts`'s three lockout writes (password and biometric paths) are the one
place where a lost write silently weakens a security control: a failed attempt
that never persists lets the next one start from a fresh counter, so the bounded
retry now applies there too (the existing `.catch` swallow is unchanged, so the
unlock flow still answers the same way). The other two are a fire-and-forget AI
re-scan progress counter and the `lastProviderFailover` marker.

`scripts/baselines/storage-writes.txt` is now **one row** - `storageMonitor.ts 2`,
the cosmetic quota-flag clear - down from 56 sites across 21 files when the gate
landed.

**A baseline row now REQUIRES its reason.** With the debt gone, an unreasoned row
could only mean nobody looked, so `unreasonedRows()` reports a row whose file
still has a site and the gate fails on it. `--update` still seeds a row for a new
site; the author then writes `# why` or routes the site through the wrapper. A row
whose site is gone is deleted rather than reported, and reasons still survive
`--update`, so the file stops being a list of counts and becomes a list of
decisions.

**`storage.session` / `storage.sync` are now a documented decision.** The gate
used to justify the exclusion with "the wrapper resolves `local` only" - a fact
about the wrapper, not about the failure class. The header now gives the real
reasons: `session` is memory-backed and dies with its context, so the disk-commit
race this wrapper absorbs cannot occur there and its genuine failures (invalidated
context, no access level) classify as `permanent`, which the retry loop refuses
anyway; `sync` is quota- and network-bound by the browser account, where a
rejection is a policy answer; and covering either needs the area seam plus its own
tests. The residual risk is written down with its hand-review list (vault-lock,
gesture tokens, view handoff, the sync mirror) instead of staying implicit.

**The 350 ms budget is measured, not derived.** Every existing test replaced
`sleep`, so the constants' arithmetic was proved and the wall clock was not. A new
case runs **eight concurrent writes** against an area that never succeeds on the
real `setTimeout` seam: each rejects with `StorageWriteError` after the full
attempt count, the whole batch finishes in **401 ms** - one 400 ms budget plus
timer slack, not eight budgets stacked - and the per-key telemetry reports
`retries: 3` with `totalDelayMs <= 400` for every key, so no call borrowed a
neighbour's budget. The lock-hold promise in the module header now has an
end-to-end observation behind it.

### The read side: an audit, not a gate

Reads stayed out of the wrapper on purpose. A scan of the **376
`storage.local.get(` sites in 134 files** says that was right for most of them and
wrong for a named subset. Five classes; only the last three are findings:

- **A - normalization.** `?? {}` / `|| {}` after a _successful_ read: the key is
  simply absent. The overwhelming majority; not a finding.
- **B - swallowed display read.** `catch { /* ignore */ } return {}`: the UI shows
  an empty state for data that exists (`field-maps.ts`, `clipboard-settings.ts`,
  `email-label-catalog.ts`, `tour-storage.ts`, `marquee-selection.ts`,
  `MessageFacts.svelte`, `IdentitiesView.svelte`, …). Recoverable, and visible.
- **C - a swallowed read feeding a WRITE: the data-loss class.** 83 of those 134
  files both read and write through the wrapper. `features/intelligence/storage.ts`
  is verified end to end: `loadSiteProfiles()` returns `{}` on any error, and
  `saveSiteProfileUnlocked()` builds the map it writes from exactly that call - so
  one read hiccup plus one profile save erases every other site profile.
  `search-history.ts`, `field-maps.ts`, `wizard-session.ts` and
  `blocklist-learn.ts` have the same shape in the same module. This is strictly
  worse than the write case the wrapper fixes: a dropped save is visible, a state
  rebuilt from nothing is not.
- **D - a swallowed read that invents a value.** `SettingsView.svelte:3491`
  restores the demo-mode switch with `.catch(() => ({ demoMode: !on }))`, so a
  failed read plus a failed write shows a state nobody ever stored.
- **E - a swallowed read that changes identity/authorization.**
  `message-handler.ts:563` drops the requested identity when `identities` cannot
  be read (the address is then created without it), and `vault-lock.ts:97`
  answers `{ mode: 'standard' }` on any error - that path fails closed at unlock,
  but "unreadable" and "not configured" are the same value.

Not done, deliberately: no fix and no gate. Class C needs a shared
`readWithDefault` that distinguishes absent from unreadable (and logs) before a
scanner could look for it, and a gate over class A/B would be pure noise.

### Verification (this round)

`bun run typecheck`: 0 errors, 0 warnings, 1,124 files. `bun x biome check` on the
changed files: clean after `--write`. `bun scripts/check-storage-writes.ts`: 2
sites across 1 file, 1 justified exemption, 0 new. `tests/unit/scripts/check-storage-writes.test.ts`

- `tests/unit/utils/storage-write-retry.test.ts`: **42/42** under `--isolate`
  (3 new gate cases, 1 new budget case). The suites the routed writes touch:
  **122/122** across 15 files (`tests/unit/utils/vault-*`, `crypto-vault-locked`,
  `email-storage-*`, `message-handler*`) under `--isolate`.

Not verified: the full `bun test` suite, `bun run build` and e2e - this tree still
carries other work in flight. The budget case measures one event loop on this
machine (401 ms observed against a 400 ms budget + 300 ms slack); a loaded CI box
has the slack, not a guarantee of proportionality. The routed writes were not
exercised against a live browser storage backend. The read-side classes are a
reading of the scan and of the named sites, not a departmental census: the 83-file
figure is "contains both a `local.get` and a `writeWithRetry`", which over-counts
call pairs.
