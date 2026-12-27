# Brave cold UI startup and native tab visibility

Review started 2026-10-25; cross-checked 2026-10-26. This continues
[navigation CPU profiling](Brave-Navigation-CPU.md) and the
[other-page/background review](Other-Pages-and-Background-CPU.md).
Runtime measurements below apply to the installed Brave browser, an isolated
synthetic profile and the current Chrome-target build. They are not guarantees
for every device, mailbox or browser.

## PERF-COLD-001 — Import unused sibling views only on consumption

**IMPLEMENTED.** Previously `loadLazyComponent` immediately called its loader
when an owner initialized, even if the relevant branch never rendered. Opening
Mailbox also fetched the closed provider pane's `MailProviderView` chunk.
Owners such as SecondaryViews and SettingsSplitView create eleven and seven
handles respectively; their creation is no longer itself an import request.

`src/utils/ui/lazy-component.ts::createLazyComponentState` exposes read-only
`component` and `failed` accessors. The first read of either queues one load in
a Promise microtask. Repeated and in-flight reads do not invoke it again.
The Svelte wrapper in `src/ui/blocks/layout/lazy-view.svelte.ts` supplies the
reactive backing object; getters read that object in the consuming template's
reactive context. Fulfillment assigns the default export. Synchronous loader
throws and Promise failures set the failed state and log the error. No
automatic retry, disposal guard or module-shape validation is added.

Existing LoadingState/ViewFallback rendering remains available on first visits.
Previously unvisited views can now wait for their local chunks when requested;
this is the deliberate tradeoff for avoiding unused startup work. Retained
hidden branches that actually consume a handle still start its load. This is
not viewport-based deferral. Browser module caching remains separate from the
per-handle started flag. No features, animation durations, charts or interaction
targets are removed. See [BOOT-003](../03-architecture/UI-Startup-and-Synchronization.md#boot-003--lazy-component-state-eagerness-and-failure-boundary).

## Cold UI document capture

The isolated fixture contains 25 addresses, 40 identities, 40 saved logins and
100 Activity events. Automatic provider polling is disabled only in the
fixture. The lifecycle measurement opens a new app document after seeding and
leaving the bootstrap page. The browser process and background worker are
already running: this proves cold **UI document** behavior, not an entirely
cold browser or cold worker.

Before the change, the cold resource log contained 77 script responses;
afterward it contained 73. Counts include duplicate responses, so this does
not mean four distinct modules were removed. Comparing normalized resource
names identifies three absent families: MailProviderView,
blocked-temp-mail-sites and provider-health. The provider view was absent
during cold Mailbox startup, then loaded when explicitly requested. Its actual
localized heading, “Mail Provider”, became visible. Mailbox's search input was
visible, and Saved logins retained all 40 fixture rows.

The first one-second samples reported 69.78% before and 65.46% after renderer
main-thread task-time share. These are separate traced runs, not a reliable
general CPU reduction percentage. Initial parsing, style/layout, mounting and
animations still cost time. The directly confirmed improvement is avoiding the
unused module imports, rather than eliminating all startup spikes.

## Native hide and return to an existing tab

The after-change run switched to a separate browser tab and back for Mailbox,
Identities, Saved logins and Activity. It verified actual `document.hidden`
changes and visibility events. The return window began before activating the
extension tab, included readiness retries, and lasted approximately three
seconds. Foreground override was disabled during these native transitions.

| Surface      | Hidden, four-second task share | Return task share | Return script time |
| ------------ | -----------------------------: | ----------------: | -----------------: |
| Mailbox      |                         0.058% |            1.310% |           8.365 ms |
| Identities   |                         0.018% |            2.912% |           2.751 ms |
| Saved logins |                         0.899% |            2.565% |           5.755 ms |
| Activity     |                         0.111% |            3.953% |          33.872 ms |

All four after-change returns became visible. The earlier Activity return
remained hidden, and earlier return windows began after activation; those
samples are excluded from any before/after return-performance claim. Activity
performed fresh analytics work on return; this run did not establish a new
repeating loop. These task shares are CDP TaskDuration divided by elapsed time
relative to one core, not whole-process CPU, GPU work or Brave Task Manager
measurements. Tracing itself adds overhead.

## Verification and limits

`tests/unit/utils/lazy-component.test.ts` passes four tests and 20 assertions:
unused handles do not load, repeated reads share one import, failed-only reads
start loading, synchronous/asynchronous failures become logged failure state,
and accessors continue reading live backing state. Native UI checks additionally
verify that the Svelte wrapper updates rendered content after resolution.

Validation after the code change: typecheck reports zero errors/warnings
(923 TypeScript-only files), formatting/check pass (1473 checked files after documentation updates), audit
passes all 28 gates, and Chrome, Firefox and Safari builds pass and are fresh.
This is focused regression coverage; neither the full test suite nor native
Firefox/Safari CPU profiling was rerun for this change.

**UNVERIFIED:** attribution of the previous intermittent 11.96% and 36.37%
settled samples. They have not been reproduced or assigned to a confirmed
cause. Do not describe them as fixed by deferred imports.

Initial attempts to stop the attached worker did not prove it stopped. A separate
runtime-reload capture closed the old worker but its app navigation was blocked;
it supplies no passing cold-start UI result. A fresh Brave-process startup
trace did capture a ServiceWorker thread and background.js evaluation, but
Mailbox readiness timed out. Follow-up inspection found that the startup URL
had opened a browser error page before the extension was ready, and opening
the app explicitly afterward rendered onboarding rather than the intended
seeded Mailbox. Thus the reused profile did not establish the required fixture
state across process restart. This is a diagnostic limitation, not evidence
that a user's persisted mailbox is lost. Worker evaluation alone does not prove
the complete startup or identify a recurring CPU bug. Preserve this distinction
when interpreting subsequent captures.

## PERF-RESTART-001 — Verified persistent-profile process restart

Follow-up verified on 2026-10-26. The earlier setup failures are resolved for
the isolated profile used in this follow-up. The new process is launched with
`about:blank`, not an extension URL before its installation is ready. Discover
the installed extension's background-worker URL and derive its ID from that
URL. Wait for readiness before opening the app.

The old cleanup disconnected the browser automation client and immediately
killed its child process. The corrected cleanup closes test pages, sends the
browser-level `Browser.close` command, and waits for the owned process to exit.
A forced termination is reported as a failed cleanup, rather than silently
claiming that the next run has a clean persisted fixture. Register the exit
listener before closing; account for an already-exited child.

Graceful shutdown alone did not establish persistence with the command-line
or protocol installation attempts in these runs. The user installed the local
build once using the ordinary Extensions page's Load unpacked control in a
dedicated test profile. Subsequent captures restart that profile without
reinstalling or reseeding the extension. They verify the saved marker,
onboarding completion, 25 addresses, 40 identities and 40 saved logins before
opening the app. A missing marker/count is a capture failure, not an instruction
to seed over the missing state. No personal browsing profile was used.

Windows Computer Use was blocked because it could not determine the browser URL
confidently enough to enforce policy. That route was stopped; the human performed
the installation. Subsequent process launch, storage checks and measurements use
the repository's permitted browser-testing approach. No blocked Windows action
was automated through a replacement tool.

The local `.wxt/profile-brave-fresh.ts` implements the following procedure:

1. For initial preparation only, open a dedicated profile's Extensions page,
   wait for the user to load the build, wait for install initialization, seed
   synthetic data, read the marker/counts back, and close gracefully.
2. Launch a new Brave process with the same profile and startup tracing enabled.
   Verify fixture persistence through the real worker before creating an app page.
3. Record startup target URLs; close any restored extension UI before the measured
   app document so a second restored app cannot contaminate its renderer sample.
4. Enable page Performance/Profiler domains before navigation. Count Intl
   construction, explicit geometry reads and runtime messages, and record long
   tasks. Collect eight nominal one-second windows after navigation commit;
   calculate percentages from actual elapsed metrics, not the requested delay.
5. Drive the real sidebar and explicit Autofill-tab handoff for page switching.
   Verify the resulting destination and all 40 Saved-logins rows. Mailbox return
   explicitly opens the seeded message, clearing the active utility tab; it is
   not a measurement of an idle sidebar click that leaves Activity selected.
6. Save result JSON and a JavaScript profile before cleanup; the startup timeline
   covers the browser/worker too. Close pages and the owned browser gracefully.

Once the one-time preparation has succeeded, repeat a capture without another
installation using `CPU_SKIP_PREPARE=1` and arguments `manual-ready <capture-label>`.
`CPU_ACTIVITY_PREFS=1` selects the targeted preference-change sequence. The profile
label and capture label accept only letters, digits and hyphens; output and
profile locations stay inside `.wxt/`. The installed Brave executable path is a
local diagnostic input, not an application runtime requirement. These ignored
diagnostics are not part of the shipped extension or the frozen source inventory.

For example, in PowerShell after one-time preparation:

```powershell
$env:CPU_SKIP_PREPARE = '1'
bun .wxt/profile-brave-fresh.ts manual-ready next-capture
```

The earlier `manual-ready` capture established persisted startup and rendered
Mailbox, but its mailbox handoff samples remained on Activity. Those samples
are excluded as Mailbox page-switch evidence. Likewise,
`verified-switches-after` recorded routes but failed the cleanup deadline; do
not treat it as proof of graceful repeated restarts. The later result must
independently report both route verification and clean process exit.

The later `verified-restart-final` capture satisfies those conditions: 32
measurement windows, eight startup windows followed by three rounds of four
verified destinations and their settled windows; persisted fixture checks pass,
all 40 Saved-logins rows remain, no page errors were recorded, and process exit
was clean. The final launch removes the earlier diagnostic `--no-sandbox` and
unused extension-debugging flags. Its settled main-thread task shares ranged
0.98–4.99%; the earlier intermittent 11.96%/36.37% settled samples were not
reproduced by that sequence. First mounts and re-created views still perform
work and retain their transitions. Mailbox return includes opening the seeded
message, not just a page-label change.

## PERF-RESTART-003 — Keep task duration distinct from CPU time

The startup trace contains a ServiceWorker thread and an approximately 96 ms
background.js evaluation. Several longer worker RunTask entries have little
thread CPU time: a 402.897 ms elapsed entry has 8.151 ms thread duration; a
369.599 ms entry has 2.096 ms. An elapsed trace span alone cannot establish a
CPU loop. Nested trace durations must not be summed as independent costs.

The follow-up profiler additionally samples the browser-level
`SystemInfo.getProcessInfo` counters before/after a window. Its `cpuTime` is
cumulative process CPU across all threads, in seconds; compute its delta over
actual elapsed time, normalized to one core. This includes work outside the
app's main thread and remains separate from renderer TaskDuration. Browser,
renderer, GPU and auxiliary processes are reported separately rather than
folding them into a claim about application JavaScript.
Evidence for the counter's contract is the installed Playwright protocol's
`SystemInfo.ProcessInfo` declaration and the
[DevTools protocol SystemInfo reference](https://chromedevtools.github.io/devtools-protocol/tot/SystemInfo/).

The extension renderer is identified from extension-script/worker trace events;
an untraced timing run can emit a tiny identity-only trace after measurement to
identify that renderer. Such an identity trace must not be represented as a
continuous CPU trace. Continuous timeline recording and JavaScript sampling add
work themselves, so the profiler supports `CPU_TRACE=0` for a control run with
process counters but without those continuous collectors. Those controls do not
disable application animations or change the production build.

The untraced control completed the same 32-window route sequence, checked the
persisted fixture, recorded no page errors and exited cleanly. Its 12 settled
windows reported main-thread task shares of 0.61–2.60%, combined renderer-process
CPU of 1.93–8.57%, and GPU-process CPU of 4.46–16.86%, each relative to one core.
The renderer figure here deliberately sums renderer processes in the dedicated
profile: its first identity-only trace contained no useful target events and
does not establish an individual renderer PID. Do not relabel that aggregate
as a directly identified app process. The continuous traced run identifies its
extension renderer from worker metadata and reports a different, narrower scope.

These process values show why low JavaScript time alone does not prove the
entire visible browser is free of CPU work. GPU work includes the browser's
chrome; it cannot all be assigned to extension JavaScript. At the control's
final Mailbox checkpoint, active keyframes included opacity and vertical
translation on search/status text. Animations were preserved. Their presence
does not by itself prove they explain all renderer/GPU cost. No additional
application loop was confirmed by these controls, and they do not prove that
the historical intermittent user-observed spike can never recur.

A subsequent targeted untraced preference run fixed the identity-probe timing:
after starting the identity-only trace, allow collectors to start, emit a
page-context `console.timeStamp` marker, then allow it to flush before ending
the trace. This identifies its renderer PID after all measured windows.
`untraced-preferences-final` successfully identifies the renderer, records no
page errors, retains zero extra analytics/render writes for both preference
changes, and exits cleanly. This does not retroactively identify the earlier
full control's PID.

## PERF-RESTART-002 — Reschedule Activity polling without reloading its data

**IMPLEMENTED.** The prior Activity effect tracked both effective visibility and
`refreshDelay`, and performed analytics/event/storage loads in the same effect
that rescheduled its timer. Hydrating a nondefault stored interval or changing
the interval while visible therefore reloaded data immediately. Event loading
recorded another render-time sample; its analytics-storage echo triggered an
additional analytics request.

`src/ui/views/ActivityView.svelte` now has two effects: one tracks visibility and
delay only to reschedule the existing timer; the other tracks visibility only
to load data on initial display/resume and cancel a queued storage snapshot
when hidden. Both retain untracked imperative work. Changing an interval does
not make the displayed data stale. Scheduled polling, explicit refresh,
storage-driven snapshot refreshes, visibility resumption, timer generations,
teardown, chart transitions and all existing animations remain intact.

The matched native-Brave preference sequence used the same persisted fixture,
first changing polling from 0 to 60000 ms, then back to 0. Each change previously
sent two `getAnalytics` requests and one `recordUIRenderTime`; each sends zero
of both after the fix. The corresponding script times were 17.659/18.243 ms
before and 2.798/1.080 ms afterward. Counts establish removed redundant work;
timings are workload-specific and do not establish a universal CPU percentage
improvement or explain every historic intermittent spike. Both result files
reported no page errors and verified persisted records.

`tests/e2e/analytics-performance.e2e.ts` adds a regression for one initial event
load with nondefault stored preferences, no new load merely from an interval
change, a real refresh at the newly scheduled interval, and no further refresh
after polling is disabled. Its full Chrome-target file passes four tests,
including summary/reset and grid-layout checks. The grid assertion now scopes
to the interactive crossfade root: a preserved outgoing fly transition briefly
retains an inert old Activity tree during resizing. Measuring both trees was a
test-selector error, not evidence that the animation should be removed.

Final follow-up validation: typecheck reports zero errors and warnings; all 28
audit gates pass, including the 1473-file code check; the four Chrome-target
Activity browser tests pass; Chrome, Firefox and Safari builds pass and the
subsequent freshness check confirms all three match current sources. The
1734-file preservation comparison finds no missing files and changes only the
intended Activity source, its browser test and the three CPU/index documents.
No files were staged. These results do not imply a full unit-suite rerun or
native Firefox/Safari performance measurements.

## Local diagnostic artifacts

Ignored artifacts are reproducible diagnostic evidence, not required product
files or permanent dependencies of this specification:

- `.wxt/profile-other-pages-cpu.ts` and `.wxt/profile-lifecycle-phase.ts`.
- `.wxt/lifecycle-lifecycle-before.{json,timeline.json,cpuprofile}` and the
  corresponding `lifecycle-lifecycle-after` files.
- `.wxt/lifecycle-before.log` and `.wxt/lifecycle-after.log`.
- `.wxt/profile-brave-process-startup.ts`, `.wxt/brave-process-cold.timeline.json`
  and the process-startup logs, interpreted subject to the readiness limits above.
- `.wxt/cold-cpu-{tests,typecheck,format,check,audit,build}.log`.
- `.wxt/fresh-brave-activity-prefs-{before,after}.{json,cpuprofile,timeline.json}`
  and matching logs record the targeted preference comparison.
- `.wxt/fresh-brave-verified-restart-final.{json,cpuprofile,timeline.json}`
  records the verified destination/clean-exit sequence. The process-counter run
  uses `fresh-brave-process-cpu-final`; a control without continuous tracing uses
  `fresh-brave-untraced-process-final`, with any renderer identity trace captured
  after the measured windows.
- `.wxt/permitted-cpu-{typecheck,format,check,build,e2e-final}.log` record follow-up
  validation. Build targets are Chrome, Firefox and Safari; native CPU captures
  remain Brave-only. The full unit suite is not implied by these focused checks.
- `.wxt/permitted-cpu-final-{typecheck,format,audit,freshness}.log` retain final
  post-review diagnostics; `.wxt/fresh-brave-untraced-preferences-final.json`
  records the successful identity-only trace follow-up.

Browser profiles contain synthetic test records only. No personal browser
profile was used. The responsive fitting core and all earlier CPU corrections
remain intact.
