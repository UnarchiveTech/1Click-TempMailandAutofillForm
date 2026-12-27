# Toast feedback, shared tooltips and keyboard dispatch

Status: IMPLEMENTED from active source; real assistive-technology announcements and visual placement are UNVERIFIED in this documentation run. Evidence: complete `Toast.svelte`, `ToastContainer.svelte`, `toastStore.ts`, `use-toast.ts`, `use-keyboard-tooltip.svelte.ts`, `escape-stack.ts`, and shell markup. See [Navigation](Navigation-and-Layout.md), [Accessibility](Accessibility-Specification.md), [Profiles/Activity/Clipboard](../01-product/Profiles-Activity-and-Clipboard.md) and [Notification Delivery](../03-architecture/Notification-Delivery.md). Browser notifications and toasts are distinct systems.

## FEEDBACK-001 — Store, deduplication and delivery

Toast record: random UUID, stable type, localized message, duration, optional action callback and label. Store is per JS context, observable by subscription. Disabled master switch ignores adds and clears visible cards. Disabling does not prevent work performed before store.add, such as showToast's activity-history write.

The normal `showToast` wrapper rejects blank/whitespace messages, accepts string or {message,type,icon}; object icon wins visual type, then object type, then supplied type. Unknown supplied types normalize success. Ordinary wrapper duration2500ms; action-bearing wrapper duration10000. Direct store.add defaults2500or8000with action. Toast component's initialization uses duration||3000, so a direct0duration renders with3000. Do not use one duration as a universal contract.

Store caps stack at3, evicting oldest nonfocused card. Current focus is protected while the card remains mounted. Repeated **actionless** normalized message inside1800msfinds latest exact-message card: if focused or action-bearing, retain it unchanged and refresh dedupe timestamp; otherwise replace with a fresh UUID/timer. If the matching toast was already dismissed, suppress new toast during dedupe window. Incoming action-bearing messages bypass dedupe. Dedupe compares latest normalized text for eligibility but stored-message exact text for lookup. A suppressed toast returns empty ID.

`showToast` logs generic activity before visual delivery except stable mail-related types envelope/inbox/mail, which mail pipeline records separately. Activity severity uses the supplied success/error/warning/info argument or info; object visual-type hints do not uniformly determine activity severity. Content is classified by stable types, not English-word matching. Direct toastStore helpers do not themselves invoke that wrapper's activity path.

## FEEDBACK-002 — Card, announcements, focus and action lifecycle

Container is fixed at logical end8px, z9000, max-width min(320px,100%−1rem), vertically stacked with6pxgap, bottom max(120px,safe-area-bottom+104px). It is **not** placed within sidebar or dynamically anchored to selection height. Pointer events pass through container and are enabled on cards. Only last3records render. Modal dialogs z10000paint above them.

Card: inverse surface, inverse text,40pxheight,12pxinline padding,8pxinternal gap,16pxradius, outline-variant10%border, elevation2. Visible message truncates to one line; full message is separately rendered in sr-only span, role alert for error, status otherwise, aria-atomic true. Visible text is aria-hidden to prevent duplicate announcement. Type selects icon/color; success/check, error/warning, warning/warning, expired/schedule, archived/archive, deleted/delete, copy/contentCopy, auto-renew/autoRenew and further stable icon categories; fallback info. Icon size14px.

Entry/exit uses y12/220msfly, disabled under reduced motion. Auto-timeout changes visible false then calls close300mslater. Focus entering the card pauses remaining timeout and marks store focus protection; moving focus outside resumes remaining duration. Pointer hover alone does not pause. Cleanup removes active timeout/fade timeout. Close and action both dismiss with a300msremoval delay. When focused control disappears, after tick choose first visible data-row-primary, inbox-search-input or footer-contextual-fab unless action deliberately focused elsewhere. No historical exact focused element is restored by this fallback.

Optional action (default localized Undo label) executes callback before dismissing. A returned native Promise rejection is logged, not automatically toasted by the Toast owner. Synchronous exception is not caught by this click handler, so automatic dismissal after that exception is not guaranteed. Callers own storage revision guards, operation-specific errors and confirmation behavior; mere presence of Undo does not prove safe snapshot restoration. [Gap ledger](../05-traceability/Documentation-Gaps.md) records the reviewed exceptions.

## TOOLTIP-001 — Global hover tooltip

Mouseover locates nearest title/data-tooltip ancestor. Same hovered element is ignored. Existing pending/visible tooltip is cleared; data-tooltip wins, otherwise title text is moved into data-tooltip and native title removed. Empty text does not show. After400ms, measure current target rect; single-line text anchors horizontal center, multiline text anchors logical start (left LTR/right RTL), y=bottom+6. Mouseout leaving target subtree clears timer and active tooltip.

Shared element is fixed at z100000, inverse surface/text, text-xs/medium, elevation2, pointer-events none, max-width min(360px,92vw), break-words/snug. Multiline uses start alignment/pre-line and5pxinline padding; ordinary uses center/normal whitespace and10pxinline padding. Body block padding6px. Positioner clamps horizontal edges8pxinside viewport and flips above target with6pxgap if bottom overflows. Centered uses translateX(−50%); multiline does not. It sets opacity1after measuring. There is no final top≥8clamp after above-target flip in the reviewed function.

This owner is hover based; it does not create focus-triggered tooltip or aria-describedby association. It stores the anchor at show time; no continuous scroll/resize tracking is implemented here. Do not generalize the separately anchored content-script/flyout behavior to this global tooltip. Keyboard users rely on controls' accessible names, not this hover label.

## KEYBOARDUI-001 — Outer dispatcher and Escape ownership

Outer shell controller derives typing from event target INPUT/TEXTAREA/SELECT/contentEditable and modal state from known shell flags **plus rendered aria-modal=true roots not hidden**. That extra query covers view-owned/vault dialogs. It handles these before delegating configurable shortcuts:

| Chord            | Preconditions                                                                           | Result                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| ?                | Not typing/modal/composing; no Ctrl/Meta/Alt                                            | Prevent default; start hold/release discovery controller                                                                                  |
| /                | Not typing/modal; no Ctrl/Meta/Alt                                                      | Prevent default; focus/select first visible enabled search; otherwise navigate Mailbox when not mailbox/mailView, microtask then50msretry |
| Ctrl/Cmd+K       | Not typing/modal; no Alt                                                                | Toggle palette; consumes event; this branch does not reject Shift/composing explicitly                                                    |
| Ctrl/Cmd+Shift+P | Not typing/modal/composing; no Alt                                                      | Alternate palette                                                                                                                         |
| Ctrl/Cmd+Shift+S | Same and toggle callback present                                                        | Toggle split preference; does not itself require current split-capable width                                                              |
| Ctrl/Cmd+A       | Not typing/modal/composing; no Shift/Alt                                                | Select all in chosen published list if one exists; otherwise browser selection falls through                                              |
| Delete/Backspace | Not typing/modal/composing; no Ctrl/Meta/Alt; chosen selection active and offers delete | Execute same published delete action as strip                                                                                             |

Search preference order: `[data-mailbox-search] input`, `[data-app-search]`, `#mailbox-search`, `input[type=search]`; require enabled and offsetParent nonnull; focus/select. No English placeholder matching. Message-list next/previous uses current filtered/grouped navigation list, emits localized boundary/empty toasts, and opens detail; it can switch to Mailbox first. These controls are app-document shortcuts, separate from manifest commands operating on host pages.

Escape stack is ordered module state, no rendered reactive store. Active surface registers {id,cancel}; teardown removes exact registration. Cancel invokes newest callback and returns true; entry remains until owner teardown, permitting a declined-close surface to stay armed. Registering same ID does not deduplicate. Account selector, Settings subpage, provider split and More register while active; list/editor registrations live with their owners. Element-level consumed Escape must not be reinterpreted as another global dismissal. Full shortcut/Escape contract and selection registry are in [Accessibility](Accessibility-Specification.md).

## FB-005 — Shortcut discovery presentation

Complete `src/ui/blocks/overlays/ShortcutDiscovery.svelte` corroborated. This is a display-only hint, controlled by the450ms hold/release owner described in [Keyboard and Selection Assertions](../04-engineering/Keyboard-and-Selection-Assertions.md#keyassert-004--escape-registry-and-taphold-lifecycle). It is body-portaled using flyout/menu layer, fixed12px inline insets/bottom80px, centered/max-width-sm, max-height75vh with vertical overflow, surface-container-high, outline-variant border, rounded-2xl and16px inner padding. Pointer-events:none; it installs no focus trap, own Escape/key listener or clickable row. Heading14px medium, hint12px with4px top gap; definition list12px top gap,8px row gaps; each label/key pair has12px gap and key column does not shrink,12px mono. Tokens/locale scaling remain authoritative; this is not another keyboard shortcut editor.

Props have no local defaults: currentView/keybindings plus hasMessages/hasEmail/hasOtp/hasSelectableRows. Always list Search(`/`), command palette(Ctrl/Cmd+K), Create address(custom binding). Add Copy email and Copy OTP only for matching flags. Add Refresh only for mailbox/mailView/addresses/addressView. Add J/K next/previous only for mailbox/mailView with messages. Add X and up/down only when selectable rows exist. Order is this exact construction order; no navigation-destination rows are added merely because global shortcuts support them.

Platform label computed once from navigator.platform matching Mac/iPhone/iPad. Binding text combines Ctrl OR Meta into one platform-specific Cmd/Ctrl label, then Alt, Shift and uppercase key separated by `+`; it does not distinguish simultaneously held Ctrl+Meta as two modifiers or localize technical keycap strings. Feature booleans describe available context; listing an action does not dispatch it. The label keys translate through Svelte i18n; accessible section name is shortcutDiscovery.title. No source-review claim establishes assistive announcement or every narrow/long-key layout without rendering.

## Acceptance scenarios

| Test ID   | Preconditions and steps                                                       | Expected result                                                                                        |
| --------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| AC-FB-001 | Add four ordinary toasts while one existing card focused                      | Keep focused card; evict oldest other card; at most 3 render                                           |
| AC-FB-002 | Repeat same actionless message within 1800ms before/after dismiss             | Refresh via replacement when ordinary; preserve focused/action card; suppress if already removed       |
| AC-FB-003 | Focus Undo until original duration elapses, then blur                         | Card remains during focus and resumes remaining timeout on blur; hover alone does not pause            |
| AC-FB-004 | Render error versus success and inspect accessibility tree                    | Full message appears once in atomic alert versus status; truncated visible copy aria-hidden            |
| AC-FB-005 | Disable visual toasts, call showToast with nonmail type                       | No visible card; wrapper's separate activity logging remains possible                                  |
| AC-FB-006 | Action callback returns rejected Promise                                      | Rejection logged; card dismissed; Toast owner does not synthesize operation-specific error             |
| AC-FB-007 | Hover title-bearing control 400ms near lower edge, then leave                 | Native title transferred; tooltip clamps X/flips above; leaving clears it                              |
| AC-FB-008 | Open newest registered transient over older selection; Escape                 | Newest callback invoked; older surface remains until later dismissal                                   |
| AC-FB-009 | Focus input or open view-owned aria-modal dialog, issue palette/delete chords | Global actions suppressed by outer modal/typing guards                                                 |
| AC-FB-010 | Hold discovery in mailbox with mail/email/OTP/rows, then remove those flags   | Exact optional rows appear/disappear in construction order; unconditional Search/palette/create remain |
| AC-FB-011 | Inspect discovery under Mac versus other platform with Ctrl/Meta/Alt/Shift    | Platform-derived combined modifier label and uppercase technical keycaps; no action dispatch from hint |
| AC-FB-012 | Pointer/key focus while hint visible                                          | Pointer-inert flyout at menu layer, no own focus trap/click/Escape; hold controller owns reveal/hide   |

No fresh timing, accessibility-tree or browser screenshot execution is claimed by these scenarios.
