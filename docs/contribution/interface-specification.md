# Interface Specification

This document describes the interface that is implemented in the extension. It is a contributor reference for the visible contents and behavior of each page and dialog. It does not describe planned features.

## How to read the hierarchy

- **B1, B2…** identify page or dialog content blocks in reading order. Blocks usually stack vertically; floating/anchored controls are described by their position instead of being forced into a row.
- **C1, C2…** identify side-by-side columns in a block, in visible order (left to right in LTR, right to left in RTL).
- **R1, R2…** identify rows stacked vertically, from top to bottom.
- Combine identifiers in this order: block, row, then column. **B1R2** is the second row in the first block; **B1R1C2** is the second column in the first row of the first block. Side-by-side items share a row number, such as **B1R1C1** and **B1R1C2**.
- Dialogs and pages are separate named surfaces. Each dialog is named by its visible title and documented in the separate dialog inventory. Its own blocks and rows start again at B1.
- For horizontal groups, identify the columns in visible sequence; for vertical groups, identify the rows top-to-bottom. Responsive groups may wrap, so state the wrapping behavior instead of implying a fixed column count.
- List controls and grouped buttons in their visible sequence (left-to-right in LTR, right-to-left in RTL, or top-to-bottom for a vertical group).
- Child bullets describe the controls and behavior at that position.
- Dialogs are documented separately from their parent page and grouped by where users open them.
- A component that changes from a centered dialog to a bottom sheet is still the same dialog; the setting changes its presentation.

The descriptions below follow the Svelte templates and their callers. View and tab identifiers are implementation names; the labels shown to users are localized.

## Shared app shell

### Popup, Sidepanel, and App surfaces

- **B1 - Navigation:** compact layouts use the floating navbar; wider Sidepanel/App layouts use the sidebar or collapsed rail. Navigation items and overflow follow the shared navigation layout.
- **B2 - Page header:** compact layouts can show the current page title, More menu, back action, theme, and expand controls as applicable.
- **B3 - Current page:** the active view occupies the main content region. Wide layouts can place list and detail content in side-by-side split panes.
- **Contextual FAB:** positioned independently of the page-content blocks and selected for the current page or active tab. FABs are described at the end of their page sections, not numbered as content blocks.
- **B5 - Selection strip:** when a selectable list has a selection, its bulk-action strip replaces the compact floating navbar. Its actions apply to the selected set.
- **B6 - Shared overlays:** dialogs, the command palette, keyboard-shortcuts sheet, and Product Tour are mounted by the app shell when active.

The toolbar on Message Detail and Address Detail is page content; those detail pages do not show the compact floating navbar. Activity shows both the floating navbar and its page toolbar. Other page-level toolbar buttons are described with their page below.

## Main and contextual pages

Several older route names open an existing page with a tab selected; they are not separate content designs:

- `loginInfo` opens Autofill → Credentials.
- `identities` opens Autofill → Profiles.
- `tagManagement`, `labelManagement`, and `filtersManagement` open Organize → Tags, Labels, and Saved Searches.
- `analytics` is the Activity page.
- `mailView` and `addressView` are contextual detail pages.

These mappings are implemented in `SecondaryViews.svelte` and `AppShell.svelte`.

### Mailbox (`mailbox`)

- **B1 - Address panel:** the selected disposable address and its lifecycle controls.
  - **B1R1C1 - Address control:** the pill-shaped progress/status display contains previous/next controls, address, and additional-address count where applicable. Clicking opens the selector; double-clicking copies the address. A supported multi-domain provider can expose a domain control.
  - **B1R1C2 - Notification control:** the bell sits beside the address pill. Click toggles notifications; its context/hold interaction opens snooze choices, including a custom duration; an active snooze can be cleared.
  - **B1R2 - Address action row:** horizontal button columns in visible order: **B1R2C1** Copy, **B1R2C2** QR, **B1R2C3** Archive/Unarchive, **B1R2C4** Delete/Restore, subject to the address state.
  - **B1R3C1 - Auto-renew:** appears only for eligible providers/addresses.
  - **B1R3C2 - Tag:** the tag pill opens tag assignment and sits beside Auto-renew when both are available.
  - **Panel overlay - Pin/reveal control:** anchored at the panel’s lower-right; keeps action/settings rows visible or reveals them on hover. Focusing search or entering message selection hides those rows.
- **B2 - Mail controls:**
  - **B2R1C1 - Search:** the flexible search field searches messages and accepts supported search shortcuts. Query chips can be removed; shortcut help and voice input appear when available and enabled.
  - **B2R1C2 - Filter:** a separate icon button applies structured mailbox criteria.
  - **B2R1C3 - Layout:** changes visible message metadata/list behavior.
  - **B2R1C4 - Refresh:** fetches mailbox messages. Search, Filter, Layout, and Refresh occupy the same horizontal toolbar row in that visual order.
  - **B2R2 - Focused-search chips:** when search is focused, filter chips flow and wrap in a row below the toolbar; the regular Filter, Layout, and Refresh columns are hidden.
- **B3 - Message scope:** mailbox folder tabs and labels form horizontal tab/filter groups; wide layouts may expose these controls through the sidebar. Their columns follow visible tab order and can scroll or overflow when needed.
- **B4 - Message list:** rows show message content and available indicators such as unread, OTP, attachments, labels, star, and thread grouping. Selecting messages exposes bulk actions; opening a row shows Message Detail or the wide-layout detail pane.
- **B5 - Context strips:** OTP, verification/magic-link, and renewal strips appear when their corresponding message/address state applies. Their controls act on the related code, link, or renewal operation.

**FAB:** creates an address; the action is also available from the address panel and Address Selector.

### Addresses (`addresses`)

- **B1 - Lifecycle tabs:** **B1R1C1** Live and **B1R1C2** Inactive form two side-by-side columns, each showing its count; they accept drag-and-drop to move addresses between lifecycle groups.
- **B2 - Search and filters:** one horizontal row: **B2R1C1** address/tag search with shortcuts; **B2R1C2** the separate filter button. The filter menu provides date-range and other address-list criteria, a clear-filters action, and an active-filter indicator.
- **B3 - Address list:** address cards are vertically stacked list rows (**B3R1**, **B3R2**, …). In each row, **B3R1C1** is the selection/avatar control and **B3R1C2** is the flexible address information area; the same column order repeats on each following row. Within the information area, address/tags/status appear above sender/provider/expiry. Empty and loading states replace the rows when needed; opening an address row shows Address Detail.
- **B4 - Selection strip:** selecting one or more rows exposes a horizontal action group. Its available columns follow the visible order: select all, archive/unarchive, delete, export, mark read/unread, and tag; availability varies with selection state.
- **B5 - List menus:** row overflow menus expose address-specific actions; the filter menu is a temporary in-page menu, not a dialog.

**FAB:** creates an address.

### Address Detail (`addressView`)

This is a contextual page opened for one address from Addresses or a related link. In compact layout it has a page toolbar and no floating navbar.

- **B1 - Address identity row:** side-by-side columns in visual order: **B1R1C1** avatar and address with the supported domain-change menu; **B1R1C2** QR button; **B1R1C3** copy button.
- **B2 - Lifecycle notice:** a horizontal status row: **B2R1C1** status icon and expiry/renewal-failure message; **B2R1C2** Renew action when supported and applicable.
- **B3 - Address settings row:** wrapping horizontal columns in visible order: **B3R1C1** provider/instance, **B3R1C2** open-provider action when available, **B3R1C3** Auto-renew when supported, and **B3R1C4** tag pill. Columns can wrap when narrow or when a conditional action is absent.
- **B4 - Usage and history cards:** cards stack vertically: **B4R1** lifecycle history, **B4R2** delivery trace (last check, last received message, last failed check with its reason, and whether a verification code is awaited, plus a refresh action), **B4R3** sender activity, and **B4R4** saved-login/site usage and identity links. Expanded usage lists add vertically stacked site rows within the usage card; each row places the site icon before the site/login details, repeating that column order for subsequent rows. A site with saved logins opens Credentials filtered to that site.
- **B5 - Mailbox controls:** search controls are above a vertically stacked message list. Messages appear as **B5R1**, **B5R2**, … and show applicable unread, OTP, attachment, label, and thread information.
- **B6 - Bottom toolbar:** one horizontal action row. Its columns follow the visible order: **B6R1C1** Mark all read, **B6R1C2** Mark all unread, **B6R1C3** Archive/Unarchive, **B6R1C4** Delete, **B6R1C5** Refresh, **B6R1C6** Export. Conditional actions disappear when unavailable; the toolbar remains the page action surface instead of the floating navbar.

### Message Detail (`mailView`)

This is a contextual message page opened from the Mailbox list. In compact layout it has a page toolbar and no floating navbar.

- **B1 - Message heading row:** **B1R1C1** subject takes the flexible column; **B1R1C2** star control stays at the trailing edge.
- **B2 - Sender and time:** in **B2R1C1** sender identity/address and **B2R1C2** received time share one row; sender/subject can be copied through their supported gestures.
- **B3 - Message signals:** OTP, detected-link, magic-link, labels, and Add label occupy a wrapping group in rendered order. They fill **B3R1C1**, **B3R1C2**, and later columns before wrapping to **B3R2C1**; Add label follows existing labels, and local/offline status follows the user-facing verification and label signals.
- **B4 - Verification and message content:** vertically stacked rows for expandable verification details, attachments when present, and sanitized/rendered message body. Expanded OTP and magic-link strips each place their details before their action columns; magic-link actions appear Open then Copy.
- **B5 - Bottom toolbar:** one horizontal action row with columns in visible order: **B5R1C1** Archive, **B5R1C2** Delete, **B5R1C3** Download, **B5R1C4** Print, **B5R1C5** Forward, **B5R1C6** Mark unread, **B5R1C7** Create rule. Responsive layout may compact the columns; unavailable actions are omitted.

### Autofill (`autofill`)

- **B1 - Autofill tabs:** **B1R1C1** Profiles, **B1R1C2** Credentials, and **B1R1C3** Sites are horizontal tab columns, with counts where provided. The current tab is also supplied to the wide sidebar.
- **B2 - Tab content:**
  - **Profiles:** identity list/search and identity editor. Identity cards form vertical rows; identity editing is an in-view or split-pane editor depending on layout, rather than a generic ModalDialog.
  - **Credentials:** vault state and search/filter controls precede website-grouped credential rows. Each website group expands to its saved-login rows and health/status information. Selecting a site can filter this list to that website.
  - **Sites:** site-centric list of saved-login and associated identity/address information; opening a credential routes to Credentials with the site filter applied.
- **B3 - Disabled state:** when autofill is disabled, the hub shows an explanation and an Enable action instead of the tabs/content.

**FAB:** Profiles opens identity creation; Credentials opens/focuses the saved-login flow; Sites routes to Credentials. Selecting a site card opens Credentials with that site filter applied.

### Organize (`organize`)

- **B1 - Organize tabs:** **B1R1C1** Tags, **B1R1C2** Labels, and **B1R1C3** Saved Searches/Filters are horizontal tab columns, each with a count.
- **B2 - Active tab description:** short explanatory text for the selected organization type.
- **B3 - Tab content:**
  - **Tags:** tag cards/chips show usage in a responsive card grid; the grid columns follow the rendered layout. Selecting a tag opens its editor. The editor manages name, color, and associated addresses. Existing spelling/color variants can be merged or unified.
  - **Labels:** label entries are vertically stacked rows showing name, color, and use/count information; create and rename controls manage their appearance.
  - **Filters:** saved-search entries are vertically stacked rows showing criteria summaries and supporting apply, rename/edit, and delete.

**FAB:** creates a tag, label, or saved filter according to the active tab.

### Automation (`automation`)

- **B1 - Rule tabs:** **B1R1C1** Mailbox Rules and **B1R1C2** Site Rules are horizontal tab columns, each with a count.
- **B2 - Search:** filters the current tab’s rules by sender, domain, or label and shows matching/total counts. A shortcut hint appears with the search control.
- **B3 - Rule list:** rules are vertically stacked in priority order. Each row summarizes its conditions/actions and places its available controls in the row’s trailing action group.
  - **Mailbox Rules:** priority guidance, collapse/expand, clear-all, and per-rule move, edit, duplicate, and delete actions.
  - **Site Rules:** site/domain rules with collapse/expand and per-rule edit, duplicate, and delete actions; rows summarize the matching website and configured identity/provider behavior.

**FAB:** opens the add-rule dialog for the active tab.

### Activity (`analytics`)

Activity is a contextual page with both the floating navbar and its page toolbar. Its contents are a vertically scrolling dashboard.

- **B1 - Page heading and toolbar:** at wider widths, **B1R1C1** contains the title/subtitle and **B1R1C2** contains the action group. Inside that action group, Export Analytics precedes Reset Activity. At compact widths, the heading occupies **B1R1** and the full-width action group follows at **B1R2**.
- **B2 - Section navigation:** scroll-spy links to Visual, Performance, Storage, and Recent Activity occupy one horizontal row when width allows; columns follow that order. At compact widths, the links may scroll or wrap while preserving their reading order.
- **B3 - Visual section:** summary totals, page-visit and dialog-visit counts (including zero visits), and analytics charts such as address/mail/OTP and lifecycle trends. The six totals form a responsive grid. Below 560px: **B3R1C1** time saved, **B3R1C2** addresses; **B3R2C1** emails, **B3R2C2** OTPs; **B3R3C1** extension opens, **B3R3C2** emails read. At 560px and wider, the grid has three columns: time saved, addresses, emails in R1; OTPs, extension opens, emails read in R2. Visit cards are stacked as Page Visits then Dialog Visits on compact widths, and sit side by side in that order from the medium container breakpoint.
- **B4 - Performance section:** storage/runtime performance measurements and related charts/metrics are arranged in responsive cards. Cards fill **B4R1C1**, then **B4R2C1** in the default one-column layout; where the two-column grid is active, they fill **B4R1C1**, **B4R1C2**, then continue on the next row. Within each chart card, its heading precedes its chart/details rows.
- **B5 - Storage section:** storage usage and category breakdown/trend information are arranged in vertically stacked content rows; any side-by-side cards follow their rendered column order within each row.
- **B6 - Recent Activity feed:** recorded events form vertically stacked rows (**B6R1**, **B6R2**, …), each with event-specific details and available copy/open actions.

**FAB:** refreshes Activity data. Activity keeps the floating navbar; its Export/Reset toolbar is at the top of the page.

### Settings (`settings`)

- **B1 - Search:** searches setting names/descriptions and can jump to a matching setting.
- **B2 - Section navigation:** General, Appearance, Mail, Notifications, Autofill, Input & Navigation, Search, Developer, Diagnostics, and Data.
- **B3 - Settings sections:** sections stack in reading order on narrow panes. In wider panes, section cards fill rows left-to-right in LTR (right-to-left in RTL), using as many columns as fit (minimum card width 320px); the sequence continues on the next row. Each section heading spans its own card, and setting rows within that section stack top-to-bottom.
  - **General:** language and general extension preferences.
  - **Appearance:** theme and accent, global/per-page zoom, address accent, contrast, dialog/bottom-sheet presentation, density, and sidebar position.
  - **Mail:** provider and mailbox behavior, expiry handling, OTP detection, AI detection options, and message rendering/retention options.
  - **Notifications:** toast/desktop notification behavior, sounds, and test notification controls.
  - **Autofill:** default identity, login ordering, autofill enablement, site/privacy behavior, and vault protection.
  - **Input & Navigation:** gestures, marquee selection, toolbar/navigation configuration, and keyboard shortcuts link.
  - **Search:** search history, shortcut affordances, and voice-search options.
  - **Developer:** developer options, logging, and demo mode when enabled.
  - **Diagnostics:** browser/API and extension diagnostics.
  - **Data:** backup import/export, storage snapshot/performance links, and destructive reset controls.
- **B4 - Contextual settings pages:** these are separate destinations, not rows in the Settings page.
  - **Mail Provider:** provider selection and instance/domain settings; provider configuration and default-domain dialogs are listed below.
  - **Keyboard Shortcuts:** shortcut rows grouped by action; each row shows the current binding and edit/reset controls. Recording a binding temporarily replaces the row controls with the recording state.
  - **Constants:** searchable developer constants grouped into sections, with per-value controls and a reset confirmation.
  - **Diagnostics:** browser/extension environment, API and permission checks, storage/runtime health, and diagnostic actions, grouped into expandable sections.
  - **Storage Performance:** storage usage and performance/retention details, plus supported cleanup and configuration actions.
  - **Address Accent Colors:** explanatory intro followed by addresses and their individual accent-color controls.
  - **Internal Settings subpages:** Toolbar Buttons configures visible toolbar actions; HTML Rendering configures message rendering; Navbar Order rearranges navigation items; Page Zoom controls global zoom and per-page zoom values. Each has a page header/back action and its own settings content.
  - Routed views are dispatched by `SecondaryViews.svelte`; internal subpages are selected inside `SettingsView.svelte`.

### About (`about`)

- **B1 - About introduction:** product name, version, installation type when known, and product description occupy vertically stacked rows in that order. When both are shown, version and installation badges share a row in that column order and wrap if needed.
- **B2 - Project actions:** action buttons are arranged in three horizontal rows, each with two columns in visible order: **B2R1C1** GitHub, **B2R1C2** Store; **B2R2C1** Product Tour, **B2R2C2** Report Issue; **B2R3C1** Keyboard Shortcuts, **B2R3C2** Documentation. Unavailable actions may be omitted or shown disabled.
- **B3 - FAQ:** Expand All/Collapse All shares the FAQ heading row at its trailing column. Question cards then fill a responsive grid row-by-row, with one, two, or three columns chosen to fit localized labels; columns follow reading order.
- **B4 - Contributors:** contributor chips fill each row in visible order and wrap onto the next row when needed.

**FAB:** the Back action returns to the view that was open before About. Product Tour and keyboard shortcuts are opened by the B2 page actions.

### Developer Playground (`playground`)

- **B1 - Page header:** Back control, Playground title, and subtitle share one row in that visible order.
- **B2 - Local fixture instructions:** shows the command to serve the sample pages and a copy-command action; the command occupies the flexible column and Copy stays alongside it.
- **B3 - Fixture cards:** each card describes a sample form and opens its local fixture page. Cards fill the responsive grid row-by-row; columns follow the rendered reading order and continue on the next row.
- **B4 - Checklist:** a short reminder of the checks to perform. This registered QA route is not a regular main-navigation item.

### Onboarding

Onboarding is a first-run page/shell with two sequential steps, not a standalone dialog.

- **B1 - Welcome step:** product introduction and feature highlights.
  - **B1R1C1:** Import Backup opens the restore flow.
  - **B1R1C2:** Continue advances to provider selection; these actions share one horizontal row.
- **B2 - Provider selection step:** provider comparison table and provider cards show supported capabilities and health/ping information.
  - **B2R1:** provider choices are stacked address rows; selecting one highlights it and shows its details.
  - **B2R2C1:** Back returns to the welcome step; **B2R2C2** Create First Address starts creation and shows progress/error state. These buttons share one horizontal row.
- **B3 - Completion:** successful first-address creation leaves the onboarding shell and enters the extension; the Product Tour can then be started.

## Dialogs and modals

Pages and dialogs are separate surfaces. Each dialog is named by its visible purpose; its internal positions restart at B1. A stacked dialog is listed under the page flow that opens it and called out where it stacks.

### Mailbox

- **Address Selector:** opened from Mailbox B1R1C1. **B1R1:** title and close; **B1R2:** address/tag search; **B1R3:** Live and Inactive tab columns (**B1R3C1**, **B1R3C2**) with counts; **B1R4:** Inactive filters (All, Archived, Deleted, Expired) and collapsible Available/Unavailable lists; **B1R5:** address rows; **B1R6:** quick-action columns in visible order: **B1R6C1** Archive, **B1R6C2** Delete, **B1R6C3** Add tag, **B1R6C4** Auto-renew. Uses the configured dialog or bottom-sheet presentation.
- **Create Address:** opened by the Mailbox address-creation action, address-panel create action, or Address Selector create action. The choices are vertically stacked: **B1R1** Random, then **B1R2** Custom when supported. Within the Custom choice, username, @, and domain occupy one row in that order. Random may reveal a preferred-domain selector on a later row below its choice. The footer is a horizontal row with Cancel then Create; its row position follows the optional form content.
- **QR:** opened by the address QR action. **B1R1:** scannable QR image; **B1R2:** selected address; **B1R3C1:** Download; **B1R3C2:** Copy Image.
- **Tag:** opened from the address settings row or stacked above Address Selector after Add tag. **B1R1:** selected custom-tag chips, when any; **B1R2C1:** new-tag input; **B1R2C2:** Add button; **B1R3:** horizontally scrolling color swatches; **B1R4:** tag preview; **B1R5:** existing tags in a wrapping list; footer buttons are **B1R6C1** Cancel and **B1R6C2** Save. Manage opens Organize → Tags.
- **Hide action-row hint:** explains how to reveal hidden address actions and offers the related hide-hint choice.
- **Message Labels:** opened from message selection or a message-row/detail action. **B1R1:** label input and existing-label choices; **B1R2:** color choice; horizontal footer columns **B1R3C1** Cancel and **B1R3C2** Save. Applies to one or multiple selected messages.
- **Confirmation:** shared confirmation for destructive or bulk operations such as clearing OTPs or deleting addresses/messages. **B1R1:** caller-provided title, message, and optional note; an optional secondary action appears as a full-width row beneath the message. Footer columns are **B1R2C1** Cancel then **B1R2C2** Confirm.

### Addresses

- **Unarchive Before Renewal:** explains that an archived address must be restored before renewal. **B1R1:** explanation; footer columns **B1R2C1** Cancel and **B1R2C2** Continue.
- **Move Between Live and Inactive:** **B1R1:** address and move direction; **B1R2C1** applicable lifecycle action followed by **B1R2C2** Cancel.
- **Shared Create Address, QR, Tag, Export, and Delete Confirmation:** opened from the Addresses page create action, address rows, selection strip, or toolbar as applicable; see the named dialog descriptions under Mailbox or Address Detail.

### Address Detail

- **QR:** opened from the address identity block; **B1R1** contains the QR image, **B1R2** the address, and **B1R3C1** Download followed by **B1R3C2** Copy Image.
- **Tag:** opened from address settings; provides tag selection/creation/color controls and a horizontal footer row with Cancel then Save columns. Manage opens Organize → Tags.
- **Export Wizard:** exports messages for the current address. **B1R1:** address/export context; **B1R2:** JSON, EML, or MBOX choices in visible columns; **B1R3:** progress, completion, or error/retry state; **B1R4:** footer varies by state: columns Cancel then Export; Close then Retry; or the single Done action.
- **Delete Confirmation:** opened from the address toolbar and identifies the address before removal.
- **Lifecycle Confirmation:** shared confirmation for address lifecycle actions when confirmation is required.

### Message Detail

- **Links in Message:** **B1R1:** detected links with host, label, and URL; **B1R2:** per-link open/copy actions and Copy all.
- **Message Labels:** edits labels and label color for the current message, followed by a horizontal footer row with Cancel then Save in that column order.
- **Download Format:** offers EML, Markdown, and PDF/print choices across a row in that order when the available width supports them; choosing one starts that output.
- **Confirmation:** shared confirmation for actions that require it.

### Autofill

- **Identity Editor:** opened by the Profiles create action or a profile row. Edits identity fields with save/cancel controls; on wide layouts it may appear in the split editor. Unsaved changes trigger the discard confirmation.
- **Identity Discard/Delete Confirmation:** confirms leaving with unsaved identity changes or deleting the selected identity.
- **Credential Deletion Confirmation:** opened from a saved-login action and identifies the credential/site before deletion.
- **CSV Export Confirmation:** confirms saved-login export before starting it.

### Organize

- **Create/Edit Tag:** **B1R1:** tag name and color controls; **B1R2:** associated-address selection; horizontal footer columns Cancel then Save.
- **Assign Addresses:** chooses addresses to receive a newly created tag.
- **Create Label:** vertically arranged label-name and color controls, followed by a horizontal footer row with Cancel then Save columns.
- **Rename Label:** vertically arranged existing-label name and color controls, followed by a horizontal footer row with Cancel then Save columns.
- **Edit Saved Search:** saved-search name and criteria occupy vertically stacked rows, followed by a horizontal footer row with Cancel then Save columns.
- **Name Saved Search:** names a newly saved filter, with its confirmation actions in a horizontal footer row.
- **Merge/Unify/Delete Confirmation:** explains the selected tag spelling/color change or identifies the item being deleted; uses the shared confirmation layout.

### Automation

- **Create/Edit Mailbox Rule:** incoming-mail match criteria and actions such as label/archive behavior occupy form rows; edit mode pre-fills the rule. Footer actions use a horizontal row with Cancel then Save columns.
- **Create/Edit Site Rule:** website matching and identity/provider behavior, with supported archive settings, occupy form rows; edit mode pre-fills the rule. Footer actions use a horizontal row with Cancel then Save columns.
- **Delete/Clear Rules Confirmation:** identifies one rule or the count/scope of a bulk clear before removal.

### Activity

- **Reset Activity Confirmation:** **B1R1:** explains that activity data will be cleared; footer columns **B1R2C1** Cancel and **B1R2C2** Reset.

### Settings

- **Confirm:** confirms reset, hard reset, or another destructive preference action; the caller supplies content and labels.
- **Master Password:** sets/changes password protection, switches from biometric/PIN protection to a password, or rotates the vault key. **B1R1:** operation-specific current/new password or verification fields; **B1R2:** validation/status; **B1R3:** operation-specific actions. Saved Credentials also has an in-page locked-vault unlock state.
- **Import Backup:** **B1R1:** three-step progress (file, choose, confirm); **B1R2:** choose/drop backup file or paste data; **B1R3:** preview and data-category choices; **B1R4:** confirm restore, then completion or reauthentication actions. A paste-data prompt is available within this flow.
- **Export Backup:** **B1R1:** select/clear data categories; **B1R2:** category counts and export preview; **B1R3:** progress, completion, or error state; **B1R4:** state-dependent Cancel/Export, Retry/Close, or Done actions.
- **WebDAV Settings:** endpoint, authentication, and backup/sync options occupy form rows; the footer places Cancel before Save in one horizontal row.
- **Mail Provider JSON Editor:** provider configuration occupies the editor area; the footer places Cancel before Apply in one horizontal row.
- **Default Provider Domain Confirmation:** reviews the domain change before applying it.

### About

- **Keyboard Shortcuts sheet:** opened from About or by the app-wide shortcut; lists shortcut groups and their actions.
- **Product Tour:** guided overlay launched from About; each step highlights a feature and presents step navigation/close controls.

### Onboarding

- **Import Backup:** the same three-step restore flow described under Settings, opened from the onboarding welcome step.

### App-wide

- **Command Palette:** opened by its keyboard shortcut or app-shell action. **B1R1:** search input; **B1R2:** matching records and actions; **B1R3:** selecting a result opens its relevant view/filter or runs the action.
- **Keyboard Shortcuts sheet:** opened by keyboard shortcut or About; lists shortcut groups and their actions.
- **Product Tour:** guided sequence over the active app surface with step navigation and close controls. It is an overlay, not a page.
- **Confirm:** shared title/message/note, optional secondary action, Cancel, and confirm action; the caller supplies the operation-specific content.

### Host-page autofill

- **Autofill Review:** shown when review is enabled or an unusual submit destination needs attention. **B1R1:** values about to be filled, with passwords masked and unusual submit-destination context; **B1R2:** optional field-correction action; horizontal footer columns in visible order: **B1R3C1** Cancel, **B1R3C2** Change identity when available, **B1R3C3** Fill.
- **Saved-Credential Popup:** anchored to the site autofill control. **B1R1:** current website, saved login, linked address, and identity; **B1R2:** action columns in visible order: **B1R2C1** Fill, **B1R2C2** Copy password when available, **B1R2C3** Open inbox.

## Dialog presentation and stacking

- The `dialogPresentationBottomSheet` preference selects centered-dialog or bottom-sheet presentation for `ModalDialog` and custom overlays that explicitly read the preference.
- Address Selector is an overlay opened from Mailbox. Its Add tag action stacks the separately named Tag dialog above it.
- A dialog opened by a page belongs to that page flow even though the app shell or a shared component may mount it.
- In-page menus, dropdowns, filter popovers, search chips, contextual strips, and the floating navbar are not dialogs.

## Source map used for this specification

- View identifiers and Activity visit identifiers: `src/features/types/view-types.ts`.
- Entry surfaces and shared shell: `src/entrypoints/popup/Popup.svelte`, `src/entrypoints/sidepanel/Sidepanel.svelte`, `src/entrypoints/app/App.svelte`, `src/ui/blocks/layout/AppShell.svelte`, and `src/ui/blocks/layout/AppLayout.svelte`.
- Mailbox and message detail: `src/ui/views/mailbox/MailboxView.svelte`, `src/ui/views/mailbox/MailView.svelte`, and `src/ui/blocks/addresses/AddressSelectorBar.svelte`.
- Addresses and address detail: `src/ui/views/addresses/AddressesView.svelte`, `src/ui/views/addresses/AddressView.svelte`, and `src/ui/blocks/layout/AddressesSplitView.svelte`.
- Autofill: `src/ui/views/autofill/AutofillView.svelte`, `IdentitiesView.svelte`, `SavedLoginsView.svelte`, and `SitesView.svelte`.
- Organize and Automation: `src/ui/views/OrganizeView.svelte` and `src/ui/views/AutomationView.svelte`.
- Activity, Settings, and About: `src/ui/views/ActivityView.svelte`, `src/ui/views/SettingsView.svelte`, `src/ui/views/settings/`, and `src/ui/views/AboutView.svelte`.
- Dialogs and overlays: `src/ui/blocks/dialogs/`, `src/ui/blocks/overlays/`, and `src/ui/components/composites/ModalDialog.svelte` / `BottomSheet.svelte`.
