# Keyboard, selection and primitive assertions

**IMPLEMENTED, source-reviewed:** eight complete test files listed below contain **51 declaration sites**, yielding **54 ordinary expanded cases** for the current finite loops/`test.each` inputs. Complete `escape-stack`, `shortcut-discovery` and `selection-registry` helpers were corroborated; global shortcut interface/Escape branches were checked at named sections. No tests, native key presses or screen-reader sessions were run.

| Complete test file (relative tests/unit/)              | Declaration sites | Expanded cases |
| ------------------------------------------------------ | ----------------: | -------------: |
| components/primitives/btn.test.ts                      |                 4 |              6 |
| components/primitives/checkbox.test.ts                 |                 2 |              2 |
| components/primitives/dropdown.test.ts                 |                 4 |              4 |
| components/layout/keyboard-tooltip.test.ts             |                 5 |              5 |
| features/keyboard-shortcuts/escape-tiers.test.ts       |                 8 |              9 |
| features/keyboard-shortcuts/escape-stack.test.ts       |                 6 |              6 |
| features/keyboard-shortcuts/shortcut-discovery.test.ts |                 3 |              3 |
| utils/selection-api.test.ts                            |                19 |             19 |

These assertion contracts supplement [accessibility](../02-interface/Accessibility-Specification.md), [shared interaction algorithms](../03-architecture/Shared-Interaction-Algorithms.md), [navigation/layout](../02-interface/Navigation-and-Layout.md) and [component harness behavior](Component-Harness-and-Interaction-Evidence.md). They do not certify every control/page can be used without a mouse.

## KEYASSERT-001 — Shared button and checkbox

Button tests mount the real compiled component through the shared DOM harness and explicitly unmount after each body. Native default type is button; a label, decorative glyph wrapper and SVG are expected. A div-role drop target has tabIndex zero, inset warning ring, responds to synthetic Enter and Space, and forwards one synthetic drop. A destructive filled drop target requires the on-error inset ring rather than error-colored ring. A three-value parameterized body checks disabled/busy/loading for both native and div variants: disabled/tabIndex−1/aria-disabled and zero callbacks after click/Enter.

No computed hit area, visual contrast, pointer drag data, actual browser Space default, real form submission, label fitting or every variant/icon-only accessible name is tested here. Ring classes are presence assertions, not pixel contrast measurement.

Two checkbox bodies activate the native input with `.click()`, wait one zero-delay turn, and assert checked/glyph state plus one callback for ordinary activation; the rejection callback sets native checked false and both states remain unchecked. They explicitly unmount on the success path, but have no `finally`/afterEach cleanup if an earlier assertion throws. They do not dispatch Space, click an associated label, test disabled/mixed/forced-colors states or verify an accessibility tree. Those behaviors require separate evidence.

## KEYASSERT-002 — Dropdown focus and active option

Four bodies mount real Dropdown with one selected, one other enabled and one disabled option. `scrollIntoView` is replaced with a no-op, and a zero-delay timer flushes changes. Tests check: an icon-only trigger's supplied aria-label and menu label; unique aria-controls/label associations for two simultaneous fields even when Date.now is fixed; focus restoration/updated label/list closure after clicking a separately focused option; and ArrowDown navigation to the second then first enabled option, active-descendant/row-active class, option tabIndex−1, Escape preventDefault/list closure/trigger focus.

Cleanup explicitly unmounts both mounted instances after each body; Date.now is restored in finally. No scroll movement, computed visibility, portal positioning, nested modal interaction, Home/End/Tab/typeahead, native screen-reader announcement or real physical keyboard is asserted in these four bodies. The test's active-class check is not a pixel proof of “paint”.

## KEYASSERT-003 — Global controller and Escape dispatch

Five keyboard-tooltip tests call the controller directly with constructed events and fake dependency getters/actions. A DOM-added `role=dialog aria-modal=true` suppresses Ctrl+C/O/R/N/K; removal allows the two copy actions. Ctrl/Cmd+Shift+P opens the palette; Ctrl+P does not invoke it (the test does not assert that browser printing occurs). Ctrl/Cmd+Shift+S invokes the supplied split callback; without it the event is not prevented. Ctrl+A invokes a published list's selectAll and prevents default; with no published list Cmd+A is unclaimed. Delete and Backspace run advertised delete on an active two-record selection; no delete capability or inactive/empty selection leaves Delete unclaimed.

Eight Escape-tier declaration sites include a loop producing separate copy-email/copy-OTP modal tests. Direct synthetic dispatch verifies a registered surface precedes header back/navigation and prevents default; the latest drawer tier cancels before selection; a blocking QR modal closes itself without touching selection; no surface with header-back invokes that callback; absent optional tier/header callbacks preserves legacy reader navigation; addresses/settings/mailbox fallback callbacks differ; bare printable/modifier-only bindings do not fire; modal clipboard shortcuts suppress actions and ordinary state permits them.

The drawer test title suggests both top surface and drawer dismissal, but its actual expectation is **only drawer**. The modal-priority fixture is specifically QR; it is not a complete inventory of modal-owned Escape handlers. Null targets bypass realistic editable-control focus. These tests do not exercise the popup host's own Escape dismissal, real user activation, event listener mounting order, remapped shortcut collisions, every platform chord or all view navigation targets. Current ShortcutsState still includes management/selection/detail fields even where the dispatcher does not read them; test fixture population is not proof each field affects dispatch.

The source Escape order is modal close/suppress → optional cancellation tier → optional header back → view-specific navigation. Only the successful tier branch explicitly prevents default and stops propagation in the inspected fallback region. Do not infer that every navigation/modal path cancels the browser's default merely because that branch does.

## KEYASSERT-004 — Escape registry and tap/hold lifecycle

The Escape registry stores an array of **registration objects**, not unique IDs. Register appends; cleanup removes that exact object if present and is idempotent. Duplicate ID registrations can coexist. Cancel invokes the last callback and returns true without popping it; the owner must unregister when its state changes. Throwing callbacks propagate; no lower tier is tried by this helper. Clear empties the array.

Six bodies check initial emptiness; latest callback; unregister then re-register moving the drawer to the top; removing only one registration; double cleanup; and two repeated cancellation attempts when the owner never unregisters. The “one press at a time” body tests one cancellation only. No test here asserts ID deduplication, automatic pop, throwing-callback recovery or Svelte effect teardown; the implementation does not promise them.

Shortcut discovery defaults to a **450 ms** reveal delay. First press records the physical code and arms a timer; repeated press while held is ignored. Timer rechecks canReveal, canceling if disallowed, otherwise reveals. Release matches `?`, the recorded physical key, or Slash/`/` when no code was recorded; unrelated Shift release does nothing. Cancel clears the timer/pressed state/code and hides a revealed hint. An unrevealed matching release invokes onTap only if still allowed. There is no global listener in this helper; callers own routing and teardown.

Three tests override the delay to **15 ms** and sleep **30 ms**: non-Slash Comma survives Shift/Slash releases until its physical release; tap opens sheet while repeated hold reveals once and matching release hides; cancel and a canReveal change prevent delayed reveal/tap. They do not verify the production 450 ms threshold, focus preservation, actual keyboard layout events, callback exceptions or app teardown. The helper's “focus-preserving” description is a caller/UI property, not an assertion here.

## KEYASSERT-005 — Selection vocabulary, registry and source wiring

The 19 selection-api bodies define action IDs from `Object.keys(SELECTION_ACTION_META)`, so the “every union member has metadata” description is stronger than that enumeration by itself: an omitted type-only union member is not independently enumerated. Tests check each present entry's nonempty icon/drop token, allowed variant/drop effect and class prefix; English key existence (not nonempty string or all-locale quality); and unique drop tokens. Icon names are not resolved against the glyph catalog in these bodies.

Inert APIs are fresh objects with matching key sets and no-op callable verbs; false focus/selection queries; absent optional applyTag; and safe optional await. Default state is inactive/count0/no actions; supplied actions survive. Registry fixtures check active selection publication, inactive non-interference, cleanup, latest **activation** winning versus refresh, stale cleanup not removing a replacement, named dormant lookup, all published lists, active-over-idle keyboard routing and reset. They deliberately include active states with count zero, so active is not inferred from count by this contract.

The complete registry implementation uses per-surface published, activatedAt and touchedAt maps plus an increasing sequence. Each publication updates touch order; activation order changes only when active and no previous entry or its previous state is inactive. It reads additional state fields to establish the caller's reactive dependencies. Cleanup uses object identity. State objects are retained by reference: mutating the same prior state object before republishing changes what the “previous active” comparison sees. The current fixtures use newly constructed state objects; they do not prove every in-place inactive→active transition is detected. The active store chooses by activation; keyboard target chooses active by activation, otherwise idle by touch. These are ordering heuristics, not direct DOM visibility checks.

Source-wiring bodies inspect four named list files for exact imports, surface literals and publication calls; absence of three old strip component names/active-store reads; contract union spelling/order; keyboard verb/container/cursor substrings; one shell hook spelling; strip marker; exact source-reader set and one shell strip spelling; and selected anti-redeclaration patterns in six named suspects. One inventory uses raw `Bun.Glob`, rather than the ignore-aware shared lister. Comments and dead code can satisfy many substring checks. No mounting of all four lists, logical cursor execution, mutation of each row, strip width/placement, live action result or keyboard Tab reachability is asserted by these static bodies. One keyboard-target test comment says unmount hands ownership back, but that step calls full registry reset rather than one surface's cleanup.

## KEYASSERT-006 — Acceptance

| Test ID          | Requirement   | Preconditions and steps                            | Expected result and boundary                                                                  |
| ---------------- | ------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| AC-KEYASSERT-001 | KEYASSERT-001 | Native/div button activation and three busy flags  | Exact DOM/callback conditions, not native drag/paint/fit proof                                |
| AC-KEYASSERT-002 | KEYASSERT-001 | Checkbox accepts/reverts native change             | One callback and matching glyph/native state; no Space/label assertion here                   |
| AC-KEYASSERT-003 | KEYASSERT-002 | Dropdown chosen, disabled, active and Escape       | Four DOM focus/ARIA cases; scrolling stubbed                                                  |
| AC-KEYASSERT-004 | KEYASSERT-002 | Simultaneous fields/fixed clock                    | Distinct linked IDs; Date.now restored; no screen-reader session                              |
| AC-KEYASSERT-005 | KEYASSERT-003 | View-owned modal and global chords                 | Direct controller suppression/dispatch, not physical browser shortcut result                  |
| AC-KEYASSERT-006 | KEYASSERT-003 | Published versus absent/delete-incapable list      | Registry capabilities control claiming/select-all/delete                                      |
| AC-KEYASSERT-007 | KEYASSERT-003 | Escape modal/tier/header/navigation order          | Preserve callback/default-prevention distinctions and finite fixture scope                    |
| AC-KEYASSERT-008 | KEYASSERT-003 | Read drawer and modal test names versus assertions | Only drawer cancels; QR does not establish every modal handler                                |
| AC-KEYASSERT-009 | KEYASSERT-004 | Duplicate IDs/cleanup/cancel/throw                 | Registration identity and owner removal; no auto-pop or fallback on throw                     |
| AC-KEYASSERT-010 | KEYASSERT-004 | Original key release and tap/hold/cancel           | Delay 450 ms in source, tests 15/30 ms; no actual layout/focus proof                          |
| AC-KEYASSERT-011 | KEYASSERT-005 | Action union versus metadata enumeration           | Metadata-derived population cannot independently prove all type-only members exist            |
| AC-KEYASSERT-012 | KEYASSERT-005 | Metadata keys/icons and inert APIs                 | Presence/finite values and no-op behavior, not translation/glyph rendering                    |
| AC-KEYASSERT-013 | KEYASSERT-005 | Active/idle/refresh/replacement cleanup            | Source ordering and identity rules; active flag independent of count                          |
| AC-KEYASSERT-014 | KEYASSERT-005 | Mutate prior state reference then republish        | Retained references affect prior-active comparison; current fixture does not cover transition |
| AC-KEYASSERT-015 | KEYASSERT-005 | Static four-list/shell wiring checks               | Substrings/regex inventory distinguished from live cursor/action execution                    |
| AC-KEYASSERT-016 | KEYASSERT-005 | Ownership teardown comment and test step           | Full reset is not a one-surface unmount assertion                                             |
| AC-KEYASSERT-017 | KEYASSERT-006 | Count full file bodies and finite expansions       | 51 declarations/54 cases; test.each/loops explicit                                            |
| AC-KEYASSERT-018 | KEYASSERT-006 | Cleanup and rendering evidence                     | Harness/unmount distinctions retained; no native input/screen-reader claims                   |
