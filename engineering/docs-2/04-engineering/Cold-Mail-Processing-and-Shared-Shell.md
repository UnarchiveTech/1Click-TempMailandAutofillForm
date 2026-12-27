# Cold mail processing and shared shell

Status: **IMPLEMENTED** in the reviewed 2026-10-27 working tree. This follow-up
supersedes the unsplit-shell limitation in [Mailbox reuse and poll deltas](Mailbox-Reuse-and-Poll-Deltas.md).
It retains complete message bodies, detection features, animations and the
existing settings, storage and permission contracts.

## PERF-COLD-001 — Load route wrappers on demand

`src/ui/blocks/layout/AppShell.svelte` now defers four route wrappers:
`AddressesSplitView`, `AutofillSplitView`, layout `SettingsView` and
`SecondaryViews`. Their underlying view bodies were already deferred, but
the wrappers and some dependencies were still in the initial shared graph.
`MailboxSplitView` remains eager because the default mailbox needs it.

Use the existing `loadLazyComponent` state per shell instance. Reading its
component/failed getter from a matching rendered branch starts one import;
constructing the state does not fetch the module. A pending branch renders
`ViewFallback`'s loading state. A rejected import is logged and renders its
localized `role="alert"` error. Other shell navigation remains available;
there is no new automatic retry control. A fresh document can retry loading.

All component props, bindings, callbacks and snippets remain at their original
call sites. Both Activity and other secondary routes share the secondary
loader. Utility-tab content uses the same route snippet, retaining the existing
mount/hide ownership of visited tabs and their drafts. The route's fly
transition, reduced-motion behavior, surrounding layout and mailbox entry are
unchanged. Popup, sidepanel and full app share this router.

### Measured bundle boundary

The Chrome shared `styles-*.js` file is JavaScript, despite its name. Its
minified size falls from **504,884 to 407,507 bytes** (19.3%). This does not mean
startup JavaScript falls by 19.3%: some common code moves to other chunks that
are still imported immediately. Traversing all static import/export edges
from the built `app.html` module yields **1,018,853 to 983,709 bytes** (3.45%).
The sums of individually gzipped graph files are 339,189 and 336,637 bytes;
installed extension resources are local, so these are size comparisons rather
than measured network-transfer savings. Deferred mailbox body/view modules
are outside this static graph. CSS remains available through normal build
dependencies; no stylesheet, feature or animation is removed.
The full uncompressed package is reported as 4.34 MB versus 4.33 MB before:
these extra loading boundaries are a startup partition, not an overall
package-size reduction.

Evidence: [static graphs](../05-traceability/evidence/cold-mail/static-graphs.json).
Module attribution came from WXT's `--analyze` report; its transformed module
lengths are not minified byte attribution. The actual graph measurement uses
built files and parses static JavaScript declarations, excluding dynamic
`import()` edges.

## PERF-COLD-002 — Reuse normalization within cold classification

`src/utils/otp/email-code-evidence.ts` keeps its public classification and
coupon-extraction contracts. After MIME subject/body resolution and OTP
assessment, one `emailEvidenceText(subject)` and one
`emailEvidenceText(body)` feed coupon extraction, Deal keyword flags and
Reminder flags. Previously each consumer repeated that cleanup.

Keep that exact normalizer: comment/script/style removal, block boundaries,
HTML-entity decoding, NFC, whitespace collapse and trimming. Other plain-text
helpers have different semantics and are not interchangeable. The independent
Deal price/percentage summary and OTP evidence checks retain their existing
normalizers and rules.

Coupon matching still collects explicit labels and eligible commercial
generic labels, in original order. When that candidate array is empty, return
the empty result before constructing date, URL and other non-code ranges.
Those exclusion ranges cannot affect an empty set. When any candidate exists,
all previous range/prose/deduplication/sibling-code rules still run.

This changes work performed, not classification outcomes; classifier version
remains `1`. Persisted stamps, conservative fallback, cold imported/legacy mail,
multiple coupons, real OTPs and all supported detection languages remain.

## PERF-COLD-003 — Reuse identical inline CSS within one sanitization

`src/utils/email/sanitize-html.ts` retains DOMPurify and the css-tree policy.
During its synchronous DOMPurify call, memoize the exact raw inline CSS string
to its sanitized declaration string, including the empty rejection result.
The run uses a fixed dark-mode option. Every element still goes through the
DOMPurify hook, attribute handling and node-specific guards; cached values are
CSS declarations, never nodes or whole sanitizer outcomes.

The per-run cache admits at most **512 entries** and **256 KiB** of accounted
UTF-16 key/result text (`2 × (input.length + output.length)`). When admission
would exceed either limit, sanitize normally without storing that result.
Already admitted entries can still be reused. This accounting is a bound on
text, not an exact JavaScript heap bound. In `finally`, restore the previous
run context and release this run's map. This also preserves an enclosing
context if a nested synchronous call occurs. No CSS is retained across mail,
theme changes, rendering-settings changes or asynchronous work.

All unique and over-budget styles are still parsed in full. Resource loads,
unsafe declarations, malformed CSS, light/dark corrections and style-block
sanitization keep their existing policies. Message size is not capped and
content is not truncated.

## Acceptance and evidence boundaries

| Test       | Preconditions and steps                                                                                                     | Required result                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| T-COLD-001 | Open returning-user mailbox; inspect fetched resources; open palette and shortcuts                                          | No unused route-wrapper/overlay request; keyboard focus and dismissal work                |
| T-COLD-002 | First and repeated explicit direct entry to Addresses, Autofill, Settings and Activity, returning to mailbox between visits | Correct production wrapper loads and its real controls render                             |
| T-COLD-003 | Block the Addresses wrapper request, then return to mailbox                                                                 | Localized load error; shell navigation remains usable                                     |
| T-COLD-004 | Visit Settings, About and Activity beside a message; leave a settings draft and return                                      | Existing tab mounts and unsaved draft survive                                             |
| T-COLD-005 | Sanitize 100 identical styles, then render in another theme                                                                 | One declaration parse per run; separate themed output; remote CSS removed                 |
| T-COLD-006 | Repeat a fully rejected declaration, then sanitize 520 unique unsafe styles                                                 | Rejection memo works; all 520 elements and final safe layout survive; unsafe CSS does not |
| T-COLD-007 | Classify a large body with genuine OTP and two coupons at its end                                                           | Full tail evidence remains; coupon, OTP and Reminder results coexist                      |

Owners: `tests/e2e/lazy-shell.e2e.ts`,
`tests/e2e/workspace-reputation.e2e.ts`,
`tests/unit/utils/sanitize-html.test.ts` and
`tests/unit/utils/email-code-evidence.test.ts`. Existing multilingual,
classification-cache, renderer, poll-delta and storage tests also remain.

Profiling uses synthetic messages and isolated browser contexts. Timed
sanitizer work begins after separately measured parser initialization. List
mapping includes classification and preview generation; it is not just the
classifier. CPU sampling identifies costs but sampling itself adds overhead.
Exact output hashes and complete element/tail counts check the tested before
and after paths. These fixtures do not establish that every real-user Brave
spike is gone, or prove native Safari/Firefox extension behavior.

### Controlled timing results

The primary processing comparison uses the installed Brave executable (reported
Chromium engine 156.0.8078.48), seven fresh page contexts per case/version,
after-first reverse ordering, real bundled helpers
and CPU sampling. Parser initialization is outside the operation timer.

| Cold operation                                                              | Before median | After median |                         Change |
| --------------------------------------------------------------------------- | ------------: | -----------: | -----------------------------: |
| Sanitize 5,000 identical inline styles, 628,890 source characters           |      160.9 ms |      82.3 ms |                     48.9% less |
| Sanitize 5,000 distinct styles, 653,978 source characters                   |      180.9 ms |     175.9 ms | 2.8% less; effectively similar |
| Map 20 unique legacy messages, about 5 million HTML source characters total |      526.8 ms |     365.0 ms |                     30.7% less |

For each case, the before/after serialized-output SHA-256 hashes match exactly
across all fourteen samples. Sanitized bodies retain all 5,000 paragraphs and
the final `Message 4999` text, including Japanese and emoji content. No remote
CSS or fixed-position declarations survive the tested sanitizer output.
This is controlled fixture equivalence, not proof for arbitrary email HTML.

An earlier three-sample before-first run produced the same direction for the
main costs: repeated styles 169.6 → 69.4 ms and mapping 519.8 → 368.6 ms.
It showed a small unique-style slowdown (179.1 → 186.0 ms), which did not
persist in the seven-sample reversed run. Do not promise faster processing for
every distinct-style template; the bound intentionally permits uncached work.

Evidence: [seven-sample processing results](../05-traceability/evidence/cold-mail/cold-profile-reverse.json),
[before CSS CPU samples](../05-traceability/evidence/cold-mail/before-repeated-css.cpuprofile),
[after CSS CPU samples](../05-traceability/evidence/cold-mail/after-repeated-css.cpuprofile),
[before mapping CPU samples](../05-traceability/evidence/cold-mail/before-large-map.cpuprofile)
and [after mapping CPU samples](../05-traceability/evidence/cold-mail/after-large-map.cpuprofile).

### Native cold-start control

Native Chromium uses a fresh process/profile for each returning-user sample,
seeds synthetic storage after installation initialization, then opens the UI
for the first time. Viewport is 1440×900. Labels alternate order by pair.
`firstRowMs` records insertion of the first real mailbox row, not physical
display latency or OS-wide CPU use. The observation itself is the same for
both versions. Request capture uses CDP because extension Resource Timing can
omit script entries. A zero-script observation is rejected rather than treated
as successful deferral.

Observed UI JavaScript requests fall from **1,379,729 to 1,345,371 bytes**
(34,358 bytes; 2.49%), including modules loaded dynamically by the mailbox.
This differs from the static graph because the graph includes all static
edges, while these requests describe one particular mailbox boot.

With CPU sampling enabled, three-process first-row medians were 577.6 ms
before and 661.9 ms after; summed long-task medians were 271 and 289 ms.
To investigate that apparent regression, repeat with sampling disabled in
seven fresh processes per version: first-row medians are **660.2 and 640.3 ms**,
with strongly overlapping ranges. The startup-time result is **INCONCLUSIVE**;
neither a reliable speedup nor a persistent regression is established. The
byte reduction and processing measurements must not be presented as a
universal cold-start latency improvement.

Evidence: [sampled native startup](../05-traceability/evidence/cold-mail/ui-profile.json),
[unsampled native startup](../05-traceability/evidence/cold-mail/ui-no-sampling.json),
[before startup CPU samples](../05-traceability/evidence/cold-mail/before-ui-0.cpuprofile)
and [after startup CPU samples](../05-traceability/evidence/cold-mail/after-ui-0.cpuprofile).

## Final verification

- Full isolated unit suite: **4,146 passed, 0 failed**, 24,388 assertions in
  378 files. Run independently of profiling/build/browser workloads.
- Typecheck: no Svelte errors/warnings; no type errors in 949 TS-only files.
- Formatting and Biome check pass. Audit: **28/28**; the existing remote
  branch-protection check retains its configured skip behavior.
- Chrome, Firefox and Safari production builds pass, approximately 4.34 MB
  each. Browser checks use immutable copies of these builds.
- **18 native Chromium + 18 Firefox build-preview + 18 WebKit build-preview**
  scenarios pass. All three lanes use the same eight scenario files, including
  lazy loading/failure, mailbox navigation/polling, record migration, imports,
  cross-surface undo and workspace tabs/reputation. Engine previews execute
  real production UI/background bundles over simulated browser APIs; they are
  not installed Firefox/Safari permission tests.
- No baseline file was deleted; 1,763 of 1,773 inventoried files remain
  byte-identical. The ten changed baseline files are the three intended
  production files, three test files and four documentation files. New
  documentation/evidence is additional. Staged state is unchanged. Earlier
  classification stamps and rendering-settings revision code are preserved.
  All five deferred component invocations retain their exact original props,
  bindings and callbacks. Stylesheets and dependency/configuration files are
  unchanged.

The startup-view query is consumed by the existing shell. A bare popup reload
can return to mailbox; the route acceptance test requests the view explicitly
when reopening it, rather than changing that unrelated navigation contract.

Evidence: [validation](../05-traceability/evidence/cold-mail/validation.json)
and [preservation/link checks](../05-traceability/evidence/cold-mail/preservation.json).
