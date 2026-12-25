# Other pages and background CPU review

Follow-up: [Brave opening and page-switch CPU](Brave-Navigation-CPU.md) separates
mounting from idle work and records shared icon geometry, missing-favicon
backoff/cache-write exclusion, and visibility-owned Activity action fitting.

Review date: 2026-10-25. Status: **IMPLEMENTED** source changes, with scoped
isolated-Brave profiling. This extends the [mailbox CPU review](Mailbox-CPU-Profiling.md).

The 2026-10-26 [persistent-restart follow-up](Brave-Cold-Startup-and-Tab-Visibility.md#perf-restart-002--reschedule-activity-polling-without-reloading-its-data)
separates Activity's interval-rescheduling effect from visibility-owned data
loading. Hydrating/changing a polling preference no longer reloads the snapshot;
scheduled polls and initial/resumed loads remain available.

## Confirmed work and implementation

| Contract       | Active source and behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PERF-OTHER-001 | `TotpBadge.svelte` previously imported a key and signed the same30second TOTP every second. Now retain one result per mounted badge/secret/period and use `useCurrentTime` only for countdown progression. Keep the ring's geometry, colour and300ms transition. Changed periods/secrets invalidate pending results; teardown ignores late crypto completion. Static fallback/copy behavior remains.                                                                                                                                                                                            |
| PERF-OTHER-002 | `ActivityView.svelte` combines its workspace `active` prop with document visibility. Hidden pages stop refresh loops and queued storage snapshot refreshes, ignoring expensive storage-triggered updates. Lightweight dashboard/refresh preferences still update. Returning loads fresh analytics/events/addresses/storage and resumes the configured loop. `ActivityExplorer.svelte` receives that effective active state and suspends its60second filter clock too. In-flight native requests are not cancelled.                                                                              |
| PERF-OTHER-003 | `background/index.ts::setupUnreadBadge` serializes badge refreshes through one promise chain, retaining at most one queued pass behind the running pass. Bursty changes coalesce but receive a trailing fresh storage read. Successfully painted global text/colour are cached for that worker lifetime; failures never update the cache. Startup therefore still performs the first paint. Tab-specific autofill badges remain separate. Non-local storage events cannot trigger this local-storage calculation. Unread counting, near-expiry precedence and countdown scheduling stay intact. |
| PERF-OTHER-004 | `SearchBar.svelte` observes the actual input's intersection, stopping its rotating-hint timer while the control is clipped/offscreen or its workspace is hidden. Intersection resumes the existing animation. No observer is created for a static placeholder; unsupported IntersectionObserver retains original behavior. Existing focus/document/reduced-motion conditions and animation timings are retained.                                                                                                                                                                                |
| PERF-OTHER-005 | `scroll-gutters.ts::observeScrollGutters` retains its observers, discovery, measurements and symmetric-inset calculations. It writes `--scroll-base-padding`, `--scrollbar-space`, `data-scroll-balanced` and frame `--scroll-edge-space` only when their values differ, avoiding redundant style mutations and secondary dialog-observer scans after clock/placeholder text updates. Cleanup and actual geometry changes still write/remove the same properties.                                                                                                                               |

These changes do not modify responsive button fitting, mail-provider polling
intervals, renewal/retry deadlines, notification policies, clipboard purge
alarms, background cleanup schedules or animation designs.

## Discovery and profiling scope

Inspected timer/observer owners across UI, features, utilities and the
background entrypoint. Existing one-shot expiry/mail polling alarms, bounded
retry delays, user-started rescan/export progress timers, frame-batched layout
work and ordinary empty idle views were not replaced with new scheduling.

The ignored `.wxt/profile-other-pages-cpu.ts` loads the real Chrome-target build
in a fresh installed-Brave profile. Synthetic fixtures include25 addresses,
40 identities,40 saved logins, one authenticator details dialog,100 recent
activity events and local mail metadata. Cases cover Addresses, the three
Autofill tabs, authenticator details, Organize, Automation, Activity, Settings,
Diagnostics and About. It does not cover every dialog, large populated
automation-rule lists, live provider traffic or enabled WebDAV/AI services.
Automatic mail polling is disabled in the idle fixture, not in product code.

Each final page sample settles for2.3seconds and measures7seconds. The reported
percentage is CDP renderer main-thread TaskDuration divided by elapsed time,
relative to one core; it is not an OS process CPU reading or the total extension
CPU. Instrument Intl, geometry, animation-frame, HMAC and selected extension API
calls. A dedicated CDP client holds foreground focus during these comparisons;
native visibility checks must first disable it. Samples that inadvertently
became hidden and earlier incomplete startup/control-discovery runs are
excluded. Timing differences in a single short sample are not a measured
universal performance gain; deterministic redundant-work counts are the
stronger evidence here.

## Initial confirmed before/after evidence

In the same20-write synthetic read-state burst, the old worker performed60
storage reads,20 global badge-text paints and20 global colour paints. With
serialization and successful-paint caching, the first follow-up performed24
storage reads and no redundant text/colour paints. Both returned the same global
badge text, `1`. These are actual native extension API calls in the isolated
worker, with no uploaded messages or real credentials. The unchanged20 alarm
lookups belong to existing countdown reconciliation and are not represented as
eliminated.

The authenticator details sample initially performed7 key imports and7 HMAC
signatures in7seconds; the first follow-up performed1 of each when crossing a
30second boundary. Ring animation still runs, so fewer crypto operations alone
do not establish an equivalent reduction in whole-renderer CPU. Several idle
pages already performed negligible recurring script work; that is a reason to
retain them, not evidence that all pages had the same bug.

## Functional verification and limits

The final controlled behavior run is
`.wxt/other-cpu-behavior-controlled-behavior.json`. It uses the native extension
and real HMAC implementation, with a controlled page clock after the CPU samples.

| Check                            | Observed result                                                                                                             |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Same authenticator period        | Code remained533774, remaining seconds changed4→1 and SVG offset49.0083→54.6631, without another key import                 |
| Next authenticator period        | Code changed to583301, matching generateTOTP at the supplied clock; exactly one additional key import                       |
| Badge changed, not merely cached | Clearing unread metadata cleared the badge; custom colour became RGBA18,52,86,255; restoring unread metadata restored text1 |
| Visible Activity refresh         | Analytics request count14→16 across the controlled31second advance                                                          |
| Hidden Activity state            | Count stayed16 across a controlled65second advance; no rotating-hint text change                                            |
| Activity resumed                 | Count16→18 immediately after the visible-state event                                                                        |
| Real geometric clipping          | In a diagnostic clipped host, Addresses search hint remained Addresses; after revealing the input, rotation resumed to Tags |

The codes above are synthetic fixtures, not credentials. The clipped host is
created only in the diagnostic browser; product page layout is not modified.
Actual browser IntersectionObserver delivers those intersection changes.

Activity visibility uses explicitly controlled `document.hidden` values and
visibility events because desktop occlusion and CDP foreground overrides made
the OS-focus route inconsistent. This proves application timer ownership and
resumption under those signals. It does **not** claim a new successful native
OS-focus/suspension test or cross-browser performance result. Earlier failed
visibility attempts are excluded from passing evidence. The prior mailbox
review records its separate native-tab clock check.

Focused existing unit coverage passed37tests/111assertions across TOTP,
scroll-gutter measurement/cleanup, SearchBar phrases/behavior, Activity history
and shared clock files. This is not a new full-suite result.

## Warm recheck and remaining uncertainty

Final short samples included high transient values in Identities (11.96%) and
Saved logins (36.37%). They are not silently treated as improvements or removed
from the diagnostic logs. A new isolated run settled each view for15seconds and
sampled14seconds with CPU profiling enabled: Identities measured2.11% renderer
CPU (4.983ms script,15.936ms style,1.208ms layout); Saved logins measured1.98%
(5.265ms script,15.290ms style,1.138ms layout). Each recorded six frame callbacks,
zero explicit bounding-rect reads and no repeated Intl/HMAC construction. The
trace was dominated by idle/native program time, without a sustained script or
observer loop. The visible Identities search hint still animated.

This establishes that the earlier spikes did not persist in those warm samples;
their precise cold-run cause is **UNVERIFIED**. The different settling/sampling
windows and added profiler overhead prevent claiming a universal before/after
CPU percentage. Final source profiling is `.wxt/other-cpu-verified.json`, warm
traces are `.wxt/other-cpu-warm-recheck*.cpuprofile`, and controlled functional
results are recorded separately above. Native OS foreground/suspension behavior,
enabled external integrations and personal-data workloads remain outside this
scoped measurement.

Existing reconstruction contracts: [authenticators](../03-architecture/Generated-Data-and-Authenticators.md#genhelp-010--badge-refresh-fallback-and-sensitive-copy),
[Activity](../01-product/Profiles-Activity-and-Clipboard.md),
[search](../02-interface/Search-Controls.md).

## Short-run spike investigation and calendar initialization

Follow-up date: 2026-10-25. **PERF-OTHER-006 — IMPLEMENTED**:
`src/utils/otp/calendar-ranges.ts::MONTH_NAME_GROUP` constructs three UTC
`Intl.DateTimeFormat` instances per vocabulary locale, reusing each for all
twelve months. The vocabulary is still built once at module initialization.
Preserve both standalone long/short month names and the contextual month part
from a full date, including inflected names. Ignore purely numeric month parts
so a spaced verification code cannot become a calendar match. Constructor
failure skips only that locale/format; formatting failure skips only that
month/format. The per-call global regex ownership is unchanged.

The old implementation constructed36 formatters per locale:612 across17
locales. The implementation now constructs51, a reduction of561 (91.7%). A
fresh-process comparison produced an identical1637-character regex vocabulary,
including alternation order. One local Bun import measurement was144.03ms
before and51.36ms after; these timings include module loading and are not a
browser CPU benchmark. The deterministic construction count and exact output
comparison are the stronger result. No locale, detector rule, animation or
feature has been removed.

### Browser attribution and limitations

The follow-up captures Chrome DevTools timeline events (tasks, module execution,
style, layout and paint) before reload, with a JS CPU profile covering startup.
It retains the same synthetic data, foreground override, viewport and2.3second
settling period. Three rounds per page then measure7seconds. Before this
calendar change, Identities reported2.31%,2.02%,2.03%; Saved logins reported
2.36%,2.62%,2.24%. Neither original11.96%/36.37% outlier reproduced.

After rebuilding, the equivalent three rounds reported Identities2.53%,2.38%,
1.91% and Saved logins2.34%,2.15%,2.88%. Each page initialization recorded52
date-formatter constructions across its complete instrumented graph, consistent
with51 calendar instances plus other formatting. No date formatter was
constructed in any settled measurement window; the retained hint animation
still produced its normal frame callbacks. These ranges overlap the before
samples and establish no settled-CPU reduction. The startup-construction
reduction is the confirmed improvement.

Startup profiling attributes54 JS samples in the first Identities trace to the
calendar-vocabulary formatter-construction loop. Browser traces also show
module evaluation, HTML parsing, initial layout, style calculation and view
transitions. The harness reloads into the mailbox before sending an Autofill
handoff, so those startup totals include mailbox mounting and cannot be called
pure Identities/Saved-logins page-switch costs. Expected initial rendering and
animation work is retained. Nested trace-event durations overlap and must not
be summed into a claimed total CPU saving.

**UNVERIFIED:** the precise cause of the earlier isolated large outliers.
The confirmed calendar initialization cost occurs before these settled sample
windows; reducing it does not establish that the outliers are fixed. There was
no sustained JS, layout or observer loop in the repeated settled windows.
Broader native process/GPU contention and real personal-data workloads remain
outside this evidence. Do not remove animations or change polling/retry policy
to force a lower measurement.

Evidence files (ignored diagnostics):
`.wxt/other-cpu-timeline-cold*`,
`.wxt/other-cpu-timeline-repeat*`, `.wxt/other-cpu-timeline-after*`,
`.wxt/calendar-startup-before.json`, `.wxt/calendar-startup-after.json`.
The new `tests/unit/utils/calendar-ranges.test.ts` counts constructor calls
during isolated import and checks every supported month/context form against
the resulting vocabulary. Existing extraction/evidence regressions retain
real numeric/spaced OTP and multilingual date-exclusion coverage.

Focused follow-up regressions passed114tests/468assertions across calendar
initialization, multilingual calendar/deal evidence, background OTP extraction
and OTP candidate validation. This extends, rather than reruns, the37-test
timer/observer verification above.

Follow-up validation: typecheck reports zero errors/warnings (918 files);
format and check pass; audit passes28/28 gates. Chrome, Firefox and Safari
builds pass and are fresh against current sources. Performance tracing here is
installed Brave only, not a new Firefox/Safari runtime performance result.
No staged changes were introduced; all516 pre-existing dirty paths remain,
with one additional regression-test path. Existing shared changes are retained.
