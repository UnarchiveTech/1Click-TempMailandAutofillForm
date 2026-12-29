# UI Layout Map (Draft)

This document describes the UI structure currently implemented in the source. It is a map for review, not a promise that every page uses every layout. If this document disagrees with the code, treat the code as current and update this map after confirming the intended behavior.

## Terms

These terms mean different things in this project:

- **Extension popup**: the browser-action window opened from the toolbar.
- **Dialog / modal popup**: a temporary overlay inside one of the extension surfaces.
- **Bottom sheet**: a dialog-style overlay aligned to the bottom edge.
- **Sidebar**: the persistent navigation column used in wide Sidepanel and App layouts.
- **Floating navigation**: the compact bottom navigation bar used when the sidebar is not shown: a full-width rectangle with 12px corners, 10px from each side. Code and notes still call it the pill.

Calling something a “popup” without saying which one is ambiguous: it may mean the browser popup window or an in-app dialog.

## Extension surfaces and page layout

Popup, Sidepanel, and App all mount the shared `AppLayout` / `AppShell`. The `context` selects the surface-specific behavior.

| Surface       | Container                    | Navigation and page layout                                                                                                                                                                                                       |
| ------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Popup**     | Fixed at 360 × 600 px        | Always compact: header, one main page pane, floating bottom navigation. It does not switch to the sidebar or list/detail split, even if the host reports a larger width.                                                         |
| **Sidepanel** | Fills the browser side panel | Adapts to its measured width. Below 800 px it uses the compact header and bottom navigation. At 800 px and wider it uses a sidebar. Split-capable pages change from vertical list/detail to side-by-side list/detail at 1280 px. |
| **App**       | Fills the app tab/window     | Uses the same width rules as Sidepanel: compact below 800 px, sidebar from 800 px, and side-by-side list/detail from 1280 px on split-capable pages.                                                                             |

The breakpoints are measured from the app's root container, not just assumed from the monitor size. Popup is explicitly excluded from the wide and split layouts.

### Layout ladder for Sidepanel and App

|        Measured width | Shell                                              | Split-capable page content                                                                                                     |
| --------------------: | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
|      **Under 800 px** | Header + main content + floating bottom navigation | One page pane; opening a detail uses that page's compact/full-page detail flow.                                                |
|       **800-1279 px** | Sidebar + content column                           | List above detail when a detail pane is open. The list is capped to about half the content height; the panes can be collapsed. |
| **1280 px and wider** | Sidebar + content column                           | List and detail side by side, with a draggable divider and collapse control.                                                   |

Split layout only applies to pages that provide a split view, and the detail pane is shown when the page has detail content to display and the user has not collapsed it.

## Main pages and detail layouts

Primary navigation is defined by the co-located `*.nav.ts` flags and assembled through the shared navigation layout. The main pages are Mailbox, Addresses, Autofill, Organize, Automation, Activity, Settings, and About.

| Page           | Main content                              | Wide-layout detail behavior                                                                                                                                                       |
| -------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mailbox**    | Mailbox list and its folder/label filters | A selected message thread can open in the split detail pane.                                                                                                                      |
| **Addresses**  | Address and inbox management              | A selected address's messages can open in the split detail pane.                                                                                                                  |
| **Autofill**   | Sites, credentials, and identities tabs   | Uses the Autofill split-view shell for its supported list/detail flows.                                                                                                           |
| **Settings**   | Settings hub                              | Registered settings subpages can dock beside the hub in split layouts. The current registry includes Mail Provider, Keybindings, Constants, Diagnostics, and Storage Performance. |
| **Organize**   | Tags, labels, and filters                 | Main-pane view with tabs; no general list/detail split shell.                                                                                                                     |
| **Automation** | Inbox and site automation rules           | Main-pane view.                                                                                                                                                                   |
| **Activity**   | Page and dialog activity history          | Main-pane view.                                                                                                                                                                   |
| **About**      | About and product information             | Main-pane view.                                                                                                                                                                   |

Some detail views also have standalone routes for compact layouts or direct navigation; for example, `mailView` and `addressView` are represented by the detail-pane content when a split is active.

### Activity card layout

Activity card groups use automatic columns based on their owning pane's width. Charts, visit panels and performance groups use a 320px minimum track where space permits; totals and storage summaries use 160px tracks. Narrow panes allow a single track below that minimum. The 24-hour chart spans every available column. Timeline entries retain chronological reading order in one column.

The dashboard customization dialog uses visible checkboxes and keyboard-accessible move controls. Card order changes the DOM order as well as the visual order. Chart filtering scrolls to the timeline and focuses its search field; clearing the chart filter preserves the user's other filters. Date ranges belong to the timeline and daily totals; lifetime counters and current inbox/storage snapshots remain separately scoped. Daily totals explicitly include all recorded actions, while detailed entries can be searched and filtered. Periodic refresh preserves filter values and focused controls.

### Mailbox message tabs

The split reading pane puts a compact, horizontally scrolling message-tab row
above the existing reader. It follows the established underline tab styling,
14px labels, a sender favicon, and a separate close button (never nested inside
the tab button). The Open messages icon menu reuses `Dropdown` for portaling and
keyboard navigation. Arrow keys respect RTL; Home/End select the first/last tab;
Delete/Backspace closes a focused tab. The active tab owns the reader's tabpanel.
Keep tabs and scroll positions in the app session, including during temporary
selection collapse; only the active message reader is mounted. Message IDs are
scoped by inbox, and closing tabs releases their retained message snapshots.

## Navigation: sidebar, rail, and bottom pill

### Dropdowns, menus, and submenus

Custom flyouts use `anchoredFlyout` (`src/utils/ui/anchored-flyout.ts`) or an existing equivalent that portals to the document body. They must stay above floating navigation, fit within the viewport, scroll internally when needed, and follow their anchor on scroll or resize. `MenuList` exposes this through its `floating` prop. Preserve logical ownership for outside clicks and focus checks with `flyoutContains`. Submenus use the named submenu layer; menus in dialogs stay above the dialog. When a submenu cannot fit beside its parent, open it on click with a reachable Back action instead of hover-opening over the trigger.

### Compact layout

- The floating bottom navigation pill is the primary navigation control.
- Its item count adapts to available width; overflow pages are placed under **More**.
- The pill is a segmented control and uses `fitNavPill`; it is not an action-button row.
- The compact header shows page-level chrome and the More entry where applicable.

### Floating strips

- Selection strips, the default-identity picker and the mailbox strip stack use
  `NAV_FLOAT_CONTENT_WIDTH_CSS` from `nav-layout.ts`: the owning pane's width
  minus `NAV_FLOAT_INSET_PX` on each side, matching the navbar + FAB row's
  available span. Do not cap these surfaces at a fixed phone width.
- In split layouts, view-owned strips remain inside their pane; the shell-owned
  selection strip uses the content shell. They also resize when the sidebar or
  split divider changes the available space.
- Mailbox contextual strips share one collapsible dock. Only available categories
  appear, with one visible panel; a single category uses a heading instead of tabs.
  Collapsing preserves the category row. New arrivals do not switch categories or
  replace the verification item being read. Tabs support arrows, Home/End and RTL.
  Verification arrows browse items explicitly; the position opens existing history.
  OTP buttons include a copy icon with a fixed-size success check. Earlier and
  expired items retain visible status. Action rows keep existing responsive fitting.

### Wide layout

- The persistent sidebar appears only in Sidepanel/App contexts at **800 px or wider**. Popup never gets this sidebar.
- Expanded sidebar width is **220 px**. It shows the logo, a view-specific create/action button, all navigation pages, the active page's nested tabs, and theme controls.
- Unlike the floating pill, the sidebar has room to show items that would be in More, so it displays the ordered navigation items directly.
- Sidebar active-page tabs come from the shared active-tabs store. Mailbox additionally exposes its folders and labels there.
- A separate chevron expands or collapses nested sections. Hover and keyboard focus do not rearrange the navigation. The active section opens by default; explicit section choices survive navigation and rail toggles while the sidebar is mounted. Escape inside a submenu collapses it and restores focus to its chevron.
- The Mailbox address picker supports search, provider/instance details, lifecycle status and unread counts. Arrow keys move through results; Escape closes the picker and returns focus to its trigger. Deleted addresses are excluded.
- Sidebar navigation controls use a 40px minimum height for pointer layouts and 48px for coarse pointers. The icon rail widens to 64px on coarse pointers to accommodate those targets.
- The sidebar can collapse to an icon rail of about **56 px**. The rail is also used when UI density is set to `minimised`; labels become accessible names/titles, and nested tabs are not shown in the rail.
- In wide layout the compact header and floating bottom navigation are hidden; the sidebar owns persistent navigation and theme controls.

## Dialogs, modal popups, and bottom sheets

### Dialog categories

These are product design guidelines, not a claim that every existing dialog
already follows them. A dialog can change category as its task progresses.

| Purpose              | Examples                                                                 | Suggested controls                                                                                     |
| -------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Decision             | Delete confirmation, address status, default domain                      | Cancel and a named decision; add a third choice when needed.                                           |
| Create or edit       | Address, tags, labels, filters, automation rules                         | Save or Create and Cancel; an inside X may also close. Protect unsaved work from accidental dismissal. |
| View or browse       | Account selector, attachment library, related messages, activity details | Inside X and contextual actions.                                                                       |
| Quick action         | Command palette, QR code, shortcuts                                      | Inside X and relevant actions such as Copy or Download.                                                |
| Multi-step task      | Backup import/export, master password                                    | Next, Back, Confirm, Cancel or X as appropriate to the current step.                                   |
| Setup or guidance    | Onboarding, product tour                                                 | Next and Back; offer Skip or X where appropriate.                                                      |
| Loading or operation | Loading fallback, backup processing                                      | Show progress; offer Cancel when cancellation is safe.                                                 |

Use a visible, keyboard-accessible close or cancel path. Outside click and
Escape may dismiss when safe; avoid silently losing substantial unsaved work.
During processing, make unavailable controls visibly unavailable. These
categories are product guidance, not Material 3 component names or a completed
audit of every dialog.

### The preference

The **Dialog presentation** setting is stored as `dialogPresentationBottomSheet` and defaults to `false`:

- `false`: use a centered modal/dialog presentation.
- `true`: use a bottom-sheet presentation where the component supports the preference.

This is a presentation choice for an overlay, not a switch to the browser's Extension Popup surface. The shared `ModalDialog` component automatically renders a `BottomSheet` when the preference is enabled; its callers generally do not need their own presentation branch.

### Known preference-aware overlays

| Overlay                                                                                                                                                           | How presentation is selected                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Any dialog built with **`ModalDialog`** (for example confirmation, tag, QR, and dialogs in Mailbox, Addresses, Organize, Automation, and provider/settings views) | Shared `ModalDialog` preference switch.                                                                                                    |
| **Attachment library** opened from the Mailbox search row, and its source-message preview                                                                         | Shared `ModalDialog`; search and filters use the shared search header and dropdowns, with provider download actions in `ButtonGroup`.      |
| **Address selector drawer** opened from Mailbox                                                                                                                   | Reads the same preference and selects its dialog or bottom-sheet shell. Its action row and content can have presentation-specific styling. |
| **Command Palette**                                                                                                                                               | Custom overlay reads the preference and changes its placement/shape.                                                                       |
| **Keyboard Shortcuts Cheat Sheet**                                                                                                                                | Custom overlay reads the preference and changes its placement/shape.                                                                       |
| **Master Password**                                                                                                                                               | Custom overlay reads the preference and changes its placement/shape.                                                                       |
| **Export Backup**                                                                                                                                                 | Custom overlay reads the preference and changes its placement/shape.                                                                       |

Not every overlay is automatically converted. A component must use `ModalDialog` or explicitly read `dialogPresentationBottomSheet`; a directly used `BottomSheet` is a bottom sheet by design. Check the component before assuming the preference affects it.

## Equal visible inline gutters

Page and dialog content must have equal usable space at inline-start and
inline-end, including space occupied by a native scrollbar. Use `scroll-body`
on the content area; `observeScrollGutters` in `AppLayout` measures the actual
scrollbar and balances the opposite padding. For fixed headers and footers,
use a `scroll-frame` owner, `scroll-body-framed` on its scrolling body, and
`scroll-edge` on matching chrome. Nested frames own their own compensation.
Do not hardcode scrollbar width or hide the scrollbar. Logical properties
support RTL; overlay scrollbars and short content add no extra inset.

The shell owns page inline padding: `page-inset` and `page-inset-wide` both use
8px, matching the shell's 8px vertical padding. Page headers, scrolling
bodies, tab strips and section navigation use that same edge without another
outer `px-*` inset. Cards, list rows and input controls keep their internal
padding; their content is intentionally inset from their own surface edge.

Keep base horizontal padding equal across a dialog's header, fields and actions.
`dialog-surface` owns the size container; each header/body/footer region uses
`dialog-inset` (16px), while a single scrolling surface uses `dialog-padding`
(16px horizontal, 16px vertical in the compact profile or 24px in the roomy
profile). Density follows the dialog's measured width and available viewport
height, so a narrow dialog stays compact in the full app too. Keep nested form wrappers flush and avoid negative
side margins. Scrollbar compensation is separate from the base tokens.

### Verified references and deliberate compact overrides

These horizontal values are **product overrides, not Material Design 3 rules**.
The reference sources were checked on 14 October 2026:

- Google's [Material Web basic dialog source](https://github.com/material-components/material-web/blob/main/dialog/internal/_dialog.scss)
  uses 24px horizontal padding on its headline, content and actions. The
  extension intentionally reduces that to 16px in dialogs and custom overlays.
- The current [AndroidX Material 3 AlertDialog source](https://github.com/androidx/androidx/blob/androidx-main/compose/material3/material3/src/commonMain/kotlin/androidx/compose/material3/AlertDialog.kt)
  uses 24dp container padding, or 20dp with precision-pointer component sizing.
  This supports distinguishing platform/presentation choices; it does not make
  the extension's 16px override a standard Material value for basic dialogs.
- Google's [list content-padding example](https://developer.android.com/develop/ui/compose/lists#content-padding)
  uses 16dp horizontal and 8dp vertical padding. It is an example, not a rule
  requiring every page to use those values or requiring all four edges to match.
- Google's [partial bottom-sheet example](https://developer.android.com/develop/ui/compose/components/bottom-sheets-partial)
  applies 16dp to custom content. It does not establish a universal 24dp
  horizontal content inset for every bottom sheet.

The compact extension uses these shared horizontal overrides at every width:

| Surface                                        | Left/right base inset | Top/bottom                                                 |
| ---------------------------------------------- | --------------------: | ---------------------------------------------------------- |
| Pages, including wide layouts                  |                   8px | Shell's existing 8px; view-specific vertical spacing stays |
| Dialog header, body and footer                 |                  16px | 16px compact / 24px roomy centered-shell padding           |
| Bottom-sheet content regions                   |                  16px | Body/footer 12px compact / 16px roomy                      |
| Centered overlay viewport gutter               |                   8px | Existing 16px viewport gutter stays                        |
| Identity editor/address drawer viewport gutter |                   8px | Existing 25px vertical inset stays                         |

The CSS owners are `--page-content-inset`, `--dialog-content-inset` and
`--dialog-viewport-inset` in `scroll-gutters.css`. `dialog-viewport-inset`
overrides only horizontal padding; it must not change vertical utility classes.
Native scrollbar compensation, padding inside cards/controls, and clearance for
floating actions remain separate. The identity editor and address drawer no
longer stack a 25px horizontal viewport inset on top of the dialog's own inset.

Prefer one scrolling owner per form, as in the shared modal and bottom sheet.
Other established centered-dialog geometry is retained: the container has a
280px minimum, a maximum chosen by its size variant, and a 28px corner radius.
The optional divider is 1px. The action row sits 16px below the body in compact
mode or 24px in roomy mode; footer buttons retain their 8px baseline ceiling
and existing responsive fitting rules. Inline header icons use a 12px title gap.
A dialog header keeps its icon inline beside the title, so the content stays
start-aligned - M3's centre alignment describes its icon-above-title message
dialog, not these form dialogs.

## Space within dialogs

Spacing must express relationships, rather than use one gap for every element.
Material dialogs separate the headline, content and action regions. Within that
structure this extension uses these compact form roles, defined in the shared
layout stylesheet:

| Relationship                                     | Class                  |                                                 Gap |
| ------------------------------------------------ | ---------------------- | --------------------------------------------------: |
| Header → content → footer                        | `dialog-layout`        |                           12px compact / 16px roomy |
| Centered body → action row                       | `dialog-actions`       | 16px compact / 24px roomy, including the region gap |
| Consecutive fields or content blocks             | `dialog-content-stack` |                           12px compact / 16px roomy |
| Independent form sections                        | `dialog-form`          |                           16px compact / 24px roomy |
| Section label → choices, preview or related hint | `dialog-section`       |                                                 8px |
| Field label/control → supporting or error text   | `dialog-field`         |                                                 4px |

These are product spacing roles, not a claim that Material specifies the same
gap for every control. Keep related controls grouped and use one owner for each
gap: do not add bottom margins to children of a spaced stack. A conditional hint
belongs beside its field, rather than becoming another independent form section.
A dialog's heading and description are 8px apart in compact mode and 12px in roomy
mode, owned by `dialog-header`. Bottom sheets use 12px/16px body and footer padding.

Density is measured by `dialog-density.ts`, attached through the shared dialog
lifecycle (including custom shells). A dialog is roomy only when its own width is
at least 480 CSS pixels and available viewport height is at least 720 CSS pixels.
Narrow popup, sidepanel and app dialogs stay compact. Window/visual-viewport and
surface resizing update the profile; split identity editors use the same observer.
These are product adaptations using M3 type roles, not universal MD3 requirements.
The `compact` prop keeps short control dialogs' region/form gaps at 12px/16px.

### Centered dialogs, compact dialogs and bottom sheets

| Presentation            | Outer/content inset                                                         | Body → actions                                                                    |
| ----------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Roomy centered dialog   | 24px top/bottom; 16px inline per region                                     | 16px region gap + 8px footer margin = 24px                                        |
| Compact centered dialog | 16px top/bottom and inline                                                  | 12px region gap + 4px footer margin = 16px                                        |
| Shared bottom sheet     | 16px inline; body/footer each have 12px compact or 16px roomy block padding | No centered-dialog gap or footer margin; the divider separates the padded regions |

The shared bottom-sheet handle region is 16px tall (8px top padding, a 4px
handle, then 4px bottom padding). Its header has 8px bottom padding. Custom
bottom-sheet overlays without a handle, such as Export Backup, keep their own
header presentation and use the same adaptive body/footer padding.

Put persistent dialog actions in `ModalDialog`'s `footer` snippet. QR and Import
Backup follow that contract; Import's progress and framed scrolling content stay
in the body. A custom centered shell such as Export Backup uses `dialog-layout
dialog-block-padding`, flush `dialog-inset` regions and `dialog-actions` on its footer. Do not add
another `py-*`, top margin or vertical gap to those regions: the shell already
owns the spacing. A completed dialog that has no actions must omit its footer.

Compare the header, body-control and footer-group **region edges**, not text
inside nested cards or button labels. Base dialog inline insets are 16px; a classic
scrollbar adds measured compensation to both usable edges through `scroll-body`,
`scroll-body-framed` and `scroll-edge`. Overlay scrollbars add no compensation.
Keep internal card padding and page clearance for floating controls separate
from these dialog gutters. Viewport placement (for example a palette's `12vh`
top offset) is also separate from internal padding.

Set Tags uses a compact four-column palette with two rows of adjacent 48px touch
targets; each visible swatch is 32px. Columns have fixed widths so a wide dialog
cannot stretch the colors apart. A custom picker beside the palette accepts hex
values and opens the browser's color picker. It applies the same recoloring path
as the presets, including existing tags and the save payload.
The selected-tag preview follows the color section. Existing tags share the
dialog's scrolling body, so they do not add another inset or nested scrollbar.

An action group's box must align with its content gutter. Natural-width
buttons may leave unused trailing space; do not stretch gaps to fill it.

## Menus and menu buttons (Material Design 3)

### Typography by role

Use `ui-label` (14/20, medium) for external field labels and setting choices.
Page tabs, section chips and filter chips all use the 12px label-medium size.
Use `ui-row-primary` (14/20, medium) for a row's main label;
and `ui-support` (12/16) for supporting copy and metadata. Paragraphs and
actionable warnings use `text-sm` (14/20). Keep accompanying line height with
the font size instead of inheriting 20px leading for a 10px override.

`dialog-field-label` follows the external-label role. Outlined inputs still
float their labels to 12px, and the approved compact Master Password labels
retain their 12px style. `text-label-sm` (11/16) is for badge/count text, not
paragraphs, field labels, errors or action labels. Responsive action rows keep
their documented 14px baseline and 12px floor. Dialog heading sizes do not
change with this rule.

Injected page panels use the small `CONTENT_TYPE_TOKENS` map applied by the
closed shadow host: 16/24 panel titles, 14/20 body/actions and 12/16 metadata.
These are pixels so the host website's root font cannot rescale them. Email
content typography and large OTP numerals remain separate from extension UI.

The MD3 menu surface has one owner: `src/ui/components/primitives/Dropdown.svelte`
and `src/ui/components/composites/MenuList.svelte`, with the shared item metrics in
`.menu-list-item` (`src/styles.css`). Every menu in the app inherits these values; a
menu never restates them per call site.

| Attribute                      |                                              MD3 | Where                                                |
| ------------------------------ | -----------------------------------------------: | ---------------------------------------------------- |
| Container shape                |                                4dp (extra-small) | `rounded`                                            |
| Container color                |                              `surface-container` | `bg-md-surface-container`                            |
| Container elevation            |                                          level 2 | `ELEVATION.level2`                                   |
| Container vertical padding     |                                              8dp | `py-2`                                               |
| Container outline              |                                             none | MD3 menus are elevated, not outlined                 |
| Menu width                     |                                    112dp … 280dp | `min-w-[112px]` / `max-w-[17.5rem]`, trigger-clamped |
| Item height                    |                                             48dp | `.menu-list-item` `min-height: 3rem`                 |
| Item leading/trailing padding  |                                             12dp | `.menu-list-item` `padding-inline`                   |
| Item label                     |                                      Label Large | `--md-type-label-large-*` (14/20, 500, 0.1px)        |
| Item icon                      |                                             24dp | `w-6 h-6`                                            |
| Icon → label gap               |                                             12dp | `gap-3`                                              |
| State layers (of `on-surface`) |               hover 8% · focus 10% · pressed 10% | `.menu-list-item` states                             |
| Selected item                  | `secondary-container` / `on-secondary-container` | `.menu-list-item.is-active`                          |
| Disabled item                  |                                      38% opacity | `.menu-list-item.is-disabled`                        |

A control whose job is to open a menu is an **MD3 button**, not a field:
`<Dropdown size="button">` renders the MD3 Small button metrics — 40dp height, medium
(12dp = `rounded-lg`) shape, Label Large label, 20dp icons, 16dp leading/trailing
padding, 8dp icon gap. `variant="elevated"` gives the MD3 elevated button
(`surface-container-low` container, `primary` label, elevation level 1). Use a
`leading` snippet for content before the label (an avatar); the accessible name stays
the label or placeholder, so the leading content needs no ARIA of its own.

Because 40dp is below MD3's 48dp minimum touch target, a bare menu button is placed
inside a **48dp surface bar** (`surface-container`, elevation level 2, large/16dp
shape, 4dp padding) so both the touch target and the radii land on spec — the inner
radius is the outer minus the inset (16 − 4 = 12dp, the MD3 medium shape). This is the
pattern the Autofill → Identities default-identity strip uses. That strip is the single
owner of the "choose the default identity" control, and it is a
`<Dropdown size="button" variant="elevated">` inside that bar — not a hand-rolled
dropdown; a bespoke listbox here would also lose the shared component's keyboard
navigation, Escape, and outside-click dismissal.

The one deliberate divergence: a menu opened from a `Dropdown` marks its current value
with the M3 24dp trailing check icon rather than a `secondary-container` fill, because
that primitive's option surface is owned by the shared row-surface contract —
`.row-surface-active` is the row the keyboard sits on, so a second, competing fill would
make "selected" and "the cursor is here" paint the same pixels. M3 permits either
reading; `MenuList`-family menus carry no keyboard cursor and so paint
`secondary-container` for the selected item.

## Responsive Action Button Layout & Typography Rules (Mandatory)

For action button rows across Mailbox view, Account Selector popup, and Addresses page selection strips (and any other action row that opts in). All such rows MUST reuse the shared `responsiveButtonLayout` Svelte action (`src/utils/ui/responsive-button-layout.ts`) - never hand-roll a second fitting algorithm.

#### 8.1 Button-size tiers are locked contracts

Use `ButtonGroup` (`src/ui/components/composites/ButtonGroup.svelte`) for new
action rows. It owns the tier baseline, row gap, button dimensions, stacked
layout and the existing `responsiveButtonLayout` action. Pass `Btn` a localized
`label`, optional catalog `icon`, semantic `variant`, and behavior; do not
repeat padding, height, font or gap classes on each button. The group defaults
to `S`; use `tier="XS" stacked` for the drawer's four 56px drop targets.
`Btn` retains its children API for existing standalone callers. Its `as="div"`
option is reserved for HTML5 drop targets and supplies Enter/Space activation.
Hover and pressed feedback comes from the shared `md-action` state layers;
drag indicators use inset rings, and disabled actions suppress those layers.

Every action row selects exactly one button-size tier (`XS` / `S` / `M` / `L` / `XL`) and **locks** it for the row's lifetime. Responsive fitting adjusts dimensions WITHIN the locked tier, down to that tier's floors; it NEVER converts the row to another tier (e.g. `M -> S` merely because the viewport is narrow). Tier semantics ("how big is this button") are separate from width fitting ("how do we fit it into the space").

- **Tier assignment is a per-row code declaration** - a `data-action-tier` attribute or responsive fitting option - NOT provider config. Do not overload `providers.jsonc` with UI sizing.
- **Default tier: `S`** for primary actions and dialog footers, including the Mailbox address action row. Use `XS` for compact secondary groups such as the drawer's four stacked drop targets; choose tiers by the row's role rather than switching them as its width changes. `M` / `L` / `XL` are reserved for wide surfaces (sidepanel / app) at the designer's discretion.
- The drawer's stacked XS actions author a common **56px height** to hold their icon above the label. Their typography, horizontal padding and gaps still use the shared fitter; dialog and bottom-sheet presentations use the same row contract. Drawer Create/Manage use **S: 40px height, 12px baseline inter-button gap**. Dialog and bottom-sheet footers use the M3 **8px** inter-button padding at the same **S: 40px height** (the gap the responsive fitter reads as its compression baseline), matching the shared `ModalDialog` footer.
- All dimensions below are **px** (the project's only CSS unit for button sizing; treat the design's "pt" values as px).

**Fixed-width rows (opt-in).** A developer may give a `Btn` a preferred width
in px (`width={96}`). When any button in a row has one and the row has room, the
fitter keeps those widths, leaves other buttons at their natural width, adds no
padding or gap, and leaves the spare space at the end (buttons sit at the
inline start). A label longer than its coded width grows that button. When the
widths no longer fit, the ordinary rules below apply. This is the one exception
to filling the row and equal outer edges.

#### 8.2 Tier table (px)

| Tier | Label font | Height | Side padding | Inter-button gap | Icon | Icon→label gap | Min font | Min icon | Min side pad | Min gap |
| ---- | ---------: | -----: | -----------: | ---------------: | ---: | -------------: | -------: | -------: | -----------: | ------: |
| XS   |         14 |     32 |           12 |                8 |   20 |              4 |       12 |       16 |            4 |       3 |
| S    |         14 |     40 |           16 |               12 |   20 |              8 |       12 |       16 |            4 |       3 |
| M    |         16 |     56 |           24 |                8 |   24 |              8 |       14 |       20 |            8 |       5 |
| L    |         24 |     96 |           48 |                8 |   32 |             12 |       16 |       24 |           12 |       8 |
| XL   |         32 |    136 |           64 |                8 |   40 |             16 |       24 |       32 |           16 |      11 |
- **Universal floor**: the compact tiers (`XS`/`S`) share the same minimum button spec - 12px label font / 16px icon / 4px side padding / 3px icon→label gap (gap floors are the locked `Min gap` table values; the 1.75× coupled ratio clamps at them - the pure value `round(4 / 1.75)` ≈ 2 px for XS/S would fall below the locked 3 px minimum); `XS` merely reaches it first and there is no "exceptional floor" below the others. Every tier floors at its own table minimums (`M` at 14/20/8, `L` at 16/24/12, `XL` at 24/32/16). No tier may shrink below its floor, and the tier still does not change at the floor.
- **Inter-button gap stays proportionate to button padding**: the gap between separate buttons is capped at **¾ of each button's current side padding**, with a **4px minimum**. The tier gap in the table is a ceiling; a smaller authored gap is preserved, including the 8px dialog-footer baseline. Apply this cap in Underfit as well as Overflow, and recompute it at every padding step. At the compact 4px padding floor the 4px gap minimum takes precedence over the ratio. This is a product spacing rule; the separate 1.75:1 ratio still applies to the icon-to-label gap inside each button.
- **Icon↔font relation is deterministic per tier**: `icon = 2 × font − 8` for `XS`/`S`/`M`, `icon = font + 8` for `L`/`XL`. Typography compresses ONLY at discrete per-tier steps (baseline → minimum, e.g. M: 16pt → 14pt, L: 24pt → 16pt); icons follow the relation, landing on the tier's minimum icon. Do not invent step pairings or shrink typography continuously pixel-by-pixel.

#### 8.3 Fitting algorithm

1. **Group width** = container width minus the container's own horizontal padding (if any).
2. **Available button space** = group width − (inter-button gap × (N − 1)); average share = available ÷ N.
3. **Natural width of each button** from the locked tier plus the actual rendered label text: label-only = padL + label + padR; icon+label = padL + icon + gap + label + padR; icon-only = padL + icon + padR. Label width is dynamic (per-language text), so buttons can naturally differ in width.
4. **Natural group width** = sum of natural button widths + total inter-button gap.
5. **State**: Underfit (natural < available), Exact (=), or Overflow (>).

**Underfit** - default to **Equal Stretch** (every button gets the same width = average share). **Per-button guard**: if ANY button's natural width exceeds its equal share, preserve every button's natural width and add an equal share of the remaining button space to each. This keeps longer labels readable while filling the complete row. Never put the remainder after the final button or distribute it between buttons. The same expansion applies after an Overflow state has successfully fitted.

**Overflow** - never allow button cutoff at the end, partial buttons, text wrapping, clipping, or premature truncation. Run the steps in order, re-measuring after every change:

1. **Naturalize widths**: if the selected underfit behavior (Equal Stretch / Equal Fixed Width) caused the overflow, drop the artificial equal-width constraint and recompute with natural widths. If that fits → return to the Underfit rules. Do NOT loop back into the behavior that just failed (this is the algorithm's one escape, not a cycle). If still Overflow, continue.
2. **Reduce side padding** equally on both sides in 2px steps (e.g. 24/24 → 22/22 → 20/20), never below the tier's minimum side padding - and only while P ≥ 1.75 × G (P = side padding, G = icon→label gap, which stays at its authored value here). The 1.75× relationship is checked BEFORE each padding reduction: padding-only compression stops at the last reduction that keeps P ≈ 1.75 × G, so the side padding never becomes disproportionately close to the gap.
3. **1.75× coupled reduction**: as soon as the next padding reduction would push P below 1.75 × G, stop reducing padding alone. From there every 1px padding reduction carries the icon→label gap proportionally - `G = round(P / 1.75)` in integer px (if fractional CSS pixels are allowed, preserve `P / 1.75` instead of rounding). Small deviations from exactly 1.75× caused by integer rounding are acceptable. The gap must never go below its defined minimum; once it reaches that floor it locks there and padding may continue reducing alone down to its own minimum. This replaces any rule that would eventually force `padding = gap` by default.
4. **Typography compression checkpoints (0.75× rule)**: side padding must also stay ≥ 0.75 × F (F = the current label font). BEFORE any padding reduction (padding-only or coupled) that would push P below 0.75 × F, and while a lower typography step is available, compress typography by ONE defined step for the tier (baseline → minimum, e.g. M: 16pt / 24px icon → 14pt / 20px icon) - font and icon together, per the tier's icon↔font relation - then re-measure the complete layout at the current spacing and continue the responsive fitting. Typography compresses ONLY at these discrete checkpoints, never continuously pixel-by-pixel (no 16 → 15 → 14), and never below the tier's minimum font/icon. The 1.75× (padding↔gap) and 0.75× (padding↔font) constraints are separate: P ≈ 1.75G and P ≥ 0.75F are both maintained. Once typography is at its minimum, padding continues down to its own floor per steps 2-3.
5. **Inter-button gap tracks the current side padding**: at every fit state use `B = min(authoredGap, tierGap, max(4px, 0.75 × P))`, where P is the button's current side padding. Measure the authored CSS column gap independently of distributed free space. Do not wait for a padding-budget threshold: an S row progresses from 16px padding / 12px gap to 12px / 9px, 8px / 6px and 4px / 4px. Smaller authored gaps stay smaller, even below 4px; a zero-gap row stays at zero. Keep fractional pixels so the reduction is smooth. Recompute `available = groupWidth − B × (N − 1)` for every state and use the same B for both measurement and rendering. `space-between`, `space-around` and `space-evenly` must not enlarge the visual gap beyond B; while fitting, replace that distribution with start alignment. Restore the appropriate proportionate baseline when the row widens and restore authored gap/alignment on teardown. The internal icon-to-label gap and typography rules in steps 2-4 remain independent.
6. **Floor reached and still overflowing** → label truncation is FINALLY permitted (`truncate`), and only here. The tier remains locked - truncation replaces tier conversion. In practice this should only trigger under pathological label lengths.

#### 8.4 Invariants

- **Constant row width**: the row container spans 100% of its parent box (`w-full flex`-style) and must never shrink horizontally or shift layout when switching tabs, accounts, entrypoints, or layout modes.
- **Equal outer edges**: a fitted full-width row fills its content box from the first button to the last. Its container uses symmetric inline padding; fitting excludes that padding from the available space. When equal button widths would clip a long label, add the spare width equally to the natural button widths. Extra width must not become a larger trailing inset or inflate the gaps between buttons.
- **No truncation, wrapping, or clipping** before step 8.3-Overflow-6; single-line labels (`whitespace-nowrap` + `overflow-visible`) until then.
- **Equal height within a row** = the tier's height for standard horizontal actions.
  Vertically stacked icon/label drop targets may author a common taller hit-area
  height when the stacked content needs it; they still use the shared responsive fitting for
  typography, icons, horizontal padding, and icon→label spacing.
- **Entrypoint parity**: popup / sidepanel / app follow this same rule; do not fork the responsive fitting per entrypoint.

**Implementation**: `responsiveButtonLayout` (`src/utils/ui/responsive-button-layout.ts`) is the single home of this algorithm rather than a parallel fitter. The spacing rule lives in `interButtonGapForPadding(tier, padPx, authoredGap)`, unit-tested in `tests/unit/utils/action-btn-gap.test.ts` and verified against `tests/visual/preview-responsive-button-layout.html` via `bun run check:responsive-button-layout` (Chromium), `bun run check:responsive-button-layout:webkit`, and `bun run check:responsive-button-layout:firefox`. All `ButtonGroup` rows inherit this rule from the same action.

**The floating bottom-nav pill is NOT an action row and must not be wired to
`responsiveButtonLayout`.** It is a segmented control (elastic active indicator,
collapsing active icon, More overflow menu) whose labels share one fitted size,
so its fitter is the pure `fitNavPill` in `src/utils/ui/fit-nav-pill.ts` - unit
tested in `tests/unit/utils/ui/fit-nav-pill.test.ts` and verified per locale against
the SAME harness the responsive fitting uses: the nav panels (M-R) of
`tests/visual/preview-responsive-button-layout.html`, run by `bun run check:responsive-button-layout` and friends.
Those panels call the app's own `computeNavLayout` (fed by the same hidden-span
label probe `layoutStore.refreshNavLabelWidths` uses), `fitNavPill`,
`navBadgePlacementPx`, the shared canvas measurement and `navTokenStyle()`, then
measure the rendered pill - so the pill is checked against the tier model rather
than against a second copy of the CSS. Each panel also prints what §8 would land
on for the same row (`responsive fitting` line: the shadow path from `ACTION_BTN_TIERS`),
because the pill still spends typography before spacing; that divergence is
reported, never asserted away. It deliberately follows the two rules the responsive fitting
rests on, because both are about geometry telling the truth: **spacing is spent
before typography** - the side padding steps down 2px at a time while §8.3's
`P >= 0.75 x F` gate allows it, the font compresses only once that gate closes,
and padding resumes to its own floor once the font is at its floor - and **the
fitter's answer must be achievable**: `overBudgetPx` is what the row could not
place after BOTH levers are spent, and it is the only state in which label ink
may be hidden. It must never be absorbed silently: `.nav-item` and `.nav-label`
are shrinkable, so an over-budget row spreads its deficit across every label
instead of declaring it - a few pixels off EVERY last letter (measured on the th
row at 320px with a 99+ count: 6.5 / 2.1 / 7.6 / 3.6px, which reads as every
label's final glyph sliced in half, not as one truncated label). Never raise a
fitted size without re-checking that it still
fits (the old wide-layout "soft floor" did exactly that and put every locale over
budget), and never let a label paint outside the button whose box the active
indicator is sized to - `.nav-label` clips horizontally for that reason, and the
indicator re-measures by frame until the active item stops moving, because the
icon's 0 → 18px width transition makes any single measurement stale by ~18px.
**The indicator IS the segment**: the same box as the active item, never
`width + 6` bled 3px to each side - that overhang is asymmetric as soon as the
active item is the first one (the offset clamps at the island's edge, so all 6px
land on the right and eat the neighbour's padding, which is the pill visibly
touching the next label's first letter) and pushes the fill 3px outside the
island on the last one. The nav panels measure this: the indicator is sized from
the active item's box and must cover its icon and its label's painted ink, stay
inside the island, and leave every neighbour's ink clear of it.

**The selected segment must be visible against the GLASS island, not only against
the opaque MD3 surface its container token is tuned for.** Measure it rather than
eyeballing it: in `light-standard`, `secondaryContainer` over the composited
island is **1.21:1** - the selection is invisible, and the only pill-shaped fill
the eye can find is an inactive item's 8% hover wash (1.07:1 away from the real
pill). Hence the pill carries an `--md-on-surface` edge and hover is excluded from
the active item (`:hover:not(.active)`). Deepening the fill instead is the trap to
avoid: it cost the active label's contrast (3.45:1 in `light-medium`, below AA)
while still losing separation in the high-contrast themes.
`tests/unit/utils/nav-selection-contrast.test.ts` recomputes the floor for all six
themes and fails any theme below 1.8:1, so a new theme cannot reintroduce it.

**The unread count must reserve its own box on EVERY surface that renders it.**
One helper, `navBadgeEndPadPx` / `navBadgeWidthPx` in `fit-nav-pill.ts`, computes
the reserve (the badge box + the row's OWN side padding + `NAV_BADGE_GAP_PX`,
which is 0) for the pill and for the More menu - the menu used to reserve nothing
at all and painted the count straight over its label. Never hand-roll a second
reserve.

**The row has ONE width model, and `fitNavPill`'s `fixedWidth` owns it.** Nav
items are adjacent, so the only gap in the row is the one to the FAB - which
`NAV_RESERVED_OUTER_PX` already subtracts. `fitPrimaryCount` used to add
`NAV_GAP_PX` (6px) on top of EVERY item anyway: 24-30px of the row reserved for a
gap nobody paints. That single disagreement was enough to drop Thai at popup
width from three primary segments to two, while `fitNavPill` still believed the
row fit. Measured on the real split at 360px in Thai: the three primaries plus
More are 227.9px against a 209.9px budget **with** the phantom gaps and 203.2px
against 215.9px **without** - one item, decided by arithmetic rather than by
pixels. A unit test now pins the exact-fit boundary (a row that fills the budget
to the last pixel keeps its third segment, and one more pixel drops it).
Never let the split and the fit sum the same row differently.

**When a row clips, the deficit is a MEMBERSHIP bug before it is a padding or
font one.** At the floors the binding constraint is §8.3's own `P >= 0.75 x F`
gate (at F = 11 the padding may not go below 8.25 while a smaller font is still
available), and the floors are already spent - so the responsive fitting's answer is
**fewer items**, which is what the harness's `responsive fitting` line has always printed.

Membership now pays the pill's actual costs, in three parts:

1. `refreshNavLabelWidths` measures each item as the PILL pays for it - the
   label at the reference font + `NAV_ITEM_PADDING_PX` + the count's own reserve
   on the item that carries it. That reserve is a real laid-out box (the badge's
   styles in the same hidden holder, sized for `NAV_BADGE_WIDEST_TEXT`), never a
   formula re-derived in a second place, and it is reserved whether or not there
   is unread mail - the same rule the pill's lane follows, so unread arriving can
   never resize the island.
2. `fitPrimaryCount` deducts `NAV_PILL_ICON_LANE_PX` (the one expanded icon the
   row pays once) from the available width, and the store measures a SECOND column
   of item widths at the pill's floor font (`NAV_LABEL_MIN_FONT_PX` × locale scale)
   and padding (4px). The reference-font count is conservative by design, so it
   may never be the thing that lowers the floor - that is why `navFloorItemWidths`
   exists, and why omitting it preserves the old unconditional floor.
3. Auto mode therefore returns the preferred count (`MIN_PRIMARY_ITEMS`) unless
   even the FLOOR-font row cannot pay for it, in which case it drops an item into
   More and refits - with the displaced view still reachable through the menu.
   `MIN_PRIMARY_ITEMS` remains a preference, not a guarantee.

**`NAV_LABEL_MIN_FONT_PX` is the last lever, and it is the one that decides
glyphs versus items.** This section used to say lowering it "cannot help" - that
was true only while membership was blind to the count and the active icon,
because the row it claimed to afford was never the row the pill drew. With
membership honest, the floor is exactly what the split trades against, and it is
why it is 10 rather than 11: at 11 a 360px popup in Thai with a `99+` count sat
~10px over with nothing left to spend, and the flexbox spread that deficit as
4.38 / 1.08 / 2.98 / 1.89px off the four labels - "half the last letter" on all
four, which is the complaint this rule exists for. At 10 the same row renders four
segments with every label's box equal to its own advance. The loop reaches the
floor only while the row is still over budget, so a row that fits at 11px never
sees it (en and de at 360px without unread are unchanged at 11 / 11.07px).

Measured on the REAL built extension (`bun scripts/nav-shot.ts`, which seeds
unread mail through the same bags `getLogicalEmailMaps` reads), 360px popup, six
locales, with and without a count: **4 segments and zero hidden ink in every one
of the twelve cases**. The count costs a font step rather than a glyph or a
segment - en 11 → 10.25px, de 11.07 → 10.57px, ar → 10px, ja → 10px, th → 10px,
zh unchanged at 13.3px. Never make this trade the other way: the floor may yield
because the pill cannot afford it, but a row is never allowed to shave a glyph or
drop a segment to keep a font size.

**Navigation indicators stay inside the icon's upper-right quarter.**
`NavIconIndicator` renders the dot and count for the floating pill, More menu,
expanded sidebar and icon rail. The indicator's bottom-left corner is the SVG
box's centre (`top: 50%; left: 50%; translateY(-100%)`), including in RTL.
Its entire box stays inside the icon. The count badge is at most half the
icon's width and height; the dot fits the same bounds. No external badge lane
or extra icon margin is needed. The icon anchor must match the SVG size.

**Floating navbar icons shrink with their labels.** Preserve the 18:14 ratio
through `navIconSizePx`: a 14px label has an 18px icon, and a 10px label has
an approximately 13px icon. The primary pill and More menu use the same size
function, including in the width fitter. Dots use the matching 7:14 ratio.

**Count text is always smaller than its destination label.** The shared font
fitter measures the digits in the rendered font and fits them inside the badge,
starting below 80% of the label font and the badge height. Long counts such as
`99+` intentionally become very small to preserve the user-approved exact centre
anchor. Letter spacing is zero. Parent buttons retain the localized unread
accessible name; the visual indicator is decorative.

The standalone label-superscript helpers in `fit-nav-pill.ts` and their visual
preview still measure that separate layout model. They do not position the
production navigation's icon indicators.

**Nothing on the badge path may clip the count.** `.nav-item.has-badge` must never
carry `overflow: clip`: `overflow` rounds its clip at the item's own `border-radius`
(28px, itself scaled down on short items), and the count sits in exactly that
inline-end top corner - so the pill's rim sliced the box's top-right corner (≈4px,
never less than that, and it read as the count coming _through_ the edge instead of
sitting inside it). The label already contains its own ink
(`.nav-label { overflow-x: clip }`), so the item-level clip was never load-bearing.
The lane keeps the badge's box inside the item (`bottomInsetPx` is clamped so the
box can never start above the item's top) - that, not a clip, is what keeps the
count inside the island.

**Every nav geometry number has one home: `navTokenStyle()` or a per-fit var.**
Fixed geometry (item/island radius, icon size, icon→label gap, the badge's box,
the More-menu paddings) is emitted once by `navTokenStyle()` from
`src/utils/ui/nav-layout.ts` onto the island root, and the stylesheet reads only
`var(--nav-*)`; fit-dependent numbers (`--nav-font-size`,
`--nav-item-pad-x(-end)`, `--nav-item-pad-block-start`, `--nav-badge-bottom`,
`--nav-badge-inset`, `--more-menu-pad-block-start`, `--more-menu-pad-x-end`) are
injected per surface per fit. A literal in a `<style>` block is a second copy no
test can compare against the constant it shadows, and a `var()` nobody sets
silently deletes a box - so `tests/unit/utils/ui/nav-layout.test.ts` pins both
directions (every token emitted is read, every var read is emitted or per-fit).
The nav panels in `tests/visual/preview-responsive-button-layout.html` then measure the rendered
result per locale: the count's box-to-segment-rim distance is the row's own side
padding against the tier's 4px floor, the count's box begins on the last letter's
ink end (0px, ±2px for the canvas-vs-layout slack), its bottom is the ink top
(0px), its item may not clip it, no label may paint outside its own button, and
no segment may paint outside the island - a reintroduced clip, a bespoke inset or
a whole-label ink read fails on sight.

**The fit must reserve what the label PAINTS: its letter-spacing, at the font size
it will actually render.** Two independent overrides used to make the fitter
measure a narrower label than the browser painted, and the flexbox took the
difference back by shaving the last letter off EVERY item - 3.31 / 2.88 / 2.11 /
1.50px in the shipped build, which reads as "half the last letter" on all of
them, not as one truncated label:

1. `measureText` ignores CSS `letter-spacing`, and `.nav-label` carries
   `--md-type-label-medium-tracking` (0.03125rem = **0.5px per character**). CSS
   adds it after every character, the last one included, so the correction is
   `n x spacing`, not `(n − 1) x`. Both fitters therefore apply it through the one
   pure helper `advanceWithTrackingPx`: `createLabelMetrics` for the pill and
   `fitLabelFontSize` (the More menu's own fitter, whose labels are `.nav-label`
   too) via its `letterSpacingPx` option. `resolveLabelTrackingPx` reads it from a
   live label when one has painted and otherwise from the design token - the first
   fit and the membership probe both run before a label exists, and a first
   measurement at zero tracking is a measurement that cuts every last letter.
2. The global strip rule in `src/styles.css` pins `.nav-label` to
   `--md-type-label-medium-size` (12px). `BottomNavBar.svelte`'s `.nav-label` therefore
   sets `font-size: var(--nav-font-size)` explicitly: a row the fitter sized at
   11px was painting 12px, ~8% wider than reserved. **A fitted size that the
   stylesheet overrides is not fitted at all.**

The harness can see both, because its panels carry the same token and render the
real `.nav-label` rule - but only once they measure after `document.fonts.ready`:
the fit is a canvas read of the label font, so a panel built a frame early fits
against a fallback and freezes that verdict for the life of the page. That is the
same reason the app's own fitter re-measures by frame until the active item stops
moving.

**Truncation is measured as HIDDEN INK, never as `scrollWidth − clientWidth`.**
Both of those are integer-rounded DOM properties, so a label whose advance width
is 43.74px reports `44 − 43` - "1px truncated" - while its ink sits 0.39px past a
box with 10px of button padding around it and nothing is hidden at all. That made
the verdict depend on whether a label's width happened to have a fractional part,
which is DPR- and font-dependent, so the same fit PASSED in the CLI's headless
Chromium and FAILED in the app's webview - the harness disagreeing with itself
about identical numbers. `hiddenInkPx()` compares the label's layout ink against
its own clip box instead, with 1px of slack for the glyph side bearing that
legitimately paints outside the advance box (0.25-0.73px measured in the shipped
faces, and `text-overflow: clip` means there is no ellipsis case where the ink
fits while text is hidden). It is not toothless: the pathological th @320px /
99+ row still reports its 6.5 / 2.1 / 7.6 / 3.6px of hidden text in both
environments, and the panel passes only because the fit already declares itself
`OVER BUDGET` for that row - the responsive fitting's own answer for it is fewer items.

**The preview harness runs the real modules, and its bundle is generated.**
`tests/visual/preview-responsive-button-layout-entry.ts` is the page's only import surface;
`bun run generate-responsive-button-layout-module` bundles it (plus the `nav.*` strings extracted
from `src/locales/*.json`) into the committed
`tests/visual/preview-responsive-button-layout-module.js`, and `bun run check-responsive-button-layout-module`
(part of `bun run audit`) fails when that artifact is stale. It used to be a
hand-committed bundle nobody regenerated - for as long as nobody did, the harness
verified a SNAPSHOT of the responsive fitting instead of the responsive fitting. The page's own CSS
mirrors only STRUCTURE (no geometry numbers): a `<button>` there needs
`font: inherit` exactly like Tailwind's preflight gives the app, or the harness
measures a face the row does not paint and reports 1-2px of clipping in a row
the fit promised would fit.

**When the harness and the app still disagree, shoot the REAL extension.**
`bun scripts/nav-shot.ts [width] [height] [lang]` loads `.output/chrome-mv3` in
headed Chromium, seeds the demo state, opens the popup, and reports per item: the
label's painted ink vs its box (`hiddenInkPx`), the ink vs the ITEM box, the
fit's inputs (font, padding, the reserve), the footer's own overflow past the
viewport, AND the same probe for the More menu (hover opens it through the app's
own handler). It writes `.nav-shot/nav-<w>-<lang>.png` (navbar), `popup-*.png`
and a self-contained `.nav-shot/index.html` at 2× pixelated - geometry numbers can
look perfect while the paint is wrong, so the deliverable is something to look at.
`.nav-shot/` is gitignored dev output.

Two traps that cost a real debugging detour here: `popup/index.html` pins
`<meta name="viewport" content="width=360">`, so the DOCUMENT lays out at 360
whatever window size you ask for (`docScrollWidth` stays 360) - an element
screenshot of the fixed `.footer-float` then runs past the emulated viewport and
captures a **black band**, and a `width` argument below 360 is not a narrow-shell
test at all. Real narrow shells (320/344px group widths, wide locales, `99+`
counts) are the harness nav panels' job, where the group width is an input rather
than a viewport.

### Naming guidance

- Use **extension popup** for the toolbar-opened 360 × 600 surface.
- Use **centered dialog** or **modal** for the centered in-app overlay.
- Use **bottom sheet** for the bottom-aligned overlay.
- Use **drawer** for the Mailbox address selector when referring to that feature, and specify “dialog presentation” or “bottom-sheet presentation” if the distinction matters.

## Material Design 3 guidance

### Scope: use MD3 principles without replacing established product patterns

This extension uses Material Design 3 foundations and color tokens alongside its own interaction patterns. Treat MD3 as the design system for visual hierarchy, component behavior, accessibility, and responsive construction; do not force every screen into a stock MD3 component when the established product pattern serves the user better. In particular, preserve the current tab design unless a separate product decision approves changing it. When adapting a pattern, keep its purpose and accessibility behavior clear and consistent.

### Color and theme

- Use the project’s semantic theme tokens for surfaces, text, outlines, and actions. Do not hardcode hex colors or pair a foreground token with an unrelated background token.
- Pair container/background roles with their corresponding “on” role (for example, `primary` with `on-primary`, or `secondary-container` with `on-secondary-container`). Use primary for the main action or selected state, secondary for lower-emphasis actions, and error roles for destructive/error states.
- Use surface and surface-container roles to establish hierarchy. Avoid using outline-variant as the main boundary for large multi-part cards; prefer the appropriate surface contrast and outline role.
- Check contrast in light and dark themes, including selected, disabled, hover, focus, and error states. Do not use color alone to communicate status; include a label, icon, shape, or other perceivable cue.
- Keep the same semantic role consistent across Popup, Sidepanel, and App, even when a surface needs a denser layout.

### Typography and content

- Use the project’s typography tokens and component classes to form a clear hierarchy: display/headline for rare prominent content, title for section and dialog headings, body for readable passages, and label for controls and compact metadata.
- Dialog headings use `dialog-heading`: Title Medium (16/24, weight 500) in compact dialogs and Title Large (22/28, weight 400) in roomy dialogs. Supporting text stays Body Medium (14/20), field labels stay 14/20, and metadata stays 12/16. `dialog-header` owns the 8px/12px heading-to-description gap. These are explicit product adaptations of M3 type roles. Do not reduce touch targets, body text or responsive button sizes to fit. A long translated title may wrap; let the body scroll. See the measured profiles above for padding and gaps.
- Dropdown field labels and menu items use `text-sm` (14px/20px). Selected values use the same size by default; the explicit `xs` dropdown size may use `text-xs` (12px/16px) for its compact trigger. Secondary hints and counts may also use `text-xs`. Reserve `text-label-sm` (11px) for short badges; never use it for a form label or menu action. Keep the same hierarchy in custom menus and standalone dialogs.
- Keep long-form and frequently read content comfortable to scan. Use tabular numerals for values that update or must align, such as counts and times, when the existing typography utilities support it.
- Let localized text determine layout. Test long translations, right-to-left layout, and text scaling; do not rely on English label length or truncate before the responsive component’s documented limits.
- Use concise labels that describe the action or state. Give icon-only controls localized accessible names and a visible tooltip where the control’s meaning is not obvious.

### Shape, surfaces, and hierarchy

- Reuse the shared components and the project’s established shape tokens/classes. Choose shape by component role: controls in the same family should share a consistent shape, while cards, menus, dialogs, and pills should remain visually distinguishable by hierarchy.
- Use elevation and overlays sparingly to communicate layering. Prefer the shared portal and layer tokens for menus, dialogs, and toasts; do not invent local z-index values or use shadow as the only separation cue.
- Keep related controls grouped with intentional, consistent spacing. In action rows, the responsive-button rules in the section above define the exact tier dimensions and fitting behavior.

### Components and interaction states

- Prefer an existing shared component over a one-off control. Match a component’s behavior as well as its appearance; a styled `div` is not a substitute for a button when the control performs an action.
- Every interactive component needs clear default, hover, pressed, focus-visible, disabled, loading, and selected states as applicable. State changes must be visible and must not rely on color alone.
- Use buttons for actions and links for navigation. Avoid nested interactive elements, preserve keyboard operation, and keep focus visible. Icon-only buttons need localized `aria-label`/title text; decorative icons should be hidden from assistive technology.
- Keep hit areas comfortable for the actual surface and input method. When a compact extension surface forces denser controls, retain a clear focus indicator and provide a larger surrounding target where practical.
- Destructive actions must be visually identifiable and follow the project’s confirmation/undo conventions. Do not make destructive actions the default or visually dominant choice without a product reason.
- Dialogs must identify their purpose, keep focus within the active modal interaction, provide a clear close/cancel path, and avoid placing essential actions outside the visible area. Menus and dialogs must use the shared overlay and portal rules in `AGENTS.md`.

### Navigation and adaptive layout

- Choose layout from the measured extension surface, not assumptions about device type. Use the established Popup, Sidepanel, and App breakpoints and split-view behavior documented above.
- Preserve the user’s context during navigation, resizing, and switching entrypoints. Keep primary navigation distinct from page actions and selection actions.
- Keep the established tab interaction and visual design. MD3 guidance informs their state clarity, focus behavior, contrast, and touch/keyboard accessibility; it does not require replacing them with a different tab style.
- At narrow widths, keep essential actions reachable and avoid horizontal overflow, clipped controls, or labels hidden behind adjacent controls. At wider widths, use additional space to clarify hierarchy and show useful details rather than merely enlarging every control.

### Motion

- Use motion to explain a state change, preserve spatial continuity, or show feedback. Keep utility actions quick and restrained; reserve more expressive motion for meaningful transitions.
- Do not animate every state or add motion that delays an action. Keep animation properties from creating persistent stacking contexts, and respect `prefers-reduced-motion`.
- Use the shared motion utilities and established durations/easing when available. For layout changes, verify the settled state and ensure the control remains usable during and after the transition.

### Review checklist

Before finishing a UI change, review it in the affected Popup, Sidepanel, and App contexts and in light/dark themes. Check narrow and wide widths, keyboard navigation and focus, screen-reader names/status, long localized strings, and RTL direction where relevant. Confirm all visible text follows the localization rules in `AGENTS.md`, and inspect the live component at its actual rendered size instead of judging only its source classes.

### Material Design references

These official Material 3 references inform the guidance above:

- [Material Design 3 foundations](https://m3.material.io/foundations/)
- [Color system and role pairings](https://m3.material.io/styles/color/the-color-system)
- [Applying typography](https://m3.material.io/styles/typography/applying-type)
- [Motion](https://m3.material.io/styles/motion)
- [Canonical adaptive layout examples](https://m3.material.io/foundations/layout/canonical-examples/overview)
- [App bars](https://m3.material.io/components/app-bars/)
## Layout source map

These files own the current behavior summarized above:

- Entry surfaces: `src/entrypoints/popup/Popup.svelte`, `src/entrypoints/sidepanel/Sidepanel.svelte`, `src/entrypoints/app/App.svelte`
- Shared shell and surface switching: `src/ui/blocks/layout/AppLayout.svelte`, `src/ui/blocks/layout/AppShell.svelte`
- Width thresholds: `src/utils/ui/breakpoints.ts`, `src/ui/blocks/layout/use-layout-measurement.svelte.ts`
- Sidebar and compact navigation: `src/ui/blocks/layout/SidebarNav.svelte`, `src/ui/blocks/layout/BottomNavBar.svelte`, `src/ui/blocks/layout/FloatingFooter.svelte`, `src/utils/ui/nav-layout.ts`
- Split layouts: `src/ui/blocks/layout/SplitViewShell.svelte`, `MailboxSplitView.svelte`, `AddressesSplitView.svelte`, `AutofillSplitView.svelte`, `SettingsSplitView.svelte`
- Overlay primitives: `src/ui/components/composites/ModalDialog.svelte`, `src/ui/components/composites/BottomSheet.svelte`
- Menu surface and menu button: `src/ui/components/primitives/Dropdown.svelte`, `src/ui/components/composites/MenuList.svelte`, `src/styles.css` (`.menu-list-item`)
- Account selector presentation: `src/ui/blocks/addresses/AddressSelectorDrawer.svelte`. The live/inactive tabs sit above search, and the selector card uses an 8px inline inset. Horizontal wheel or trackpad gestures on the address pill move between addresses in the same lifecycle group.
- Preference control: `src/ui/views/SettingsView.svelte`

When a layout is intentionally changed, update this map in the same change so it stays useful as a shared reference.
