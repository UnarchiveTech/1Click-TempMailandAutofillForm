# Brave page-opening and navigation CPU review

Review date: 2026-10-25. This continues the [other-page CPU review](Other-Pages-and-Background-CPU.md)
and distinguishes startup, initial page mounting and settled work. Status below
refers to active code; measured runtime evidence is scoped to isolated Brave.

The follow-up [cold startup and native tab-visibility review](Brave-Cold-Startup-and-Tab-Visibility.md)
documents deferred sibling-view imports, real tab hide/return checks and the
remaining limits of fresh-process startup capture.

## Confirmed contracts

### PERF-NAV-001 — Share immutable icon geometry

**IMPLEMENTED.** `src/ui/components/icons/Icon.svelte` holds `ICONS`,
`CHEVRON_DIR`, `CHEVRON_PATH` and the `gitHub` alias in its module script.
Previously the compiled component factory allocated the entire catalog for
every icon instance. New list mounts repeated that allocation for selection,
edit, delete and other glyphs. The built output now declares the catalog outside
the component factory. Instance-specific props, derived markup, unknown-icon
fallback, probe flag and SVG attributes remain per instance. No paths,
directions, FILL variants or animations change. Shared geometry does not mean
shared SVG elements.

### PERF-NAV-002 — Back off completed cold favicon failures

**IMPLEMENTED.** `FaviconImage.svelte::fetchFaviconChain` records a failed
completed chain through `setFaviconCacheError`, including a cold miss. Previously
only stale-icon revalidation wrote that error, so remounting a missing icon
immediately repeated its entire candidate chain. Revalidation no longer writes
the same failure twice. Preserve the existing 24h TTL and resolution-version
checks; expiry, an obsolete version or explicit clear permits retry. An
effect-owned lookup cancelled before finishing does not create a failure record.
An error recording backoff is logged without withholding the visible fallback.

`favicon.ts` serializes all cache writers with `favicon_cache_lock`, including
success insertion/error removal, failed-domain writes, expired-error pruning and
clears. Read live data inside the lock; do image conversion before locking.
Otherwise simultaneous failures or successful loads can overwrite other
domains' entries, undermining the backoff. Reads that need no pruning remain
ordinary reads. Existing quota checks, data-only image rendering, guarded fetch
order, stale-success display, host isolation and explicit wipe remain intact.

### PERF-NAV-003 — Fit offscreen Activity actions when needed

**IMPLEMENTED.** `ActivityExplorer.svelte` opts its event action groups into
`ButtonGroup.deferUntilVisible`. All timeline entries, buttons, labels, actions
and keyboard targets remain mounted with their normal CSS tier. The shared
`visible-button-layout.ts` wrapper starts the existing fitting action on first
intersection (viewport root with160px vertical root margin), keyboard focus or
pointer down. It disconnects its intersection observer once started and keeps
normal fitting active until teardown. Destruction before visibility prevents
late callbacks from starting work. Without IntersectionObserver, fit immediately.

Ordinary ButtonGroups retain immediate initialization. Tier, stacking and
deferral choice are fixed for the mounted group. The responsive fitting
algorithm, measurements after initialization, gap ratios, dimensions, restoring
behavior and generated preview module are unchanged. No chart/view animations
are removed. This changes when offscreen rows start measurement, not what their
controls do or which records can be reached.

## Method and attribution

The ignored `.wxt/profile-other-pages-cpu.ts` uses the actual Chrome-target
build in installed Brave with a fresh profile, synthetic25 addresses,
40 identities,40 saved logins and100 Activity events. It keeps a1440×900
viewport and explicit foreground override. Automatic provider polling is
disabled in the fixture only. Unavailable synthetic `.example.test` favicon
hosts intentionally exercise failures; counts are a missing-icon stress case,
not a prediction for a user whose icons are already cached.

The navigation mode reloads once before the sequence, then sends ordinary view
handoffs without document reloads. Each case records the first3seconds and the
next4seconds separately, with a continuous browser timeline and JS profile.
Counts include explicit geometry reads, animation frames, Intl construction,
messages, mutations, style/layout passes and long tasks. Percentages are
renderer main-thread TaskDuration/elapsed time relative to one core, not total
Brave/extension process CPU. Trace nesting and tracing overhead prohibit adding
overlapping event durations or treating one run as a universal improvement.

Before these changes, two Saved-logins visits made191 and189 `fetchFavicon`
messages. After icon sharing and cache/backoff corrections, its repeated visit
made0. The matched run retained all40 login rows. This directly verifies removed
redundant work; initial rendering and missing-icon first attempts still cost CPU.

A real sidebar click to Activity independently showed102 fitted groups,100
below the viewport. Before offscreen deferral, the first3seconds contained873
layout passes,470 explicit bounding-rect calls and404 fitting-state attribute
writes; that sample reported58.54% task-time share. It settled near1.92% in the
following4seconds. This is an initial-mount burst, not proof of a permanent
observer loop. Do not classify every frame during chart/view transitions as a
bug merely because it performs work.

After offscreen deferral, the identical Activity-only sidebar-click route
recorded87 layout passes,70 explicit bounding-rect calls and4 fitting-state
writes in its initial3seconds (26.16% task-time share), then1.19% and no explicit
rect reads during the next4seconds. The before sample already included the
icon/favicon corrections; this comparison isolates the later Activity change
within the limits of two traced runs. Counts and timings remain workload- and
runtime-dependent; ordinary chart mounting/animation still performs work.

Native keyboard verification found all100 event action buttons mounted. Of101
ButtonGroup elements (event actions plus the filter group), only1 had started
fitting before scrolling. Programmatically focusing the final native button
produced real focus/scroll events and initialized its group. Pressing Enter
through the browser keyboard opened Mailbox. The four unit tests separately
prove focus starts fitting even before an intersection callback arrives.

The final repeated sidebar/handoff verification also confirmed40 Saved-logins
rows,194 first-visit missing-icon fetch messages and0 on the repeated visit.
That first cold chain is retained intentionally. Six final samples kept the
document visible; settled task shares ranged1.17–1.98%. Final Activity samples
from that broader sequence still include outgoing-view work and are not used
as substitutes for the matched Activity-only comparison above.

Handoff runs for Mailbox after About left the About utility tab active. Those
cases are excluded from Mailbox performance conclusions. Diagnostics' Settings
parent sidebar state is expected in the split layout. A failed first sidebar
probe used a whitespace-sensitive locator; it provides no passing evidence.
A preliminary final probe changed `autofillTab` without the required view
handoff and stayed on Identities. Its purported Saved-logins samples are
excluded. The final verified run supplies the view/timestamp/tab together and
records40 login rows; that rendered count was checked before interpreting its results.

## Verification and remaining limits

Functional regressions cover cold failure/remount/expiry, cancelled unfinished
lookups, concurrent different-domain success/error preservation, cached-icon
anti-flash, fallback order, icon class/direction/filled/alias independence,
deferred fitting, immediate keyboard initialization, late callback teardown and
the no-IntersectionObserver fallback. Existing catalog and theme/color tests
remain applicable.

Evidence files are `.wxt/nav-cpu-switches-before*`,
`.wxt/nav-cpu-switches-after*`, `.wxt/nav-cpu-activity-inspect-click*`,
`.wxt/nav-cpu-final-verified*` and `.wxt/nav-cpu-activity-final*`.
These diagnostics contain synthetic data. Personal browser profiles were not
used. Firefox/Safari builds do not establish Firefox/Safari runtime CPU results.

Validation:82 focused tests/371 assertions passed across7 files (favicon
utilities/component, icon rendering/catalog/variants, visible fitting and
ButtonGroup colors). Typecheck reports zero errors/warnings across921 files.
Formatting/check pass, audit passes28/28 gates, and Chrome/Firefox/Safari builds
are fresh. The original responsive-button-layout implementation and generated
fitting preview were not edited.

**UNVERIFIED:** attribution of the original isolated11.96%/36.37% settled
outliers. The traces confirm separate repeated-work sources and page-mount
bursts; they do not prove those original samples had the same cause. Real-data
workloads, total native process/GPU load and enabled remote integrations remain
outside this scoped result.
