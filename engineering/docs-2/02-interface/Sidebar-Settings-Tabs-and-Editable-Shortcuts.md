# Sidebar, settings tabs and editable shortcuts

Status: IMPLEMENTED in active source. Supersedes earlier descriptions of a right-default sidebar, sender subtitle rows, settings children replacing their parent tab, and fixed application command shortcuts. Rendered verification is reported separately below.

## REQ-NAV26-001 — Sidebar and list presentation

Missing/invalid `sidebarPosition` resolves to `left`; explicitly saved `left`/`right` is preserved. Physical-side RTL placement, collapsed rails and the outside address picker remain supported. Sidebar child metadata carries an optional catalog-typed icon. Live Tabs publication supplies its existing icon alongside label, subtitle, badge and callback. Fallback Autofill children use person/lock/globe; Organize uses tag/label/filter; automation uses mail/globe. Folder, label and address-status fallbacks have corresponding icons. Icons precede child labels, counts remain trailing, support text stays below. Rail mode omits submenus.

Both ordinary and grouped mailbox rows now place sender/brand and timestamp on the first row, with the original subject below and no generated bracket prefix. Existing avatars, sender tooltip/context actions, previews, badges and timestamps remain; the star occupies only the lower content region. Message-reader sender information remains. See [current row contract](Mailbox-Rows-Sidebar-and-Search-States.md).

Floating navbar: only the active destination expands its icon lane, with its indicator on that icon. Inactive destinations retain label-only presentation and place their indicator in the label's upper trailing corner. The label and measured fitter reserve half the current icon size, replacing the old extra icon-plus-gap reserve. Count/dot sizing and capability preferences remain shared. Inactive More follows this rule; More menu and sidebar items keep their always-visible icon anchors.

Evidence: `storage-keys.ts` default/normalizer; `SidebarNav.svelte` NestedItem/nestedFor; `tabs-sidebar-store.ts`; both `MailboxView.svelte` templates; `Footer.svelte` fit/markup/CSS; `NavIconIndicator.svelte` anchor prop.

## REQ-NAV26-002 — Separate Settings child tabs

Split-capable app/sidepanel layouts open settings children in the existing reading-pane tab strip alongside messages, Settings, About and Activity. The parent remains a separate mounted instance; opening an existing child selects it without duplication. A missing Settings parent is inserted first.

| Tab identity              | Existing content              |
| ------------------------- | ----------------------------- |
| `mailProvider`            | Provider management           |
| `keybindings`             | Keyboard shortcut editor      |
| `constantsSettings`       | Developer constants           |
| `diagnostics`             | Diagnostics                   |
| `storagePerformance`      | Storage and performance       |
| `addressAccentColors`     | Per-address accents           |
| `settings:toolbarButtons` | Toolbar settings              |
| `settings:htmlRendering`  | Email HTML rendering settings |
| `settings:navbarOrder`    | Custom navigation bar         |
| `settings:pageZoom`       | Page zoom settings            |

Keys are `view:<identity>`. Prefixed identities are workspace identities, not global View IDs. `utilityRoute` maps them to Settings for page-level chrome/tracking; `settingsPageFor` supplies the selected inline content. Each retained instance receives its own page independently of whichever utility is currently active. Parent search and drafts remain mounted during tab switches. Closing an active child returns to Settings, recreating that parent tab if previously closed. Closing an inactive child leaves selection unchanged. Root Settings/About/Activity retain neighbor selection on close. Tabs remain session-only, and drafts are not promised across leaving/recreating the mailbox workspace.

An Expand action in a utility tab opens its destination as the main page rather than immediately routing it back into the split pane. While a utility page is displayed in a mailbox tab, the sidebar highlights the mailbox and hides its contextual action; a destination in the sidebar's bottom group also does not expose a sidebar action when active. The last three destinations in the user's navigation order form that group, so reordering changes its membership. The default order places Activity, Settings and About there.

Activity retains its semantic page heading in every layout. When the narrow app header already displays the Activity title, the page's duplicate visible title is visually hidden; its subtitle and actions remain visible. The in-pane and wide versions retain the visible page heading.

Narrow layouts keep ordinary subpage navigation/Back. Crossing to narrow transfers the active child's route and inline page; expand-to-app also preserves the inline page. Inline Mail settings controls and section anchors remain in the Settings hub rather than becoming new global pages.

Evidence: `workspace-tabs.ts`; AppLayout open/select/close and layout/handoff effects; AppShell settingsDetail/routeContent/utilityContent; both layout Settings wrappers and settings-view-props; SettingsView openSettingsSubpage.

## REQ-NAV26-003 — Configurable commands and editor

The editor has 23 commands in `repeat(auto-fit, minmax(min(100%, 18rem), 1fr))` columns with 12px gaps. SettingCard command rows, browser commands and standard navigation help share one scroll body. Labels use 14px, support text 12px. Edit focuses the capture button after render; Reset-all retains its confirmation. The recorder invokes existing persistence callbacks without awaiting or locally rolling back a failed save.

| Action                             | Default                     |
| ---------------------------------- | --------------------------- |
| Refresh/Create/Copy email/Copy OTP | Primary+R / N / C / O       |
| Close/cancel                       | Escape                      |
| Addresses/Identities/Saved logins  | Alt+Shift+A / I / L         |
| Address selector/Search            | Alt+Shift+M / F             |
| Alternate search                   | `/`                         |
| Palette/alternate palette          | Primary+K / Primary+Shift+P |
| Select all matching                | Primary+A                   |
| Toggle split                       | Primary+Shift+S             |
| Delete/alternate delete            | Delete / Backspace          |
| Next/previous message              | J / K                       |
| Shortcut sheet/hold discovery      | `?`                         |
| Tick focused row                   | X                           |
| Reorder up/down                    | Alt+Shift+Up / Down         |

Primary means Ctrl or Meta. Bare printable bindings are allowed only for alternate search, message navigation, help and focused-row ticking. Other actions require a modifier or nonprintable key; modifier-only presses never save. Recording and normalization share effective-chord collision semantics. Question mark is a logical character whose production may require Shift on only some layouts. Legacy maps gain missing defaults; conflicting/malformed entries receive unused safe bindings. Fallback repair never assigns a bare printable key to a clipboard action. Duplicate capture stays in recording with visible feedback. Reserved browser chords are rejected except chords already declared as application defaults; browser/OS interception can still win.

The shortcut sheet lays its rows into as many 280px-minimum columns as fit its dialog width. The settings page places fixed keyboard and pointer references in the same grid as editable shortcuts; browser-managed commands retain their own settings card.

Palette, search, selection, split, delete and discovery read current bindings in the controller. Message navigation/focus/copy use the dispatcher. Focused-row ticking reads the same settings in the selection controller. Row reorder subscribes to per-document live bindings, updates aria-keyshortcuts/tooltips, and unsubscribes/restores attributes at teardown. Help/discovery render configured values. Old chords stop dispatching the rebound action. Escape remains a cancellation fallback. Standard Tab/arrows/Home/End/Enter behavior within controls and pointer gesture modifiers retain their normal semantics.

Evidence: Keybindings/DEFAULT_KEYBINDINGS in types.ts; shortcuts.ts; live-bindings.ts; keybinding-recorder.svelte.ts; use-keyboard-tooltip; use-selection-keyboard; selection-keyboard; keyboard-reorder; KeyboardShortcutsView; KeyboardShortcutsCheatSheet; ShortcutDiscovery.

## REQ-NAV26-004 — Browser commands

BrowserShortcutSettings enumerates `browser.commands.getAll()` instead of duplicating manifest commands. If `commands.update` exists, display editable fields and Save; reload assignments after success and show logged/toasted failure while retaining the draft. Refresh explicitly re-reads assignments. Without update support, display assignments and browser-setting instructions. Detected Chromium offers a shortcut-settings button; Safari instructions point to Safari Settings → Extensions. This does not override OS/browser-reserved shortcuts.

References: [Firefox commands.update](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/commands/update), [Chrome commands](https://developer.chrome.com/docs/extensions/reference/api/commands), [WebKit Safari 26 command settings](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/). Feature detection determines in-page updating, independently of the WXT build target.

## DISCUSSION-NAV26-001 — Select messages from one website

PROPOSED, not implemented in this change. Offer an explicit action naming the resolved website and matching count within current filters/cross-inbox scope. For personal providers, match the individual sender rather than every Gmail/Outlook user. Selecting remains separate from destructive actions, using existing confirmation and actual-outcome reporting. Sender filtering and select-all-matching remain available today.

## Verification

Unit coverage includes old binding maps, custom dispatch and removal of old chords, conflicts, bare-key safety, question-mark layouts, focused-row selection, live reorder hints, and stable Settings parent/child identities. Browser cases check sidebar icons/left placement, retained Settings search, child closing, responsive grid, and active/inactive indicator anchors. Results below distinguish native extension runs from browser-engine previews.

### Verified results — 2026-10-26

- Full isolated unit suite: **4,071 passed**, zero failures, across 367 files.
- Audit: **28/28 gates passed**.
- Native Chromium: **10 passed** across navigation-settings-tabs, nav-indicators,
  shortcut-settings-nav and workspace-reputation scenarios. The indicator matrix
  includes English, Arabic and Thai, expanded/collapsed sidebars, dots/counts,
  More and fitted popup geometry.
- Firefox production-UI preview: **4 passed**; Safari/WebKit production-UI preview:
  **4 passed**, using the same new tab/indicator and shortcut-settings scenarios.
  These are simulated browser-API previews, not native extension-host proof.
- Typecheck: zero errors/warnings; formatting/lint clean. Chrome, Firefox and
  Safari builds pass and the stale-build check reports all current.
- Captured native screenshots were inspected: a two-column shortcut grid with
  Settings and Keyboard Shortcuts tabs, left sidebar with Autofill icons, and
  an inactive Mailbox count anchored to its label in a 360×600 popup.
- Native test profiles are temporary and isolated; Chromium's browser sandbox
  is enabled. The test runner used the installed browser-cache path explicitly
  because the restricted process's default cache location was empty. Network
  and launch access were granted before the successful runs.

Three source-shape test assertions were updated for intentional new markup and
binding injection. ProviderPill test fixtures now clear persisted favicon failure
state between independent request cases. The full Svelte compilation sweep keeps
all components/assertions and has a 15-second cold-start budget; its previous
5-second limit timed out under the complete run. No test corpus or assertion was
removed to obtain the passing result.
