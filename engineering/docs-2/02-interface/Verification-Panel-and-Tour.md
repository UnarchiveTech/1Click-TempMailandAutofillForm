# Verification panel and guided tour

The current seven-step overview and per-page first-visit guides are specified in [Reader, gallery and page guides](Reader-Gallery-and-Page-Guides.md). That supplement supersedes the historical global-tour inventory below.

These are different overlays: a nonmodal host-page verification status panel and the modal extension product tour. They use separate document/layer/focus ownership. Status: **IMPLEMENTED source behavior**, no fresh screenshot or live signup verification in this task.

## OTP-UI-001 — Discover code controls

Collect inputs from document and recursively accessible **open** shadow roots. A visible candidate is enabled/nonhidden, at least2×2px, and its computed display/visibility/opacity permits it; later fill uses the stronger shared fillability guard. Exclude postal-code autocomplete and ZIP/postal/pincode metadata. Bare PIN is not automatically postal.

Preference order:

1. First explicit autocomplete=one-time-code; if maxlength1, expand to its recognized digit group, otherwise authoritative whole-code input.
2. Visible text/tel/number/unspecified inputs with strong OTP/verification/2FA/TOTP/MFA/one-time/security/auth/passcode/SMS metadata, or weak code/PIN with security neighbors. Password-type controls are not selected by this keyword branch despite an outdated nearby comment.
3. Clustered single-character group on an OTP-looking page. Single-character means maxlength1, or numeric inputmode with absent maxlength and absent size/small size<=2. Group by parent and grandparent, deduplicate, order by left position then top, choose largest group of4–8; this is geometric left-to-right order even in RTL.
4. Sequential maxlength1 chain of4–8 on an OTP-looking page.
5. First visible short text/numeric-style field on that page, excluding password/email.

OTP-looking page uses URL path/search/hash, title and first12 heading cues. Numeric 4–8 length alone is insufficient outside verification context. A readonly control may be found but subsequently not filled; detection is not write success.

## OTP-UI-002 — Filling

Normalize code to3–16 ASCII letters/digits containing a digit. One input: require fillability, focus, native setter, InputEvent/change/keyup, then localized tooltip. Multiple inputs: validate length **before clearing**. Code cannot be shorter than box count; all single-digit boxes require equal length; last segment maxlength must accommodate remaining characters. On mismatch show localized error and leave values intact.

Clear eligible boxes, write one character each, then for a wider final segment overwrite its value with `code.slice(boxCount−1)`. The slice intentionally includes the last box's already assigned character because it **replaces** that box; using boxCount would omit it. Never remove maxlength to force fit. Nonfillable boxes are skipped rather than forcibly written. Function returns void, including no-input/mismatch early return; a caller awaiting it has not received a boolean “all fields accepted” result.

Evidence: `src/entrypoints/content/otp/otp-handler.ts`, `otp-code.ts`.

## OTP-UI-003 — Wait panel layout and open

One published panel handle per content runtime, inside its closed extension shadow host. A non-skipped new open invalidates earlier setup and cleans the published panel. The early skip-if-not-verification branch increments generation before returning without cleaning an existing published panel; stale connected DOM can remain. Actual discovered OTP inputs also permit open. Default deadline15min; autoFill true unless false; expected email trim/lowercase. Countdown ceil-seconds m:ss ticks each1s. The multi-step caller supplies10min instead of default15. DOM/timer/listeners are installed before initial cache and inbox-refresh awaits, but the active handle is published only afterwards. Dismiss only cleans a published handle; it does not invalidate pending setup when none is published.

Fixed bottom/right24px, minimum260px, maximum min(360px,100vw−32px), padding12×14px, radius14px, surface-container-high, outline border, shadow0 8px 28px at22% shadow role, content overlay layer. Title16/24 weight500; email12/16; status14/20; countdown22 weight700 tabular digits; revealed code20 monospace weight800, .12em tracking, primary-container chip with8×10px padding/radius10.

Visible order: title, optional email, status, countdown, initially hidden code, Copy/Fill/Dismiss row. Copy/Fill initially hidden; Dismiss visible. Row authored gap18px is subject to XS responsive fitting once code actions appear; current fitter caps it proportionately. Buttons min-height40px authored before fitter overrides. Role=status, not aria-modal dialog. Focus moves only when focusOnOpen explicitly true, initially Dismiss and after receipt Copy. Automatic appearance must not steal current page focus.

## OTP-UI-004 — Receipt, refresh, dismissal

On mount read latestOtp once. Candidate must have freshness at panel start (−2s slack) and eventual strict recipient binding; missing either expected/incoming email cannot be applied even if preliminary cache checks allow it through. Live delivery comes through background fillOTP broadcast, not per-second storage reads.

Notify rejects outdated generation, detached panel, deadline reached, malformed code, duplicate normalized code or recipient mismatch. Live notification has no timestamp argument. On acceptance stop countdown, reveal code and Copy/Fill, refit actions and report received with sender clipped60 characters. Best-effort consume the exact cached OTP/recipient pair. AutoFill calls the void fill helper then sets “filled” status and starts optional failure observer; thus this label means the helper completed, **not a verified site submission or field readback**. Detected rejection reports enter-manually and leaves actions reachable. Copy/Fill direct clicks require trusted input. Copy displays Copied after a void bridge resolves even though that bridge contains send/result failure; only a thrown path reaches copy-failed text. It is not affirmative clipboard verification. Manual Fill uses the retained code; no new panel-deadline predicate exists in that button handler.

Panel requests one best-effort active-inbox count-only refresh after opening; it cannot call full checkEmails. A1s timer only updates waiting countdown; timeout stops it and reports timed out. Published-handle dismissal removes panel/timer/failure watcher/fitter and invalidates current generation; no automatic form submit. Left/Right use a list of visible enabled buttons, but their internal index is not synchronized with native Tab/click focus and is not mirrored in RTL. Escape from within panel dismisses; no global Escape handler or previous-focus restoration is installed. Native button keyboard activation supplies Enter/Space. There is no modal Tab trap because the panel is a page status surface.

## OTP-UI-005 — Multi-step watcher

Replace previous watch, generation guard, privacy OTP detection required. Do not show panel solely because email was filled: require OTP inputs or a new pending-verification step not present at watch start. Smart settings must explicitly have smartOtpAttach=true before mounting. Panel opens autoFill with10min timeout; watcher itself stops after20min.

Observe child/subtree mutations and poll DOM every1200ms. Poll storage only when inputs first appear or >=10s since last poll; initial and delayed reads at800/2500/6000ms provide transition retries. Mutation-triggered reads are a separate path and do not use the poll-cadence gate; reads are not coalesced. Broadcast remains primary. Require code plausibility, watcher-start freshness and strict expected recipient. Remember last attempted raw code before void fill, then notify mounted panel, potentially causing another fill. Settings-await setup checks generation, but storage-read completion does not recheck generation immediately before filling: stopping a pending read can still allow insertion. Privacy-off start returns before stopping an old watcher. Cleanup disconnects observer/timers/poll but does not dismiss the panel; panel dismissal does not stop the watcher and a later qualifying tick can reopen it. A stop while panel creation is pending does not automatically clean its eventual returned panel.

The complete helper and four-test evidence, including pending lifecycle and actual button-result limits, is specified in [OTP fill, watcher and submit assertions](../04-engineering/OTP-Fill-Watcher-and-Submit-Guard-Assertions.md).

Evidence: `src/entrypoints/content/otp/wait-otp-panel.ts`, `multi-step-otp.ts`; [Runtime Handler Contracts](../03-architecture/Runtime-Handler-Contracts.md) for refresh/consumption and [Algorithms](../03-architecture/Detection-and-Fetch-Algorithms.md) for extraction.

## TOUR-001 — Steps and layout

Tour's18 ordered steps: welcome, tempEmail, doubleTapCopy, createAddress, searchFilter, searchPills, excludeSyntax, emailList, holdSelect, attachmentBadge, footerNav, manageAddresses, autofillHub, autofillProfiles, autofillCredentials, settings, about, done. Target selectors, placement and copy keys are declarative PRODUCT_TOUR_STEPS in [Constant Catalog](../03-architecture/Constant-Catalog.json). Each step may navigate to its view before target measurement. Missing target centers the card instead of failing/skipping the step.

Body-portaled modal role=dialog/aria-modal with tour layer, trapped focus but body scroll lock disabled. Card width min(300px,100vw−24px), dialog padding/density, radius28px, level3 elevation. Target hole expands by per-step padding(default6px), rounded16px, primary outline and9999px modal-scrim shadow. Underlying target remains click-blocked by overlay; the cutout is visual, not permission to interact. Centered steps use modal scrim/backdrop blur2px.

After navigation wait tick +80ms, scroll target nearest/smooth +60ms, measure. Preferred top/bottom/left/right wins; automatic placement tries below, above, right, then left given card size+16px available. Gap12px; clamp viewport inset8px. Estimate card280×160 until measured, then refine on next animation frame. Resize/capture-scroll remeasure. Generation checks/canceled frame prevent stale derived-step reads after close/destroy.

Order inside card: step dots and current/total count, close/skip icon, title, description, Back (except first)/Next or Finish fitted S-tier row, full-width Skip tour. Next disabled during measurement; Back clamps zero; last invokes onComplete. Escape skips; arrows advance/back; Enter advances except when focused button/link already handles native activation, preventing double advance. Closing resets step index. Persistence of completion/pending tour belongs to tour-storage/caller, not the visual component.

The storage owner uses productTourCompleted, pendingProductTour and productTourVersion(current3). A truthy completion flag counts as completed even if its saved version is older; a version bump does not force replay. Marking complete writes true, version3 and pending=false together. Pending is a separate boolean and can be cleared independently. Completion/pending reads return false on failure; mutation failures reject through the retrying storage helper. Evidence: `src/features/product-tour/tour-storage.ts`, `tour-types.ts`.

## Acceptance

| ID            | Scenario / expected                                                |
| ------------- | ------------------------------------------------------------------ |
| AC-OTP-UI-001 | Visible unbounded OTP autocomplete beside six-digit group          | Explicit whole-code field wins; single-digit autocomplete expands group                                                                                 |
| AC-OTP-UI-002 | Code/box mismatch or readonly box                                  | Mismatch validates before clear; readonly never forcibly written; no claim of verified acceptance                                                       |
| AC-OTP-UI-003 | Two tabs wait for different recipient; missing recipient broadcast | Strict panel ignores wrong/unbound code; does not consume global cache                                                                                  |
| AC-OTP-UI-004 | Email step becomes OTP step in SPA                                 | Watch mounts on qualifying transition; poll cadence is gated, mutation reads separate; pending-read/privacy cancellation limits remain explicit         |
| AC-OTP-UI-005 | Auto panel opens while typing; then trusted Copy/Fill and Escape   | Focus retained unless requested; eligible-button list excludes hidden controls, index can differ from native focus; local Escape cleans published panel |
| AC-TOUR-001   | Missing target or view navigation during pending measure           | Center fallback; old generation cannot reposition new step                                                                                              |
| AC-TOUR-002   | Focus Next and press Enter                                         | Advance once, not twice; Escape skips and restores focus                                                                                                |

All cases are reconstruction acceptance; none was executed by this documentation task.
