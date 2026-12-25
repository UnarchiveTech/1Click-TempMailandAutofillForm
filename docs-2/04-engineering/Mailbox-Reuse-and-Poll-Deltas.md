# Mailbox projection reuse and polling deltas

Status: **IMPLEMENTED** in the reviewed shared working tree. This updates
[earlier performance evidence](Verified-Mailbox-Performance-Costs.md). It does
not claim that every intermittent Brave CPU spike has been eliminated.

Subsequent [cold-processing and shared-shell work](Cold-Mail-Processing-and-Shared-Shell.md)
supersedes this pass's unsplit JavaScript limitation and reduces repeated work
inside cold classification and sanitization. The measurements below remain
the historical evidence for projection/polling changes.

## Claim revalidation

- The other agent's expanded classification/MIME caches and ingest version
  stamp were already present at the start of this review; they are preserved.
  The original 8 MiB classification-cache limit is superseded.
- `selectAddress` still painted stored mail and mapped the refreshed bag a
  second time. Preserve both paints; reuse expensive unchanged projections.
- `checkEmails` returned complete message bodies to its caller, including
  unchanged mail already held by the mailbox UI. Preserve default full replies
  for existing callers; let the mailbox explicitly request a delta.
- The named `styles-*.js` shared chunk is confirmed at 504,884 bytes and is
  statically imported by the popup; it is JavaScript. Global CSS is separately
  about 161 KB. The size/import claim is valid, but does not by itself prove a
  specific parsing hotspot. This pass does not claim to split that core chunk
  or remove required first-paint styling; many interaction overlays were already
  lazy before this review. The subsequent cold-processing follow-up above
  partitions unused route wrappers and reports the full static-graph effect.
- Sanitization has no body truncation limit. Retaining full message access is
  deliberate here. The sanitizer memo receives a byte limit, not a rendering
  limit; an oversized message is still sanitized and displayed in full.

## PERF-REUSE-002 — Classification and text evidence

`classifyEmailCodes` first checks the exact five-input memo (subject, chosen
body, candidate, raw MIME, sender). A cold miss can reuse complete persisted
classification only when both `classificationVersion` and
`classificationFingerprint` match. The fingerprint binds the raw subject,
body/body_plain/body_html, MIME, sender, decoded-field markers and complete
classification result. Missing, obsolete, changed or partial evidence falls
back to the existing classifier. OTP/coupon algorithms are unchanged.

The fingerprint consists of serialized evidence length and two 32-bit rolling
accumulators; it is a cache-invalidation hint, **not cryptographic authentication**.
Incoming backup bags lose these two disposable stamp fields before merging
with live mail. Imported content therefore cannot authorize this fast path by
claiming a stamp. Ingestion and detection rescan stamp the result after updating
classification fields. Internal snapshots retain their data. Detection-rule
changes require incrementing `EMAIL_CODE_CLASSIFIER_VERSION`.

For compatible reconstruction, version is `1`. Serialize this ordered tuple
with ordinary JSON array semantics (undefined entries become null): subject,
body, body_plain, body_html, raw_source, from, decodedTextFields, otp,
otpCandidate, couponCode, couponCodes, isReminder, isDeal, dealSummary,
isNewsletter. Replace a truthy dealSummary object with its own `[key, value]`
entries sorted by UTF-16 lexical key order before serialization. Starting at
`0x811c9dc5` and `0x9e3779b9`, update the two 32-bit accumulators for each UTF-16
code unit using XOR followed by signed `Math.imul` with `0x01000193` and
`0x5bd1e995`, respectively. The fingerprint string is the serialized code-unit
length, unsigned first accumulator and unsigned second accumulator separated
by colons. These details specify cache compatibility, not security strength.

Cache retention is access-cleaned after five minutes, capped at 2,048 entries,
with a 4 MiB per-entry limit and these separate accounted-text ceilings:

| Cache                        | Ceiling | Matching and result ownership                                    |
| ---------------------------- | ------: | ---------------------------------------------------------------- |
| Classification               |  96 MiB | Exact five strings; independent coupon arrays/deal objects       |
| Decoded MIME parts           |  32 MiB | Exact source and HTML/plain part kind                            |
| Shared body previews         |  32 MiB | Exact plain, HTML, body, MIME and decoded flag                   |
| Legacy magic-link extraction |  16 MiB | Exact subject, HTML, plain/body, normalized receipt time, sender |
| Magic-link labels            |  16 MiB | Exact MIME, HTML, body and complete link metadata                |

Byte accounting includes input UTF-16 text; MIME and preview caches also count
their derived strings. A separate 32 MiB exact-source/result stamp cache avoids
serializing and hashing unchanged message bodies during repeated ingestion;
it follows the same entry-size, count and five-minute lifetime rules.
An entry exceeding either its per-entry or entire-cache
budget is computed without retention and cannot evict useful entries. These
are ceilings, not measured heap allocation; total engine memory is unbounded
by this table. Oversized mail and working sets larger than the budgets can
still require repeated parsing. No idle eviction timer is introduced.

Legacy negative magic-link scans are cached. Successful provider detection
passes persist `hasMagicLink: false` only when the detector explicitly reports
that result; an absent or failed result remains eligible for later detection.
Stored positive links retain their original precedence. Received HTML still
determines action labels, including same-length label edits. Result links are
copied so callers cannot change another message's cached label.

## PERF-MAP-001 — Optimistic selection and refresh

One `createEmailDisplayMapper` instance belongs to one `selectAddress` call.
The optimistic paint normalizes inbox ownership in the same way as the final
refresh. The mapper compares every source field and nested mutable value plus
the address and display options. IDs alone do not authorize reuse. Matching
records reuse their projected content; read state and translated relative age
are recomputed at every paint. Labels/retention changes or edited source data
force ordinary mapping. Locale-independent cached content cannot freeze age
in a previously selected language.

Evidence copies retain immutable strings without serializing or copying large
bodies. Mutable arrays/objects are independent; sparse arrays, cycles and
prototype-shaped own keys remain data. Native non-plain values conservatively
miss equality rather than being treated as matching content. The instance and
its last projection become collectible after the selection/refresh completes.
Immediate cached paint, loading cleanup and stale-address generation guards
remain active.

## PERF-POLL-001 — Optional unchanged-message omission

The existing `checkEmails` request adds optional
`knownMessages: Record<messageId, sha256>`; no new background message type or
storage schema is introduced. Each revision is SHA-256 of the complete JSON
message with recursively sorted object keys (array order retained), computed
locally with Web Crypto. Up to eight digest allocations are
in flight at once. A WeakMap reuses revisions only while the message object
and its exact evidence remain unchanged.

After the existing provider fetch, persistence, local-only updates and address
existence checks, the handler omits records with identical valid revisions.
The final address-existence check runs after asynchronous delta preparation,
so deletion during hashing cannot publish a successful response for that inbox.
New/edited records retain **all** fields and bodies. Unknown, malformed,
missing and duplicate-ID revisions send complete records. Without
`knownMessages`, the existing full reply remains unchanged. Digest failures
fall back to full transport rather than failing a successful mail refresh.
Both real-provider and demo branches follow this contract; bulk callers retain
their original response shape.

The UI merges returned rows over the exact locally held baseline, preserving
unchanged messages and inbox ownership. Provider-refresh coalescing includes
the baseline revisions: a delta is never shared across different snapshots.
This protocol carries no removal instruction; it preserves the existing
additive mailbox merge and offline retention behavior. Runtime-message body
transfer is reduced; native mailbox reads and provider-network bytes are not
eliminated. Native storage property reordering must not resend unchanged records.

The UI estimates body/plain/HTML/MIME text length without serialization. Below
1,048,576 total code units it keeps the full-response path, avoiding revision
work. At or above that threshold it opts into deltas. This is a transport
heuristic, not a message-size limit. Preliminary native profiling found a roughly 407 KB
reply slower with delta hashing; counterbalanced results for that small case
varied. The 5.8 MB case was consistently faster; no universal crossover
or speed guarantee is asserted. Explicit callers of the optional protocol still
receive the requested delta regardless of this UI heuristic.

## PERF-RENDER-001 — Sanitized body correctness and retention

The key contains the exact HTML source, message ID, receipt timestamp, image
allowance, dark mode and rendering-settings revision. Length alone is
insufficient: two bodies with equal length must not reuse one another's HTML.
JSON tuple encoding avoids delimiter collisions. The per-reader LRU holds at
most 40 bodies and 32 MiB of accounted key/output UTF-16 text. Oversized bodies
render without retention. Settings changes clear every entry and reset byte
accounting. Guarded remote-image preparation remains after sanitization/cache
lookup; it is not cached as proof that a remote request is safe.

## Acceptance and evidence

| Test                                    | Required result                                                                                                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `classification-cache.test.ts`          | Exact-input reuse, expiry, partial/stale classification fallback, result independence and oversized-entry non-eviction                                         |
| `mailbox-projection-reuse.test.ts`      | Unchanged clones skip repeated classification; edits, read state, retention and relative age remain current; magic-link extraction/labels invalidate correctly |
| `address-actions-loadaddresses.test.ts` | Actual select flow paints twice but classifies once; a partial polling reply preserves unchanged stored mail                                                   |
| `email-poll-delta.test.ts`              | SHA revisions omit only unchanged rows; same-length changes, duplicate IDs and `__proto__` IDs remain safe                                                     |
| `message-handler-retention.test.ts`     | Registered demo handler supports both complete legacy and opt-in delta replies                                                                                 |
| `message-evidence.test.ts`              | Nested mutation, absent/undefined values, sparse arrays, aliases and cycles do not produce stale projections                                                   |
| `sanitized-body-cache.test.ts`          | Same-length source changes invalidate, settings reset, LRU and byte bounds hold                                                                                |
| `mailbox-performance.e2e.ts`            | Built handler preserves full replies, omits unchanged mail, sends complete changed bodies, and publishes the changed row                                       |

Named unit files live under `tests/unit/utils/`, `tests/unit/features/` or
`tests/unit/entrypoints/` according to their owner; the last file is under
`tests/e2e/`. Functional browser scenarios use the same test in native Chromium
and Firefox/WebKit build previews. A WebKit preview is not a native Safari
extension test. Profiling and final validation results are recorded in the
companion evidence files; timing claims must name their fixture and browser.

Source: `src/utils/email/{email-mapper,email-poll-delta,message-evidence,
body-preview,magic-link-label,text-evidence-cache,sanitized-body-cache}.ts`,
`src/utils/otp/email-code-evidence.ts`, `src/utils/dsl/email-fetcher.ts`,
`src/features/address/address-actions.ts`,
`src/entrypoints/background/{runtime/message-handler,address/email-storage}.ts`,
`src/features/settings/backup-actions.ts` and `src/utils/types.ts`.

## Captured profiling results — 2026-10-27

The [Brave source-module capture](../05-traceability/evidence/mailbox-reuse/browser-profile.json)
uses 100 synthetic messages, each with 26,407 characters of HTML and a 49,986-character
raw source. Fresh storage-like clones are prepared outside mapping-only timing;
separate results include cloning. The baseline uses this task's preserved
pre-edit dirty files and hash-verified original versions of subsequently changed
clean files. Optional extension APIs are stubbed; this is a mapper CPU fixture,
not installed-extension startup timing. CDP CPU profiles accompany the capture.

| Measurement (median)                                       |   Before |    After |
| ---------------------------------------------------------- | -------: | -------: |
| Fresh-clone projection, excluding clone creation           |  21.8 ms |   4.3 ms |
| Selection's refreshed projection, excluding clone creation |  20.2 ms |   3.6 ms |
| Fresh-clone projection, including clone creation           |  26.2 ms |  11.4 ms |
| Single cold, unstamped projection                          | 287.0 ms | 282.7 ms |

The cold result is a single sample and does not establish a meaningful startup
improvement. Unforced heap readings are diagnostic only; this review makes no
heap-reduction claim. The input working set still fits the enlarged caches
already supplied by the other agent; these results must not be attributed to
replacing the original 8 MiB policy in this follow-up.

The [native Chromium capture](../05-traceability/evidence/mailbox-reuse/native-wire-profile.json)
loads the ordinary production MV3 build in an isolated profile with synthetic
demo mail. It alternates full/delta order over eight observations per mode.
Both use the actual registered handler and native storage; provider network
latency is excluded. Request revisions are prepared before timing, so these
numbers exclude UI revision preparation and are **not** complete refresh times.

| Messages |  Complete reply | Unchanged delta reply | Revision map | Full median | Delta median |
| -------- | --------------: | --------------------: | -----------: | ----------: | -----------: |
| 7        |   407,331 bytes |              30 bytes |    533 bytes |    14.05 ms |     11.75 ms |
| 100      | 5,818,809 bytes |              30 bytes |  7,691 bytes |    86.70 ms |     51.85 ms |

Small-case results differed from the preliminary sequential capture (10.1 ms
full / 15.1 ms delta), supporting the conservative small-mailbox fallback.
The large-case handler round-trip fell by about 40% in the final fixture.
Revision computation, native body reads, first rendering, live-provider polling
and animations still consume work. No statement of whole-browser CPU savings
or elimination of all intermittent spikes follows from these measurements.

Final validation: **4,143 isolated unit tests / 24,371 assertions / 378 files**,
zero typecheck errors or warnings (949 TypeScript-only files), **28/28 audit
gates**, three successful browser builds and **39 browser checks**: 13 native
Chromium plus the identical 13 in Firefox and 13 in WebKit previews. The remote
branch-protection gate skips because no repository is configured; it establishes
no remote-policy result. See [validation record](../05-traceability/evidence/mailbox-reuse/validation.json).
No pre-existing file was removed, unrelated pre-existing code edits remain
byte-identical, and the staged diff is unchanged. Changes are uncommitted.
