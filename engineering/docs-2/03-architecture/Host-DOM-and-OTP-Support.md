# Host DOM, field recovery and OTP delivery support

Status: **IMPLEMENTED**, with the limitations below verified from active helpers and named caller sections. This supplements [autofill/signup](../01-product/Autofill-and-Signup.md), [host controls](../02-interface/Host-Autofill-Controls.md), [verification panel](../02-interface/Verification-Panel-and-Tour.md) and [content support](Content-Support-and-Telemetry.md). It specifies current behavior; it does not certify hostile-page isolation, universal field compatibility, challenge completion or native browser delivery. Existing tests were read, not executed for this chapter.

## HOSTDOM-001 — Field eligibility is a local geometry/editability predicate

`isFillableField` accepts an input, select or textarea. Reject an input of type hidden; reject disabled or readOnly fields. Read its bounding rectangle and own computed style: reject width or height below2px, display:none, visibility:hidden or opacity exactly the string0. Geometry/style exceptions return false. Otherwise return true. ReadOnly is tested only where that property exists.

This helper does **not** test viewport intersection, offscreen coordinates, ancestor opacity, inert, aria-hidden, overlap/hit testing, or syntactic suitability of every input type. It does not explicitly require isConnected; detached fields usually have zero geometry, but a synthetic/nonstandard positive rectangle can pass. Do not reinterpret the source's broader offscreen-harvesting comment as a viewport test. The unit test titled off-screen uses a zero-size rectangle, not a positive-size field outside the viewport.

Main email/name/username/password and OTP owners use this predicate alongside their own discovery/intent checks. Eligibility alone is neither website authorization nor proof a field accepts the emitted value.

Evidence: complete `src/entrypoints/content/autofill/fillable.ts`; consumers in form-filler and otp-handler. The main fill sequencing and native setter/event behavior remain in their existing owners.

## HOSTDOM-002 — Human verification signals and scan order

`detectHumanVerification(root=document)` returns detected plus optional provider (recaptcha/hcaptcha/turnstile/generic) and signal (widget/response-field/prompt). Missing document returns undetected. Rendering requires own hidden/aria-hidden checks, own computed display/visibility/opacity where available and positive width/height; this is not full ancestor/hit-test visibility. Selector-query failure is treated as no match.

Provider queries run in this order; the listed selectors and case-insensitive attribute comparisons are part of the matching corpus:

| Provider  | Ordered widget/response selectors                                                                                                                                                                                                 |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| recaptcha | `.g-recaptcha`; `[class*="g-recaptcha" i][data-sitekey]`; `[id*="g-recaptcha" i][data-sitekey]`; `iframe[src*="recaptcha" i]`; `textarea[name="g-recaptcha-response"]`; `textarea[id="g-recaptcha-response"]`                     |
| hcaptcha  | `.h-captcha`; `[class*="hcaptcha" i][data-sitekey]`; `[id*="hcaptcha" i][data-sitekey]`; `iframe[src*="hcaptcha" i]`; `textarea[name="h-captcha-response"]`; `textarea[id="h-captcha-response"]`                                  |
| turnstile | `.cf-turnstile`; `[class*="cf-turnstile" i][data-sitekey]`; `[id*="cf-turnstile" i][data-sitekey]`; `iframe[src*="challenges.cloudflare.com" i]`; `input[name="cf-turnstile-response"]`; `textarea[name="cf-turnstile-response"]` |

Response-field queries may match hidden fields. Read a string value property, otherwise the value attribute, and trim. A nonempty response is treated as completed; an empty explicit response field detects pending verification. For each selector use the first eligible match, so an additional matching response later in the same selector is not automatically authoritative.

Before accepting a visible widget, search that provider's response selectors in the supplied root **and its whole owner document**. Any nonempty provider response suppresses that widget, even when the response belongs to another instance/form. A separately encountered empty response selector can still detect pending verification later. The helper reads token presence, but does not solve, click or submit a challenge.

### Waiting-page and generic prompts

Before ordinary provider scanning, the document title must exactly match Just a moment, optionally followed by three periods or an ellipsis, case-insensitively after trim. Then either:

1. A rendered, nonempty `#challenge_title` plus a script URL containing `/cdn-cgi/challenge-platform/`; the script itself may be hidden.
2. A rendered `main h2` or `[role="main"] h2` whose trimmed text starts Performing security verification, Verifying you are human or Checking your browser.

These combinations detect generic/prompt. A normal article with similar prose and another title does not satisfy this special branch.

Generic candidates are rendered dialog/alert/aria-live or class/id captcha/challenge/verify elements. Collapse whitespace and match case-insensitive English phrases: verify (that) you're/you are human; I'm not a robot; complete (the) security/human check; confirm you are not a robot; checking your browser; human verification required. **This helper has no candidate-count or text-length cap.** Bounds used by success/username detectors must not be attributed to it. It does not traverse inaccessible closed roots or obtain private provider bot scores.

The low-level form filler checks the form then document before generating credentials. A detected challenge returns verification_required with empty filled/skipped lists. Runtime form-presence responses also use this detector. A fresh invocation after human completion may proceed; helper detection is not proof that the server will accept the signup.

Evidence: complete `src/entrypoints/content/autofill/challenge-detector.ts`; form-filler pre-generation branch; content-runtime form-presence checks. Do not substitute comments describing intended boundedness for these active loops.

## HOSTDOM-003 — Username rejection association and local proposals

The model distinguishes taken and invalid. Taken classification wins if both match. There is no special negation exclusion. Standalone classification does not cap its text; the DOM reader caps each associated text to512 UTF-16 units and at most16 candidates per group.

| Classification | Shipped host-language signals                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| taken          | English already exists/taken/used/in use/registered; username/login/handle/account followed within60 characters by taken/unavailable/not available/in use. German bereits vergeben/verwendet; French déjà utilisé/pris; Spanish ya existe/está en uso; Japanese 既に within12 characters of 存在/使用 or すでに within12 of 使用; Chinese 已 within12 of 存在/使用/占用; Thai ถูกใช้แล้ว; Arabic مستخدم بالفعل/موجود بالفعل. |
| invalid        | English invalid/not allowed/not valid/must/too short/too long; German ungültig/nicht erlaubt; French invalide/non autorisé; Spanish no válido/inválido; Japanese 無効/使用でき; Chinese 不合法/无效/無效; Thai ไม่ถูกต้อง; Arabic غير صالح.                                                                                                                                                                                  |

Signals are case-insensitive regular-expression matches, not translated extension labels. Whitespace between the corresponding multiword phrase tokens is flexible. The broad English must signal has no word-boundary requirement of its own.

DOM reader order:

1. Combine aria-errormessage and aria-describedby IDs, preserve order, keep first16, resolve within the field's document/shadow root. Accept visible taken text; invalid text additionally requires aria-invalid exactly true.
2. Native patternMismatch, tooShort or tooLong means invalid.
3. Inspect first16 parent descendants matching role=alert, aria-live, .error, .invalid, .field-error or .error-message. Use only if this parent has at most one nonhidden input/select/textarea. This prevents shared-container errors for another field from driving replacement.
4. If aria-invalid=true, classify the native validationMessage; otherwise return no rejection.

Here visibility rejects a closest hidden/aria-hidden=true ancestor, own display:none/visibility:hidden and nonpositive rectangle height. It does not test width/opacity, and does not wrap all DOM operations in an exception guard.

Candidate acceptance uses min=max(1,input.minLength), max=512 for absent maxlength, otherwise min(512,maxLength). Require nonblank trim and **raw** value length within limits. Test a detached clone with disabled/readonly removed and the candidate assigned. Reject patternMismatch/typeMismatch/badInput; do not use clone.validity.valid, which would import stale server customValidity state.

Proposal generation is bounded to16 rounds. Remove characters other than ASCII letters/digits/underscore from the generated base and truncate to max. Each round generates a secure token of length max(min,min(max,6)); build letters by replacing digits with a, and digits by mapping every token character's character code modulo10. Try, in order: base with digit suffix; lowercase alphabetic base with letters; uppercase alphabetic base with uppercase letters; digits alone; token alone. Prefix/suffix fitting truncates to max. Return the first locally accepted candidate not in the caller's lowercase rejected set. If min>max or no candidate passes, return null for manual editing.

This is not a general regex solver, remote availability lookup or submit action. Main recovery controller owns debounce, persistence, pending lifetime and explicit user activation; see the product flow.

Evidence: complete `src/entrypoints/content/autofill/username-recovery-model.ts`; username recovery flow in [Autofill and Signup](../01-product/Autofill-and-Signup.md). [RECOVER-001–004](Username-and-Email-Recovery.md) specifies the controller's actual prompt, replacement, queue, resume/stop and durable/session patch behavior; model-only assertions do not certify those lifecycles.

## HOSTDOM-004 — OTP shape, arrival-time and recipient predicates

Canonical normalization accepts strings only. Trim and remove all whitespace/hyphen runs; require3–16 ASCII alphanumeric characters and at least one ASCII digit. Preserve letter case. `isPlausibleOtpCode` reports whether normalization would succeed; it does not mutate the caller's raw string. This wider content bound is distinct from background extraction's3–8 limit.

`otpFreshEnough(receivedAt,sinceMs,slackMs=2000)` requires finite positive numeric receivedAt and finite sinceMs. **Strictly greater than1e12 is milliseconds; everything else is multiplied by1000.** Require receipt at least sinceMs−slack and no later than now+2minutes. No independent maximum age is enforced by this helper; an old sinceMs remains an old threshold. It does not itself apply the user's verification maximum-age/declared-expiry policy. Slack is not separately normalized. This threshold differs from the generic time conversion helper.

Metadata clipping returns empty for missing/falsy text, unchanged text within max(default60), otherwise the first max−1 UTF-16 units plus ellipsis. It is not grapheme-aware and does not validate the max argument.

Generic recipient matching extracts between first opening and last later closing angle bracket, otherwise trims the full string; trim/lowercase both sides. If either normalized address is empty, accept; otherwise require equality. Wait-panel matching first requires both **raw strings** to be trim-nonempty, then delegates. This stricter presence check is not a full mailbox parser: nonempty `Name <>` can normalize empty and reach the generic permissive branch. Domain authorization is a separate check.

Evidence: complete `src/entrypoints/content/otp/otp-code.ts` and `otp-recipient.ts`; [detection boundary](Detection-and-Fetch-Algorithms.md#alg-otp-004--content-boundary) and [verification validity](../01-product/Backup-and-Detection.md).

## HOSTDOM-005 — Live broadcast is best effort; receiving paths differ

Background `broadcastOtpToTabs` queries HTTP/HTTPS URLs, returns quietly on query failure, retains numeric tab IDs and sends fillOTP to each. Await allSettled; individual send rejection does not fail the ordinary helper. It returns no delivery counts or acknowledgement aggregation. No explicit frameId/allFrames choice, opt-in filtering, recipient binding, shape normalization or freshness check occurs here. Its typed payload is otp plus optional sender/senderName/subject/recipient. **It has no receipt timestamp.**

Ingest selects the newest raw-received-at-ranked OTP among newly ingested unique messages and broadcasts before updating latestOtp storage. A broadcast is not proof the newest cache commit succeeded, or any page filled a code. Latest-cache freshness/expiry guards do not add a timestamp to this transport.

| Receiving lane                         | Actual checks at this boundary                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| content-runtime with active wait panel | Refresh privacy: OTP detection allowed; reject blocked domain; require nonempty string OTP; require current host related to sender; delegate to panel and report handled/panel_rejected. Panel is an explicit one-shot request, so this branch precedes persistent OTP opt-in.                                         |
| content-runtime without panel          | Same privacy/block/nonempty and host/sender relation checks; additionally directional host-scope membership in OTP opt-in list, then await fillOtp and report handled=true. This branch has no expected-recipient comparison or receipt-time check of its own. fillOtp's own eligibility/shape logic still applies.    |
| panel applyOtp, including live notify  | Current request, connected panel, not expired, deadline not reached; canonical OTP shape; suppress same normalized code; strict raw-presence recipient binding. There is no received-at argument here. Show code/actions, translate status, consume cache best-effort, then optionally fill while rechecking lifetime. |
| panel initial stored latestOtp         | Requires otpFreshEnough against panel start; loose preliminary recipient condition, then the same strict applyOtp above. The preliminary permissive condition does not bypass applyOtp.                                                                                                                                |
| multi-step storage watcher             | Plausible code, watcher-start freshness and strict recipient check; owner finds eligible OTP fields. Records raw lastFilled before awaiting fillOtp. Completion/log is not a per-field acceptance acknowledgement.                                                                                                     |

Runtime rejection reasons include site_disabled, blocked, invalid_otp, unrelated_tab, not_opted_in, panel_rejected and logged fill_failed. `handled=true` after a void filler is a control-flow outcome, not proof the website accepted every field or the code. No universal live-broadcast age guarantee should be reconstructed from the cached watcher guard.

Evidence: complete `src/entrypoints/background/address/otp-broadcast.ts`; email-storage new-message broadcast/latestOtp section; content-runtime fillOTP handler; wait-otp-panel applyOtp/initial-cache; multi-step-otp storage watcher. The full higher-level waiting, consumption and service-site matching contracts remain in their existing owners.

## HOSTDOM-006 — Closed shadow host, tokens and repair lifetime

One module remembers host/root. Host ID is underscore plus a Math.random base36 slice; class prefixes oc-btn-/oc-container-/oc-popup- each add a six-character random slice. These are session/context identifiers, not cryptographic secrets. Use a closed shadow root to keep ordinary page traversal out of injected descendants, not as a general extension-presence or hostile-page security guarantee.

Host critical CSS is fixed/inset0; width/height0; overflow visible; border/margin/padding0; pointer-events none; popup layer; opacity1/visibility visible/display block; transform none/clip auto/clip-path none/filter none, all important. Reapplication replaces the entire cssText, then reapplies active theme and content typography custom properties. Descendant controls own their pointer behavior.

Import immediately starts a **single** themeColors read through the background bridge. Start flag is set before awaiting. Nonempty stored object wins without token-name/value schema validation in this helper; missing/failure uses precomputed light-standard defaults. Once settled, cache the record and apply to a connected host; future creations reuse it. No retry or live theme-storage listener is registered here. First paint can use defaults while the read is pending, despite the stronger comment about final colors arriving first.

Get/create returns null without document, otherwise reuses connected remembered host or lookup by random ID. If no connected host, reset remembered root, create/style/append a host to body when available, remember it, and start guard. Missing body has no private DOM-ready wait. Existing host is restyled and moved to body. Attach closed shadow; on failure try a custom _shadowRoot reference, else remove/reset and recursively retry. There is no explicit bounded retry count.

The guard is installed once, observes documentElement childList/subtree, and captures its **first host**. On mutation reappend that host if detached; otherwise repair only inline display:none or visibility:hidden. It does not observe attributes, so a style-only change need not trigger repair. `protectShadowHost` explicitly restyles the current host for callers/watchdog. If another host is created before the original guard reattaches its captured host, this module does not retarget the existing observer; original and replacement lifetimes can differ. No public observer/theme reset or full host teardown is provided by this helper.

Evidence: complete `src/entrypoints/content/dom/shadow-dom.ts`; runtime watchdog/protection callers; [design tokens](../02-interface/Design-System.md) and content typography/constants. Document-level mutation observation does not traverse closed shadow contents.

## HOSTDOM-007 — Three separate temporary feedback styles

These injected overlays are not the extension app's toast stack or AppTooltip. All receive already-localized plain text via textContent; all are fixed, pointer-inert at CONTENT_Z.tooltip, use system-ui/sans-serif and horizontal viewport inset8px. Append to shared shadow root, falling back to document.body; absent body is not independently handled here.

| Property                   | showTooltip                                                                                         | showConflictChip                                             | showFillMicroStatus                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------------- |
| Marker                     | data-1click-tooltip                                                                                 | data-1click-conflict-chip                                    | data-1click-fill-status                             |
| Semantics                  | No role/live/aria-describedby assigned                                                              | role=status                                                  | role=status                                         |
| Padding/radius             | 8px12px /4px                                                                                        | 8px12px /999px                                               | 8px12px /10px                                       |
| Type                       | 14px, inherited normal weight/line-height                                                           | 12px/600/1.3                                                 | 12px/600/1.35                                       |
| Max width                  | min(250px,100vw−16px)                                                                               | min(320px,100vw−16px)                                        | min(360px,100vw−16px)                               |
| Fill/ink                   | inverse-surface/inverse-on-surface                                                                  | error-container/on-error-container                           | primary-container/on-primary-container              |
| Border                     | none                                                                                                | error40%,1px                                                 | primary35%,1px                                      |
| Shadow                     | 0 2px10px shadow20%                                                                                 | 0 4px14px shadow18%                                          | 0 4px14px shadow14%                                 |
| Initial placement          | Horizontally centered on anchor, above with8px gap when possible, otherwise below with bottom clamp | Anchor-left, below6px when it fits, otherwise above          | Anchor-left, below8px when it fits, otherwise above |
| Lifetime / delayed removal | default content toast duration3000ms /300ms                                                         | default6000ms /280ms                                         | default5000ms /280ms                                |
| Layout tracking            | Capture scroll and resize only                                                                      | Scroll/resize, optional ResizeObserver and mutation tracking | Same as conflict                                    |

Tooltip's _isError argument does not change its palette. Every call replaces previous overlays of its **own marker** only; one of each can coexist. A disconnected anchor returns before replacing the old same-kind overlay. There is no cross-kind queue/cap or action/copy control.

Entrance is opacity0/translateY3px to1/0 on next animation frame; exit opacity0/translateY−2px. Transition140ms cubic-bezier(.2,0,0,1). Reduced motion disables transition and immediately sets visible, but retains the expiration/removal timer delays.

Conflict/status placement prefers below when height fits at bottom−8, otherwise above clamped top8; left clamps to viewport8. An oversized overlay is not guaranteed fully contained vertically. Tracking coalesces one animation frame, observes anchor/overlay resize where available and document mutations childList/subtree plus class/style/hidden attributes. Ignore mutations targeted within the overlay. No characterData observation, closed-shadow traversal or all-attribute/layout-change guarantee. Detachment is discovered at a reposition/fade check, not continuously in the tooltip branch.

Each record owns fade/remove timers and disposal callback. Disposal clears both timers, invokes callback, removes registry entry and node. ClearInjectedFeedback disposes every record and runtime calls it during navigation/pagehide cleanup. Disposal callbacks are not wrapped in catch, so a throwing callback can interrupt that cleanup. Tooltip's entrance frame is not explicitly canceled; its callback checks connection before writing.

Evidence: complete `src/entrypoints/content/dom/tooltip.ts`, runtime clearInjectedFeedback consumers and content constants. Source geometry/role attributes do not establish actual screen-reader delivery or fresh pixels.

## Acceptance contracts

Cases below specify faithful current behavior, including limits; they are not newly passing test results. Use synthetic page/storage values and native-browser lanes for outcomes that synthetic DOM cannot establish.

| Test ID        | Preconditions                                            | Steps                                                                                                         | Expected result                                                                                                                               | Requirement |
| -------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| AC-HOSTDOM-001 | Editable field with stubbed positive rectangle           | Test hidden/disabled/readOnly, sub2px and own hidden styles; then move positive rect beyond viewport          | Listed local exclusions return false; beyond-viewport coordinates alone do not fail                                                           | HOSTDOM-001 |
| AC-HOSTDOM-002 | Provider widget plus response fields                     | Test hidden empty response, nonempty response outside form, second empty explicit response                    | Presence/value order and root+document completion suppression match the provider algorithm                                                    | HOSTDOM-002 |
| AC-HOSTDOM-003 | Waiting-page heading/script and generic article fixtures | Vary exact waiting title, rendered heading, script and generic prompt text                                    | Require declared waiting-page combination; normal article alone does not trigger it; no invented scan cap                                     | HOSTDOM-002 |
| AC-HOSTDOM-004 | Username field with describedby/native/local errors      | Vary aria-invalid, hidden hint and shared multi-field parent                                                  | Taken associated hint accepted; generic invalid hint needs aria-invalid; unrelated parent error excluded; native format flags work            | HOSTDOM-003 |
| AC-HOSTDOM-005 | Pattern/length constraints and rejected set              | Request local proposal; use stale customValidity and impossible constraints                                   | Clone ignores stale server error; returned candidate meets local predicate/not rejected; at most16 rounds, otherwise null                     | HOSTDOM-003 |
| AC-HOSTDOM-006 | OTP strings/times/recipient metadata                     | Normalize separators and invalid shapes; probe1e12 threshold, start slack, future skew and missing recipients | ASCII3–16 with digit, case retained; exact time threshold; generic permissive absence versus panel raw-presence check preserved               | HOSTDOM-004 |
| AC-HOSTDOM-007 | HTTP tabs with numeric/missing IDs and rejecting sends   | Broadcast, then vary panel/opt-in/privacy/related host and cache age                                          | Best-effort tab transport; listener branches reject independently; cached freshness does not imply timestamp-bearing live delivery            | HOSTDOM-005 |
| AC-HOSTDOM-008 | Slow/failing theme read and body/host mutations          | Create host before read settles; remove/change host and invoke explicit protection                            | Defaults available immediately; one-shot theme; closed root and critical styles; child-list guard differs from style-only repair              | HOSTDOM-006 |
| AC-HOSTDOM-009 | Connected field and all three overlay types              | Replace same type, move/resize anchor, detach and clear feedback                                              | Own-type replacement only; tooltip tracks viewport events; chips additionally observe declared layout signals; owned timers/listeners dispose | HOSTDOM-007 |
| AC-HOSTDOM-010 | Reduced-motion and accessibility inspection              | Open each feedback kind and inspect roles/timing/style                                                        | Tooltip lacks role/association; chips role=status; no transition but original expiration/removal delays retained                              | HOSTDOM-007 |

Existing assertion links and their limitations are in [Testing Specification](../04-engineering/Testing-Specification.md). Outstanding native interaction and threat-model gaps remain in [Documentation Gaps](../05-traceability/Documentation-Gaps.md).
