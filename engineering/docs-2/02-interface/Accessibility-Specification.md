# Accessibility specification

Status: **IMPLEMENTED source contracts**, with **UNVERIFIED** end-to-end assistive-technology and full keyboard conformance. This is not a WCAG certification. Evidence: ModalDialog, BottomSheet, Dropdown, Tabs, Checkbox, Toast, SearchBar, CommandPalette, TagDialog; `utils/ui/{focusTrap,dialog-lifecycle,selection-keyboard,selection-row-cursor,keyboard-reorder}.ts`; `features/keyboard-shortcuts/{shortcuts,escape-stack,shortcut-discovery}.ts`; styles/tokens and indexed markup controls.

## A11Y-001 — Names and semantics

User-visible and screen-reader copy comes from eight supplied dictionaries. Icon-only controls need the caller's localized ariaLabel/title; decorative icons/ticks/counts cannot become duplicate names. Shared Checkbox keeps a native checkbox covering its hit area, so Space/label activation changes once and onchange can reject by restoring native checked value. Selected glyph is18pxsquare radius2; hit target32(sm),40(md),48(touch); forced-colors uses Canvas/CanvasText/GrayText. This does not prove every compact target is48px.

Tabs use role tablist/tab, aria-selected, linked IDs, roving tabindex and direction-aware arrows/Home/End. Dropdown uses combobox/listbox/options, aria-expanded/active-descendant and selected/disabled states. Dialogs declare role dialog/aria-modal with names; headings/descriptions are linked when supplied. Scrims are aria-hidden/pointer-only; there must remain a named reachable close or Escape path. Source-specific shells may vary, as exposed by the control catalog.

## A11Y-002 — Focus and keyboard

Focus trap queries enabled buttons/links/native inputs/selects/textareas/eligible tabindex, excludes disabled/inert/negative-tabindex and geometry/style-hidden items, rereads at each Tab. Inside shadow roots use that root's activeElement, not only document.activeElement. From a nonfocusable initial container, Tab enters first (Shift+Tab last). Capture opener; delayed initial focus cancels on teardown; restore only connected opener. Do not assume focus-trap itself makes the rest of document inert: review the specific shell's ownership.

Shared lifecycle captures document.activeElement and inline body overflow per instance; this is not a global nested-dialog scroll-lock counter. Injected host feedback has a different accessibility boundary: conflict/microstatus use role=status, while the timed tooltip has no role/aria-describedby association. [Host DOM Support](../03-architecture/Host-DOM-and-OTP-Support.md#hostdom-007--three-separate-temporary-feedback-styles) separates these surfaces from the extension app's accessible toast container. No universal announcement guarantee follows from the shared app primitive.

Modal Escape respects nested menu consumption. Global navigation/copy actions suppress in editable controls and blocking modals. An ordered Escape registry gives the newest selection/drawer/editor first cancellation before parent navigation. Selection Escape prevents the browser action popup from closing. Keyboard row movement, selection extension, actions and Alt+Shift reorder are in INT-004. Resize separators support direction-aware arrows10px,Shift50,Home/End. Hover-only split-collapse control becomes visible on focus-visible. Contextual shortcut hold does not steal focus.

Post-browser repair: SearchBar bridges forward Tab from the input into visible body-portaled history, reverse Tab from its first action to the input, and forward Tab from its last action back to ordinary page order. Blur does not dismiss history while a history control owns focus. See [SEARCH-UI-002 / AC-SEARCH-008](Search-Controls.md) and the separately recorded [browser validation](../05-traceability/Browser-E2E-Validation.md).

## A11Y-003 — Feedback

Each Toast contains sr-only message with role alert for errors, status otherwise, aria-atomic true. Visible copy alone is not relied on for announcement. Focus pauses timeout and protects undo/close interaction; removal attempts to restore a reachable row/search/FAB. Error fields and QR generation failure expose localized error/alert. Loading and long operations use busy/inert where implemented. Counter0is meaningful and is not automatically hidden in tab/visit records. Announcements do not include raw secrets merely to prove a copy occurred.

## A11Y-004 — Visual adaptation

Source declares reduced-motion handling in shared transitions, responsive tokens, dark/standard/medium/high contrast palettes, locale font scale and RTL logical insets. These declarations do not guarantee every custom animation or local control is covered. Shared row/control ink and fill have source regression tests for all palettes; screenshot/pixel claims from historical docs are not fresh results in this task. Avatar initials use the shared Unicode-aware helper; complex grapheme clustering should be tested separately rather than inferred from code-point handling. Mail HTML colors sanitize/neutralize in dark mode but untrusted mail still needs visual contrast examination.

## Acceptance matrix

| ID          | Scenario                                                      | Expected                                                                         |
| ----------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| AC-A11Y-001 | Open and Tab through modal; add/remove conditional field      | Focus stays on live eligible controls; Cancel/close reachable                    |
| AC-A11Y-002 | Open dropdown inside modal, arrows/Home/End/select/Escape/Tab | Correct enabled option, scrolling and one-level dismissal                        |
| AC-A11Y-003 | Screen reader receives error/success toast                    | Alert/status announces full localized message once; no secret payload            |
| AC-A11Y-004 | Keyboard-only select/reorder/resize flows                     | Same business operations as pointer, no lost focus on unrelated async completion |
| AC-A11Y-005 | RTL locale and reduced-motion OS preference                   | Logical navigation direction and no unnecessary entry movement                   |
| AC-A11Y-006 | Forced-colors checkbox; disabled/selected states              | State remains discernible through native semantics and system colors             |
| AC-A11Y-007 | 360pxpopup, zoomed text and long translations                 | No inaccessible clipped action; applicable scroll region reachable               |

Run these against popup, sidepanel and full app separately with native browser contexts and a real screen reader. Existing static/component tests cannot certify browser popup Escape behavior, speech permission, OS notifications or assistive-technology announcement timing. See [Testing Specification](../04-engineering/Testing-Specification.md).

[Keyboard Browser Journey Assertions](../04-engineering/Keyboard-Browser-Journey-Assertions.md) now maps the complete existing22-scenario experiment, including traversal helpers, focus containment, selection, history, timed Undo, reorders and orientation-specific resizing. It is a source review of actual assertions, not fresh execution or universal keyboard conformance. Its three-shell activation loop uses360px even for app; remaining ordinary cases default to app unless explicitly resized.
