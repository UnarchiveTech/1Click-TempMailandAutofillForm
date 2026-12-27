# Interaction specification

The tables specify active shared interaction patterns. Page-specific business transitions live in the four product flow documents linked from [Functional Specification](../01-product/Functional-Specification.md). [UI-Control-Catalog](../05-traceability/UI-Control-Catalog.md) enumerates 911 native/shared markup controls with source-order IDs, attributes, labels and conditional ancestors. It is structural evidence, not a substitute for the state transitions below; unresolved individual callbacks remain UNVERIFIED.

## INT-001 — Navigate and load

| Initial state            | Trigger/precondition           | State/feedback                                                               | Success                                              | Failure/cancel                                                                      |
| ------------------------ | ------------------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| hydrated view            | nav destination or command     | validated View, tab and context update; selection/detail reconciled by owner | render matching screen in shared shell, record visit | unknown handoff rejected; lazy import failure shows retry/fallback state            |
| selected message/address | row activation                 | select stable record, prepare detail/tab                                     | standalone page or split detail according layout     | missing record must use available fallback, not forge record                        |
| popup/panel              | expand to app                  | write one-use handoff then open app.html                                     | app restores compatible view/thread/address          | localized operation failure/log where handler provides it; original context remains |
| subpage                  | header Back or Escape fallback | owner navigation state cleanup                                               | return parent/hub                                    | active modal/transient consumes Escape first                                        |

Lazy view handles start importing on the first component/failed accessor read by a consuming branch, once per handle. Unused sibling handles do not prefetch on owner initialization. Preserve LoadingState while a first visit waits and the localized ViewFallback alert on failure; no automatic retry button is supplied. See [BOOT-003](../03-architecture/UI-Startup-and-Synchronization.md#boot-003--lazy-component-state-eagerness-and-failure-boundary).

## INT-002 — Shared modal lifecycle

Open flag mounts the shell, portals it, records opener, locks body scrolling when configured, then attaches focus trap after render. Visible title/description label the dialog; icon-only close has localized name. Scrim is pointer dismissal, not a Tab target. Escape dismisses the innermost eligible surface; a dropdown stops propagation to avoid closing its parent dialog. Busy handlers may reject close; ordinary close restores focus only to an opener still connected. Teardown cancels delayed focus/listeners and restores prior overflow. Hand-rolled dialogs and bodyScroll=false layouts retain their explicit exceptions.

State machine:

```mermaid
stateDiagram-v2
  [*] --> Closed
  Closed --> Editing: open + seed once
  Editing --> Saving: valid confirm
  Editing --> Closed: cancel/close/scrim/Escape allowed
  Editing --> DirtyConfirm: guarded close with changed draft
  DirtyConfirm --> Editing: keep editing
  DirtyConfirm --> Closed: discard
  Saving --> Closed: persistence accepted
  Saving --> Editing: persistence rejected + error
```

Dirty confirmation applies only where implemented (for example identity and single-tag editors); do not automatically add it to every shell consumer. `ModalDialog` does not itself supply every product-level draft comparison.

## INT-003 — Dropdown and tabs

Dropdown closed: Enter/Space/Up/Down opens if enabled and options exist. Focus remains owned by trigger (explicitly focused for Safari). Highlight selected enabled option, else first enabled. Open: arrows wrap enabled options; Home/End first/last; Enter/Space select, write value, invoke onchange, close and restore trigger focus. Escape closes only dropdown; Tab closes and permits next focus; outside pointer closes without forcing focus. Portaled fixed menu repositions on scroll/resize and clamps8px viewport gutter,6px trigger separation, opens above if needed. Default max-height min(15rem,60vh). Disabled option never selects. Exact trigger variants/sizes are in component inventory and design token catalog.

Tabs: roving tabindex selected0others−1, role=tablist/tab with corresponding panel IDs. Click changes bound activeTab and invokes onchange. Direction-aware horizontal arrows wrap/select/focus; Home/End ends. Scroll selected tab nearest, smooth unless reduced motion. Optional badges show0but hide null/undefined. Underline vs pill is a visual variant, not separate navigation semantics. Optional sidebar mirroring publishes active tabs and clears on destroy. Drag callbacks are separate from keyboard selection.

## INT-004 — List cursor, selection and reordering

DOM focus is the cursor. Rows identify stable ID with data-selectable-row and an optional data-row-primary control; nonprimary wrapper uses tabindex−1 to avoid hundreds of added stops. The owning list is chosen by focused row, not whichever list last refreshed during a split transition. Virtual lists first expose destination logically before focusing it.

| Trigger                                     | Preconditions                                           | Mutation and feedback                                                                             |
| ------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| avatar/check activation                     | selectable row                                          | toggle selected ID, publish selection count/actions                                               |
| Up/Down                                     | focus in owning list/selection strip; no Ctrl/Meta/Alt  | move cursor, clamp at ends; entering list goes first/last                                         |
| Shift+Up/Down                               | same                                                    | move then set destination selected, never toggle it off                                           |
| Tick focused row (default X)                | focused owning list/strip, configured chord             | toggle focused row                                                                                |
| Enter                                       | bulk selection active                                   | run list-advertised first action, matching strip order                                            |
| Enter                                       | no selection                                            | native row primary activation remains available                                                   |
| Escape                                      | active selection is newest transient                    | clear selection, prevent browser popup dismissal                                                  |
| Select all matching                         | nonempty filtered universe                              | select full matching universe, including offscreen logical/cross-inbox rows                       |
| Reorder up/down (default Alt+Shift+Up/Down) | reorder-enabled row; not editing text; configured chord | swap neighbor using before-target convention; await save, preserve focus if user has not moved it |
| pointer drag/drop                           | stable source and target IDs                            | re-resolve latest order under owner lock; remove then insert before target                        |

Alt/Ctrl/Meta chords otherwise remain available to browser and configured shortcuts. [Editable commands](Sidebar-Settings-Tabs-and-Editable-Shortcuts.md#req-nav26-003--configurable-commands-and-editor) include row ticking/reordering and former fixed palette/search/message shortcuts. Selection changes which contextual shell strip is active. Unmount unregisters owner state and Escape tiers. Bulk operations must resolve full IDs to live records and report actual outcomes where the action implements partial results.

## INT-005 — Search, results, history and voice

Focus opens the search flyout and invokes owner focus callback. Input changes bound value and onChange. Empty query shows scoped history; nonempty query shows results or configured no-results row. Reset active result to−1on query or results change. Submit trims, persists nonempty scoped history and invokes onSubmit, closes history/shortcuts. Blur delays180ms and leaves flyout open if focus is in its portaled subtree. Dispose clears timers/recognition and reports input ref changes. The remaining keyboard/history behavior is captured in the control catalog; do not confuse a history remove action with the row's search action.

Slash button/typed leading slash reveals supplied shortcuts, grouped include/exclude. Owner parser determines token meaning; see RULE-012. Animated placeholders use complete localized sentence templates with supplied search targets, not arbitrary concatenation. Aria label is stable meaningful copy independent of a rotating example.

Voice is visible only if per-component flag, stored voiceSearchEnabled (default true), and SpeechRecognition/webkitSpeechRecognition constructor all allow it. Start uses document language, then browser language/en-US; continuousfalse/interimtrue. Interim onChange throttles280ms; final applies immediately. Clicking while listening stops. Expected abort does not error-toast; other recognition/start failures log and toast. Constructor presence is **not** proof browser popup microphone/recognition permission succeeds. No guaranteed support across all browser contexts is implied.

Command palette: Ctrl/Cmd+K, body-portaled dialog, query field, named close, ranked max40results. Empty query hides queryOnly commands. Rank exact label, prefix, contained label, then hint/keywords; match position breaks ties. Query change selects index0; result shrink clamps. Up/Down clamp, Enter runs selected, hover selects. Selected option scrolls nearest. Run closes first then invokes command in microtask. Escape/scrim/close dismiss; restore focus. No-result message localized.

Settings search supports direct language:<alias>; choosing executes language change, clears query and reports failure. Ordinary result navigates or scrolls/focuses original control with temporary highlight. This does not imply that arbitrary `setting:value` commands exist.

## INT-006 — Tags and colors

Set-tags dialog seeds once per opening using untrack, so background color refresh cannot erase an in-progress input. Current tags use canonical lowercased color lookup. Comma commits all completed names, leaves trailing segment editable; Enter/Add commits remaining text. Validate batch names up to32chars before mutating; case-insensitive duplicates add idempotently. Backspace on an empty input removes the last selected tag. This is draft editing until Save, not immediate persistence on every comma.

Order: persistent tag-name label/input+Add, color row, selected preview, remaining existing tags. Selecting existing removes it from available list and places it in preview, never duplicate display. Removing preview returns it to available. Color swatch has radio semantics,48pxhit target/32pxcolor; eight choices in a4column grid, custom color button. Arrow/Home/End navigates and picks, RTL-aware. Tick only exact current palette color ignoring case; custom/no-choice leaves all unticked. A pick recolors **all selected draft tags**, and save fans existing tag color to all address carriers; disclose affected address count. Save includes complete tag array, guarded against reentry; return false/throw keeps open with error. Inert draft while saving; Cancel/gear disabled then. Gear closes and opens Organize tags.

Create/edit **single** mailbox tag is a different editor: comma forbidden, assignment checkboxes and dirty/reset rules. Label editor is also separate. Do not reuse comma semantics indiscriminately.

## INT-007 — Async feedback

| State                       | Feedback                                                 | Action semantics                                      |
| --------------------------- | -------------------------------------------------------- | ----------------------------------------------------- |
| first load                  | skeleton sized to available viewport                     | not fake empty result                                 |
| refresh with data           | preserve content/focus, busy indicator if supplied       | avoid full-screen flicker                             |
| genuinely empty             | EmptyState with relevant create/setup action             | distinguish no-match from no-data                     |
| no matches                  | search-specific empty with clear/recovery                | preserve original records                             |
| user operation failure      | localized error/toast plus diagnostic log                | rollback optimistic state where handler implements it |
| partial bulk result         | report succeeded and vanished/failed as implemented      | counts use actual processed records                   |
| timed undo                  | toast action bound to revision or diff-based restoration | don't assert every old snapshot callback is guarded   |
| clipboard countdown elapsed | pending/unverified until readback                        | never claim cleared from elapsed time alone           |

Toasts expose error alert vs other status, pause expiry during focus, resume remaining duration when focus leaves, close with delayed removal and restore a reachable page focus target when necessary. Toast default local fallback3seconds; shared store may supply a different duration. Entrance fly220ms/y12,0for reduced motion; fade-removal timer300ms. [Feedback Store Contract](Feedback-and-Tooltips.md#feedback-001--store-deduplication-and-delivery) supplies the completed deduplication/stack/action/focus rules; the browser and assistive-technology evidence limits remain explicit.

## Interaction acceptance

These source-derived checks are not a universal keyboard/native-conformance certificate.

| Test ID    | Preconditions / steps                                                                                | Expected current behavior                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| AC-INT-001 | Open a dropdown inside a modal, then Escape.                                                         | Close the menu while retaining the modal.                                                                              |
| AC-INT-002 | Add/remove eligible modal controls and traverse Tab/Shift+Tab; tear down with a disconnected opener. | Recompute eligible targets, contain traversal as implemented and do not restore focus to a detached opener.            |
| AC-INT-003 | Shift-arrow through an already selected row.                                                         | Move focus then set the landed row selected; extension does not toggle that row off.                                   |
| AC-INT-004 | Save tags with a pending operation, then rejected response.                                          | Pending dismissal is blocked; rejection leaves the draft available for correction/retry.                               |
| AC-INT-005 | Move focus from search into a retained/portaled search result.                                       | Its activation remains reachable under the documented blur/ownership rules.                                            |
| AC-INT-006 | Navigate palette results, then replace the query.                                                    | Reset active index for the new query; Enter targets its current result, with selection scroll handling as implemented. |
| AC-INT-007 | Speech constructor exists but permission is denied.                                                  | Report recognition failure; constructor presence alone is not successful speech input.                                 |
