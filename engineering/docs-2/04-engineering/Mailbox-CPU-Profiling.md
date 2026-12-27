# Mailbox foreground CPU investigation

Status: **IMPLEMENTED**, measured with synthetic mail in the installed Brave
executable on 2026-10-25. This is renderer evidence, not a measurement of the
user's personal browser profile or every extension process.

## PERF-MAIL-001 — Work and lifetime boundaries

- `src/utils/time/time-store.ts` owns one lazy UI clock per extension document.
  Subscribe: publish fresh epoch milliseconds and start a one-second interval
  when visible. Hide: clear that interval. Show: publish fresh wall time
  immediately and restart. Last unsubscribe: remove both interval and visibility
  listener. This does not replace background alarms, network polling deadlines,
  clipboard purge scheduling or provider renewal.
- `src/ui/views/mailbox/MailboxView.svelte` uses that same clock for its
  verification countdown instead of registering another one-second interval.
- `src/utils/time/mail-timestamp.ts::mailTimestampUpdateKey` produces a primitive
  formatting key from actual received/deleted timestamps, their elapsed display
  tiers, the current local calendar day and the relevant local UTC offsets.
  Seconds are retained below one minute; minutes below one hour; hours below one
  day; otherwise days. Future deletion has a distinct state. Unit prefixes
  distinguish equal numeric counts after a suspended-tab jump.
- `src/ui/blocks/mail/MailTimestamp.svelte` retains **one** clock snapshot per
  mounted component until that key changes. The explicit single-entry guard
  handles eager Svelte derived evaluation; it is discarded with the component.
  Timestamp/local-only/provider values are normalized into primitive derived
  dependencies before formatting, so a parent supplying an equivalent mail
  object cannot force redundant tooltip formatting. Locale and 12/24-hour
  preference dependencies still refresh normally. There is no global or
  unbounded formatter cache.
- `src/ui/components/composites/SearchBar.svelte` preserves its 300ms enter,
  2000ms hold, 300ms exit and 700ms text emphasis. Text emphasis transitions
  opacity between 0.4 and 0.75 over the same semantic colour instead of animating
  glyph colour. The outer transition names transform and opacity explicitly.
  Focus, reduced motion and hidden documents park the timer; returning to the
  page starts a fresh enter. Both visibility/media listeners are removed on
  teardown. Reduced motion retains the existing static first target.

## Measurement method and baseline

The ignored diagnostic `.wxt/profile-mailbox-cpu.ts` launches the installed
Brave executable with a **new isolated profile**, loading the actual current
`.output/chrome-mv3` extension. It seeds locally generated messages, waits for
the first row and five seconds of settling, then measures approximately sixteen
seconds each with 10 and 500 stored messages at 1440×900. The 500-message case
retains the normal virtual list; it does not render all 500 rows simultaneously.
The mailbox is the sole open page during each sample. The search hint remains
animated, and the selected fixture address has automatic extension enabled.

The same CDP Performance/Profiler instrumentation counts Intl constructors,
geometry reads, resize/mutation callbacks and animation-frame callbacks in both
runs. CPU is `100 × delta(TaskDuration) / delta(Timestamp)`: renderer main-thread
task time expressed as a percentage of one core. It excludes browser/GPU and
background-worker process CPU and includes the diagnostic's own overhead.
Playwright's background-throttling-disabling defaults are removed.

The pre-change baseline recorded 5.391% for 10 messages and 6.931% for 500.
The corresponding DateTimeFormat/RelativeTimeFormat construction counts were
160/320 and 306/612 over each sample. Idle geometry reads were zero in both;
there was no measured self-sustaining resize loop in these fixtures. Active
animations identified the search placeholder's transform, opacity and colour
transitions. These findings establish concrete recurring work; they do not
prove that every reported CPU spike has the same cause.

## Verified final measurements

The final source build was measured with the same foreground setup. Values below
are one sixteen-second sample per size before and after, not a statistical
distribution or an operating-system Task Manager reading.

| Stored messages | Renderer CPU before | Renderer CPU after | Reduction | Script time before → after | Style time before → after | Intl constructors before → after |
| --------------- | ------------------- | ------------------ | --------- | -------------------------- | ------------------------- | -------------------------------- |
| 10              | 5.391%              | 1.529%             | 71.65%    | 36.214ms → 10.678ms        | 78.838ms → 14.682ms       | 480 → 0                          |
| 500             | 6.931%              | 1.918%             | 72.33%    | 61.555ms → 28.015ms        | 78.319ms → 15.229ms       | 918 → 36                         |

The final 500-message sample constructed 18 DateTimeFormat and 18
RelativeTimeFormat objects when the visible recent timestamps crossed a minute
boundary. It did not construct them on every one-second tick. Both final
samples retained zero idle geometry reads. The animated search hint remained
present. Final results are `.wxt/mailbox-cpu-verified.json`, compared with
`.wxt/mailbox-cpu-baseline.json`; intermediate diagnostic runs are not the final
comparison.

## Verified browser behavior

A separate fresh Brave session attached through CDP with `noDefaults: true`
verified actual tab activation. Playwright normally enables forced foreground
focus when attaching pages; sending the opposite setting from an additional
CDP session did not clear that original client's override. Earlier visibility
attempts timed out under that override and are not evidence of a product failure
or successful hidden-tab verification. The final session was launched without
it, and used the extension's own tab APIs to switch between two tabs in its
isolated window. Performance samples above used the normal foreground setup;
the native visibility session is behavioral evidence only.

| Acceptance condition                                              | Observed final result                                                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Received 59 seconds ago, then advance beyond 60 seconds           | New → 1m ago; tooltip age changes from 59 seconds to 1 minute                                           |
| Actual provider deletion timestamp lies two seconds in the future | Deleted row absent initially, present after its timestamp is reached                                    |
| Switch to another real tab in the same window                     | `document.hidden` becomes true; the sole 1000ms UI interval is removed                                  |
| Remain on that other tab                                          | Rotating placeholder text stays unchanged between samples; independent 60000ms/12000ms intervals remain |
| Return to the mailbox tab                                         | `document.hidden` becomes false; exactly one 1000ms UI interval returns                                 |
| Controlled wall-clock crosses local midnight                      | 21:30 → Yesterday, 21:30 without remounting the timestamp                                               |
| Change persisted time preference to 12-hour format                | Mounted label becomes Yesterday, 09:30 PM                                                               |

The midnight check uses Playwright's controlled clock after native visibility
verification; it is not a claim that the diagnostic waited until actual
midnight. Final behavior output is
`.wxt/mailbox-cpu-native-visibility-validation.json` and its run log. No personal
mailbox data or personal browser profile was accessed.

## Reproduction and evidence boundaries

Build current sources before measuring. Run the diagnostic through the existing
Bun installation in the repository, supplying an output label as its argument.
`CPU_BROWSER_EXEC` can point to another installed Chromium-family executable;
results from a different browser must be labelled separately. Output is ignored
under `.wxt/mailbox-cpu-<label>.json`, matching `.cpuprofile` files and the
redirected run log. `CPU_VALIDATE=1` additionally exercises calendar, deletion,
preference and visibility behavior after the performance samples; those checks
are not included in the measured CPU windows.

Do not copy real mailbox contents or credentials into a profiling fixture.
Short samples are sensitive to scheduling, animation phase, mail arrival and
machine load. A larger user's inbox, different address lifecycle mode or live
provider activity requires its own measurement. A clean renderer profile does
not establish zero total extension CPU or native Firefox/Safari performance.

Related contracts: [localization and clocks](../03-architecture/Localization-and-Time.md),
[mailbox timestamps](../02-interface/Sidebar-Timestamps-and-Explorable-Backup.md),
[search controls](../02-interface/Search-Controls.md).
