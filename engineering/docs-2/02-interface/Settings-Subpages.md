# Specialized settings surfaces

2026-10-24 update: Storage & Performance now includes custom retention days, old-mail action and independent Bin retention. See [Mailbox cleanup](../03-architecture/Mailbox-Labels-Scrolling-and-Cleanup.md) and its exact locale overlay for the current controls and defaults.

Status: **IMPLEMENTED source behavior**, with partial wiring explicitly identified. The main owner's defaults/save/search rules are in [Settings and Diagnostics](../01-product/Settings-Diagnostics-and-Demo.md); exact visuals in [Design Tokens](Design-Tokens.json), all prop/control declarations in the [component](../05-traceability/Component-Inventory.md) and [control](../05-traceability/UI-Control-Catalog.md) inventories. No fresh execution is claimed.

## SETTINGS-PAGE-001 — Storage/performance (SCR-019)

Header Back/title/subtitle, scrolling sections: favicon mode and usage/cache controls; mail retention; archived-address cap and recoverable overflow; storage breakdown/per-address counts and cleanup. Favicon mode direct/local calls parent setter then parent Save. This view's standalone prop default is direct, whereas main settings factory default is local; supplied parent state controls normal use. Retention options0/7/14/30/60/90/180/365days,0meaning never. Selection calls parent setter/Save, not immediate cleanup. Clear old mail appears only for positive retention and calls parent confirmation/cleanup action.

Initialization sequentially loads usage bytes, unlimited permission, Firefox flag, favicon stats, estimated breakdown and archive settings. Any local-storage event schedules a250ms debounced usage/favicon/breakdown refresh; it does not reload overflow/archive cap in that listener. Teardown clears timer/listener, but there is no generation guard around already-running reads. Display quota percent rounds browser-reported bytes/5MiB and caps100; warning4.5MiB, critical4.8MiB. Unlimited flag does not suppress every visual threshold. Request permission is offered only non-Firefox/not-granted/at least warning. Clear favicon button disables while clearing or count0; success refreshes stats and toasts. These operations use finally for busy reset; not every rejected helper is caught/toasted by this view.

Archive cap field HTML bounds0–1000step1; handler floors finite values and clamps lower0, but does not itself apply upper1000. It assigns local value before awaiting write, then toasts. Recoverable overflow loads on mount; Restore sends restoreArchivedOverflowAddress, removes successful record from displayed list and toasts, otherwise reports error. restoringId disables the current row, not every other row.

Breakdown is an estimate: UTF-8 JSON of all local records for total; logical active/archive mail plus legacy emails for mail category; five selected settings for settings; success favicon cache for cached; residual clamped≥0for other. It is different from background getStorageUsage categorization and browser getBytesInUse. Breakdown bar uses10MiB scale, while upper quota bar uses5MiB constant. Per-address counts join active/archive keys, malformed lists count0, descending combined total. Preserve this difference rather than claiming two identically measured storage bars.

Evidence: `src/ui/views/settings/StoragePerformanceView.svelte`; [storage maintenance contract](../03-architecture/State-Management.md#state-008--storage-growth-and-quota-checks).

## SETTINGS-PAGE-002 — HTML rendering (SCR-025)

Nine toggle cards: img, style, table, svg, audio, video, iframe, object, form. Defaults respectively false,true,true,true,false,false,false,false,false. These are requested rendering categories; hard sanitizer restrictions still apply and a toggle does not permit arbitrary unsafe markup. Reader can override image allowance through its separate showImages/per-message policy.

Load normalized settings on mount; loading always clears. Dynamic skeleton count=ceil(available height/76px), at least1. Toggle optimistically flips one field then saves entire object; failure restores previous reference/logs/toasts; success Saved. Reset optimistically assigns all defaults, same rollback/result feedback, no extra confirmation. There is no local save-busy guard serializing multiple rapid toggles. Shared sanitizer module follows storage changes, but this view does not register its own ongoing settings subscription.

Evidence: `src/ui/views/settings/HtmlRenderingSettingsView.svelte`; `src/utils/email/sanitize-html.ts`: defaults/load/save. Security restrictions in [Security](../03-architecture/Security-Specification.md).

## SETTINGS-PAGE-003 — Toolbar buttons (SCR-026)

**IMPLEMENTED:** Toolbar settings renders star/archive/delete/download/forward/markUnread/print, all true by default. Both editor and reader use shared parseToolbarButtonVisibility: only known Boolean fields override defaults. Toggle writes a detached snapshot, then Saved; Reset writes all true. Existing editor save rollback/catch limits remain; see the separate control contract.

MailView reads toolbarButtonVisibility at mount and listens to local storage changes. Each preference controls its matching header-star or reader-toolbar action. Partial values retain defaults; removing the preference restores all seven. A revision guard prevents a slow initial read from overwriting a newer storage event, and teardown invalidates the read/removes the listener. These flags hide toolbar controls, not the underlying command capabilities or unrelated menus.

Evidence: `src/ui/views/settings/ToolbarSettingsView.svelte`; `src/ui/views/SettingsView.svelte` subpage routing; `src/ui/views/mailbox/MailView.svelte` unconditional detail toolbar; storage-keys vocabulary. See GAP-026.

## SETTINGS-PAGE-004 — Navigation ordering (SCR-027)

Use canonical nav registry order/labels/icons. Read and subscribe to customNavOrder, minPrimaryItems, autoArrangeMore, navIndicatorModes. Normalize malformed/obsolete/duplicate ordering and append missing registry members. Rows show ordinal/icon/name, dot/count indicator choice and Up/Down with disabled boundaries. Primary count choices auto/1/2/3; auto fits available width. More-menu autoarrange toggles independently of pill ordering. Controls optimistically assign then await write and toast, without local rollback/catch. Reset resets order **and indicator modes only**, leaving primary count and autoarrange unchanged. No broad reset of all navbar preferences is implied by its button.

Evidence: `src/ui/views/settings/NavbarOrderSettingsView.svelte`; `src/utils/ui/nav-layout.ts`, `more-menu-layout.ts`.

## SETTINGS-PAGE-005 — Per-address accents (SCR-020)

Header optional Back/title/body; enable card; one address/color row per supplied record. Sanitize stored map to string values matching six-digit #hex. Row lookup prefers stable ID, legacy email second, default #4c662b. Toggle saves addressColorThemeEnabled before publishing local state; pending disables. Color input validates #hex, marks that row pending, serialized map update writes ID/email key and removes legacy email key when ID exists. Failure logs/toasts; finally clears row pending. No deletion of unrelated address colors. Follow storage changes and ignore initial read after disposal; initial read is not revision-guarded against an earlier storage event.

Accent assignment helper outside this picker prefers ID then migrates legacy email once, otherwise generates hue0–359, retrying at most100times to achieve≥30°circular separation from existing hues, then HSL60%saturation/45%lightness. This uses Math.random because accent color is not secret material. Async persistence callback may lag returned color; do not infer synchronously committed map. Picker enable preference and choosing a color are separate.

Evidence: `src/ui/views/settings/AddressAccentColorsView.svelte`; `src/features/settings/address-color.ts`.

## SETTINGS-PAGE-006 — Developer constants (SCR-021)

Enumerate all DEFAULT_CONSTANTS keys; search is case-insensitive key substring. Each card shows name/default/modified badge, boolean toggle or number/text field, individual Reset disabled without override. Reset all asks destructive ConfirmDialog. Numeric UI validation requires finite, nonnegative; names ending _MS≥50; containing LIMIT/MAX/ATTEMPTS/ITERATIONS≥1. These are name-based validation rules, not per-constant semantic schemas. Boolean uses Boolean(raw), string String(raw). Save merges overrides, updates live constants of matching primitive type, then toasts. Individual/all reset updates storage/live state and displayed values. Handlers generally propagate write rejection rather than local rollback.

NEAR_EXPIRY_BADGE_WINDOW_MS and NEAR_EXPIRY_BADGE_COLOR are fixed in the runtime apply helper, even though this page enumerates them. Their saved override can display modified without changing the live value; capture that distinction. Override store is developer_constant_overrides. Initial module load applies valid primitive-type values except fixed keys. Unknown keys fail the type comparison; no automatic observer is declared in that owner to propagate later writes into every context. Exact defaults are in [Constant Catalog](../03-architecture/Constant-Catalog.json).

Evidence: `src/ui/views/settings/ConstantsSettingsView.svelte`; `src/utils/constants.ts`.

## Acceptance

| ID             | Scenario / expected                           |
| -------------- | --------------------------------------------- |
| AC-SUBPAGE-001 | Storage5MiB quota bar vs10MiB breakdown scale | Reproduce distinct scales/measurement definitions                              |
| AC-SUBPAGE-002 | Change retention0→30                          | Save preference; cleanup requires separate action                              |
| AC-SUBPAGE-003 | HTML toggle save rejects                      | Prior local settings restored and keyed failure shown                          |
| AC-SUBPAGE-004 | Toolbar archive=false                         | Value persists; observed reader remains unconditional, recorded partial wiring |
| AC-SUBPAGE-005 | Reset nav after primary-count/arrange edits   | Reset order/indicators only                                                    |
| AC-SUBPAGE-006 | ID-based color save with legacy email entry   | Replace legacy key, preserve all unrelated colors                              |
| AC-SUBPAGE-007 | Edit fixed near-expiry constant               | Stored override may show; runtime apply retains fixed default                  |

Cases are reconstruction acceptance definitions, not fresh passing tests.

## PREF-UI-001 — Per-page zoom editor

SCR-028 is an internal settings subpage, not an additional View token. CMP-935E39E7 PageZoomSettingsView receives globalZoomEnabled (default false), legacy global scale (default 1), page map (default empty), back/toggle/change callbacks. It has a 12 px block-padded header with Back, 14 px semibold title, 12 px description; scroll body has 12 px vertical padding and 12 px section gaps. A master-required note appears while global zoom is off, but does not disable the individual page toggles/scale buttons.

Enumerate ACTIVITY_PAGE_KEYS in registry order: mailbox, addresses, settings, analytics, loginInfo, addressView, mailView, about, identities, autofill, keybindings, tagManagement, filtersManagement, mailProvider, storagePerformance, addressAccentColors, labelManagement, constantsSettings, diagnostics, organize, automation, playground. Internal settings subpages are not additional rows. Label detail pages through special address/message-detail keys, remaining pages through shared display-key resolver.

Each row SettingCard contains title/description and action group: 32 px minus, minimum 48 px percentage output, 32 px plus, shared Toggle, with 6 px gaps. Disable scale controls only when that page is disabled or at its .75/1.5 bound. Page toggles remain available independently of the global master. Output rounds scale×100 and has localized page-specific accessible name. No slider, row reset button or separate Save is rendered.

Normalize page maps by rejecting nonobjects/arrays, unknown View IDs and nonobject settings. Missing/nonboolean enabled defaults true; scale accepts finite number, otherwise fallback, clamps .75–1.5 and rounds to hundredths. Missing page inherits normalized global scale with enabled true. Increment .1; direction 0 resets to 1 while retaining enabled. Preserve unrelated page entries.

AppLayout immediately assigns map, launches retrying storage write without awaiting/catching here, then applies CSS zoom to layoutRootEl only when global master and active page flag are enabled and scale differs from 1. Otherwise remove CSS zoom. Root scaling affects its chrome and content together; it is not browser tabs.setZoom. Storage changes update map/global scale; initial storage read uses normalization. No local generation arbitration or rollback/user-facing error is supplied in persistPageZoomSettings.

Capture Ctrl/Meta + plus/equal/NumpadAdd, minus/underscore/NumpadSubtract, zero/Numpad0 and prevent browser default. Ctrl+wheel also prevents default (Meta-only wheel does not match this handler). If global master is on, change active page only when enabled, then return; a disabled page does not fall through to email-body scaling. If master off, find the outermost .email-body in composedPath and apply body-only zoom; other UI stays unchanged. Browser viewport zoom remains prevented for recognized gestures even if neither zoom path applies.

Email body range is .5–3, step .1, hundredth rounding. Persist emailBodyZoom best-effort; cache its default once per context, with no cross-window preference listener in that helper. data-zoom-scale protects manually zoomed hosts from default reapplication. On new host, await one-time load, skip disconnected/already-marked hosts, and apply non-1 default. The early defaultLoaded flag does not deduplicate through a shared pending Promise, so overlapping cold callers need not all wait for the same storage completion. Body helper does not promise fresh defaults after an initial failed read.

Evidence: complete PageZoomSettingsView, features/settings/page-zoom.ts, utils/email/email-body-zoom.ts; AppLayout apply/persist/gesture handlers and restore listener. page-zoom.test.ts was read fully: six pure tests cover inheritance, normalization, bounds, isolated patching and reset; they do not execute root/body browser gestures.

## PREF-UI-002 — Shortcut editor and recording

CMP-D9A97D28 KeyboardShortcutsView has title/subtitle and optional red Reset all. Its 23 editable commands use a dynamic card grid in one scroll body, followed by browser-command controls and standard navigation help. SettingCard rows show label, description, optional Custom badge, binding and Edit/Reset. Primary text is 14px, support 12px. Recording mounts and explicitly focuses a capture button, retaining Cancel and localized conflict/error feedback. [Current command defaults and complete behavior](Sidebar-Settings-Tabs-and-Editable-Shortcuts.md#req-nav26-003--configurable-commands-and-editor) supersede the original ten-command layout.

Default actions/bindings: Refresh Ctrl/Cmd+R, Create Ctrl/Cmd+N, Copy email Ctrl/Cmd+C, Copy OTP Ctrl/Cmd+O, Close Escape, Open Addresses Shift+Alt+A, Identities Shift+Alt+I, Saved logins Shift+Alt+L, Account selector Shift+Alt+M, Search Shift+Alt+F. Stored Ctrl/Meta flags are both true on default primary bindings, while effective dispatch/conflict equivalence uses their OR. Structural default detection compares flags separately, so a dispatch-equivalent single primary flag can still be marked Custom.

Recorder transition: start → editing action/recording true with cleared preview/error/conflict. Escape consumes/prevents and cancels; Tab cancels without consuming so focus moves; blur cancels. Modifier-only presses update preview and continue. Bare printable keys are allowed for alternate search, message navigation, help and focused-row ticking only. Other bare characters show modifierRequired. Reserved primary-without-Alt combinations are rejected unless already declared as an application default. Shift alone does not exempt a reserved key.

Conflict checks lowercase key + effective primary OR + exact Shift/Alt against all other live bindings. Duplicate retains recording/conflict and changes no binding. Successful capture clones current map, replaces one action, calls onSetKeybindings then onSaveSettings synchronously and cancels state. Neither callback has an awaited persistence result or local failure rollback in recorder. Unmodified nonprintable keys other than the special Escape/Tab cancellation paths can be saved; shifted printable keys count as modified.

Reset one verifies its default will not collide; if so show conflict on that action without recording, otherwise assign default and invoke save. Reset all invokes defaults without a duplicate issue; view requires a destructive ConfirmDialog before calling it and shows action only if customized. Recorder resetAll clears error/conflict but does not itself cancel an already active recording. A missing public onSetKeybindings callback becomes a no-op wrapper in this view; visible controls do not guarantee durable writes in such a caller.

The reference section retains standard positional navigation, Escape fallback and pointer gestures; configurable commands are editable cards rather than fixed help rows. Browser commands are enumerated separately and editable in-page only when commands.update exists. The editor's onBack/onNavigateTo props remain unused by its markup; shell navigation/tab close supplies back. Browser-managed commands remain distinct from in-app bindings.

Evidence: complete KeyboardShortcutsView and keybinding-recorder.svelte.ts; utils/types defaults. keybinding-recorder.test.ts was read in full and tests pure validity/reservation/format/equality/count helpers, not the rune recorder's mounted focus/save state machine.

## PREF-UI-003 — Verification-age settings control

CMP-ACA27AB0 VerificationSettings is one SettingCard with persistent Time limit title/hint and numeric Minutes InputField, min 1/max 1440/step 1. Commit on blur; Enter blurs. Invalid native validity or nonfinite value restores current stored-preference number, without invoking save. Disable field while saving; there is no additional Save button or grouping toggle in this component.

useVerificationPreferences starts maxAgeMinutes 30/grouping address. Listen for local verificationPreferences changes; increment revision and normalize incoming state. Cold read applies only if no newer event and still mounted. Read failure logs and calls localized operationFailed callback. Save ignores overlap, serializes latest-object patch through updateStoredObject, normalizes and assigns only on success; failure logs/reports without optimistic value assignment; finally clear saving. Remove storage listener on teardown. In-flight save completion itself is not disposal-guarded.

Normalize finite age by rounding/clamping 1–1440; otherwise 30. Only website selects that grouping; otherwise address. Verification deadline is min(receipt + configured maximum, positive finite detected expiry); normalize seconds/milliseconds through shared helper. Missing/nonfinite/nonpositive receipt or receipt more than two minutes in future returns 0. This is a cap, so detected one-hour validity cannot resurrect a code after the default 30-minute window. Grouping controls belong to the verification panel, not this settings card.

Evidence: complete VerificationSettings/use-verification-preferences and utils/otp/verification-policy.ts. The verification-policy test file was read fully; it also tests item grouping/supersession fixtures, which are specified in the verification-panel contract. No tests were run in this documentation task.

Controller precision: [VERHELP-006](../03-architecture/Verification-Records-and-Preferences.md#verhelp-006--preference-controller-and-save-acknowledgement) separates initial-read revision checks from save-result assignment, per-instance busy from storage serialization, and handled failure/no-op from an explicit successful receipt. The time limit does not revoke a remote verification or disable manual retrieval of expired history.

| ID          | Preconditions and actions                                                                              | Expected current behavior                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| AC-PREF-001 | Open page zoom with global master off and edit a page.                                                 | Master-required note; page controls remain editable; root zoom still absent until master enabled.                                    |
| AC-PREF-002 | Import unknown pages, malformed settings and extreme scales; reset one.                                | Reject unknown IDs; normalize enabled/default/inheritance; .75–1.5; reset scale only for chosen page.                                |
| AC-PREF-003 | Gesture over email body with master off, then master on/page disabled.                                 | Body-only .5–3 first; second prevents browser zoom but does not apply body/page zoom.                                                |
| AC-PREF-004 | Reject page-map persistence after button step; reopen body with stale context default.                 | Local page change has no owner rollback; body cached default follows its one-time load lifetime, not an invented live sync.          |
| AC-PREF-005 | Edit shortcut then press modifiers, bare g, duplicate chord, reserved Ctrl+Shift+N.                    | Preview only; modifier error; retained conflict; reserved cancels silently without save. Capture requires focused recorder button.   |
| AC-PREF-006 | Compare Ctrl-only dispatch-equivalent binding with dual Ctrl+Meta default; reset one into a collision. | It can be marked Custom; reset refuses duplicate and displays existing action.                                                       |
| AC-PREF-007 | Reset all while customized; cancel then confirm.                                                       | Confirmation required; cancel unchanged; confirm replaces defaults through callbacks, with no inferred durable-write guarantee.      |
| AC-PREF-008 | Edit verification minutes invalid/valid; race initial read with storage event.                         | Invalid restores previous; valid blur serializes save; newer event wins cold hydration; failure reports without false local success. |
| AC-PREF-009 | Receipt noon, detected one-hour expiry, default limit; newer short-lived code expires.                 | Receipt cap remains 12:30; older code does not become current after newer lane expires, per verification item policy.                |
