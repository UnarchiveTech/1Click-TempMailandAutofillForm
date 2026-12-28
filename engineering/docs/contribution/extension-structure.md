# Extension Structure

This document is the single contributor reference for the extension's implemented pages, page contents, navigation, responsive layouts, controls, dialogs, and other temporary surfaces. It describes current behavior; when it disagrees with the code, verify the intended behavior and update this document with the implementation.

## Terms

These terms mean different things in this project:

- **Extension popup**: the browser-action window opened from the toolbar.
- **Floating layer**: a temporary surface painted above page content. It can be modal or non-modal.
- **Modal**: a surface that blocks interaction with the page behind it. **Non-modal** surfaces leave the page usable.
- **Dialog**: a temporary interaction surface. In this project, a dialog may appear centered or as a bottom sheet.
- **Bottom sheet**: a bottom-aligned presentation of a dialog or other temporary surface.
- **Popover**: a non-modal surface anchored to the control that opened it.
- **Sidebar**: the persistent navigation column used in wide Sidepanel and App layouts.
- **Floating navbar**: the persistent compact bottom navigation pill used when the sidebar is not shown.

Use **extension popup** for the toolbar-opened browser window. Avoid calling an in-app dialog a “popup,” since that can be confused with the extension popup.

## Extension surfaces and page layout

Popup, Sidepanel, and App all mount the shared `AppLayout` / `AppShell`. The `context` selects the surface-specific behavior.

| Surface       | Container                    | Navigation and page layout                                                                                                                                                                                                       |
| ------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Popup**     | Fixed at 360 × 600 px        | Always compact: header, one main page pane, floating navbar. It does not switch to the sidebar or list/detail split, even if the host reports a larger width.                                                                    |
| **Sidepanel** | Fills the browser side panel | Adapts to its measured width. Below 800 px it uses the compact header and bottom navigation. At 800 px and wider it uses a sidebar. Split-capable pages change from vertical list/detail to side-by-side list/detail at 1280 px. |
| **App**       | Fills the app tab/window     | Uses the same width rules as Sidepanel: compact below 800 px, sidebar from 800 px, and side-by-side list/detail from 1280 px on split-capable pages.                                                                             |

The breakpoints are measured from the app's root container, not just assumed from the monitor size. Popup is explicitly excluded from the wide and split layouts.

### Layout ladder for Sidepanel and App

|        Measured width | Shell                                   | Split-capable page content                                                                                                     |
| --------------------: | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
|      **Under 800 px** | Header + main content + floating navbar | One page pane; opening a detail uses that page's compact/full-page detail flow.                                                |
|       **800-1279 px** | Sidebar + content column                | List above detail when a detail pane is open. The list is capped to about half the content height; the panes can be collapsed. |
| **1280 px and wider** | Sidebar + content column                | List and detail side by side, with a draggable divider and collapse control.                                                   |

Split layout only applies to pages that provide a split view, and the detail pane is shown when the page has detail content to display and the user has not collapsed it.

## Main navigation pages

These pages are available from the extension's main navigation. Their order can be changed in settings.

| Page           | What it contains                                                                                      | In-page tabs                                                                                                                                                       | Other navigation within the page                                                                                                                                              | Wide-layout detail behavior                                                                                                                        |
| -------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Mailbox**    | Address context, message list, message search and filters, and the selected message detail.           | **All**, **Inbox**, **Archived**, **Deleted**, and **Stored locally** (shown when local-only messages exist). Labels also filter the list; they are not page tabs. | -                                                                                                                                                                             | A selected message/thread can open in the detail pane.                                                                                             |
| **Addresses**  | Saved disposable addresses, their status and usage, and address-level actions or details.             | **Live** and **Inactive**                                                                                                                                          | -                                                                                                                                                                             | A selected address's messages can open in the detail pane.                                                                                         |
| **Autofill**   | Saved identities, website credentials, and site-specific information and controls.                    | **Profiles**, **Credentials**, and **Sites**                                                                                                                       | -                                                                                                                                                                             | Uses the Autofill split-view shell for supported list/detail flows.                                                                                |
| **Organize**   | Tags, labels, and saved-search definitions used to organize mailbox data.                             | **Tags**, **Labels**, and **Saved searches**                                                                                                                       | -                                                                                                                                                                             | Main-pane page; no general list/detail split shell.                                                                                                |
| **Automation** | Rules that process incoming mail or apply site-specific autofill behavior.                            | **Mailbox rules** and **Site rules**                                                                                                                               | -                                                                                                                                                                             | Main-pane page.                                                                                                                                    |
| **Activity**   | Recorded page/dialog visits, performance information, storage information, and recent actions.        | No tabs                                                                                                                                                            | Section navigation: **Visual**, **Performance**, **Storage**, and **Recent Activity**.                                                                                        | Main-pane page.                                                                                                                                    |
| **Settings**   | Extension preferences and configuration grouped by topic.                                             | No tabs                                                                                                                                                            | Section navigation: **General**, **Appearance**, **Mail**, **Notifications**, **Autofill**, **Input & Navigation**, **Search**, **Developer**, **Diagnostics**, and **Data**. | Registered subpages can dock beside Settings; current entries include Mail Provider, Keybindings, Constants, Diagnostics, and Storage Performance. |
| **About**      | Extension version and project information, help/FAQ content, and links to product tour and shortcuts. | No tabs                                                                                                                                                            | -                                                                                                                                                                             | Main-pane page.                                                                                                                                    |

## Contextual pages and subpages

These are opened from a main page or from within Settings; they are not additional main-navigation pages.

| Page or subpage            | What it contains                                                                                                  | Opened from                       | Tabs or sections                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------ |
| **Mail detail**            | The selected message's sender/recipient details, body, attachments, and available OTP or magic-link verification. | Selecting a message in Mailbox    | No tabs                                          |
| **Address detail**         | One address's properties, related messages, tags, usage, and address actions.                                     | Selecting an address in Addresses | No tabs                                          |
| **Mail Provider settings** | Provider selection and the selected provider's connection, instance, and behavior settings.                       | Settings                          | Provider tabs; one for each configured provider. |
| **Keyboard Shortcuts**     | The configured keybindings and controls for recording or restoring them.                                          | Settings                          | No tabs                                          |
| **Constants**              | The editable extension constants and their current values.                                                        | Settings                          | No tabs                                          |
| **Diagnostics**            | Browser/runtime details and diagnostic information for troubleshooting.                                           | Settings                          | No tabs                                          |
| **Storage Performance**    | Storage usage and performance-related information.                                                                | Settings                          | No tabs                                          |
| **Address Accent Colors**  | Address color assignments and their appearance controls.                                                          | Settings                          | No tabs                                          |
| **Toolbar Buttons**        | Visibility and arrangement preferences for toolbar actions.                                                       | Settings                          | No tabs                                          |
| **HTML Rendering**         | Preferences controlling how message HTML is displayed.                                                            | Settings                          | No tabs                                          |
| **Navbar Order**           | The order of main navigation items.                                                                               | Settings                          | No tabs                                          |
| **Page Zoom**              | Per-site page zoom settings.                                                                                      | Settings                          | No tabs                                          |
| **Playground**             | QA and development components used to inspect UI behavior.                                                        | QA/development navigation         | No tabs                                          |

## Deep links and tab selection

Some older or feature-specific view identifiers open a tab within a main page instead of creating a separate page. For example, **Identities** and **Saved Logins** open Autofill with **Profiles** or **Credentials** selected; **Tag Management**, **Label Management**, and **Filters Management** open Organize with the corresponding tab selected.

The active tab may also be reflected in the sidebar when the layout supports it. This does not make the tab a separate main-navigation page.

## First-run screen

When the extension has no addresses, it presents the **onboarding flow** in place of the normal page content. The floating navbar is hidden on this first-run screen. Onboarding is separate from the **Product Tour**, which is a guided walkthrough of the extension.

## UI surface classification

Use this tree to distinguish page content, persistent controls, and temporary floating surfaces:

```text
App UI
├─ Page content
│  └─ Inline panels, such as verification details in Mail detail
├─ Persistent app/page controls
│  ├─ Navigation: sidebar or floating navbar
│  └─ Page toolbar
└─ Temporary floating surfaces
   ├─ Non-modal: the page remains usable
   │  ├─ Popover/menu: anchored to a control
   │  ├─ Tooltip: brief explanation on hover or focus
   │  ├─ Toast/snackbar: brief status or feedback
   │  └─ Contextual action strip: appears for a relevant state, such as selection
   └─ Modal: blocks interaction with the page behind it
      ├─ Dialog: typically centered
      └─ Bottom sheet: presented from the bottom
```

**Overlay** describes placement above page content; it does not determine whether a surface is modal. **Modal** describes interaction behavior. **Dialog** describes an interaction surface, while centered and bottom-sheet describe its presentation. The floating navbar is persistent navigation, not a popup or dialog. In this project, use **popover** for an anchored menu and name other surfaces specifically, such as a modal dialog, bottom sheet, or toast.

### Contextual strips in this project

- **Selection action strip** - shared by Mailbox, Addresses, Autofill → Profiles, and Autofill → Credentials. Appears while a list selection is active; disappears when selection is cleared or that list closes.
- **Mailbox bottom-strip stack** - each strip appears only while its condition applies. The selection action strip takes priority during multi-selection.
  - **Lifecycle hint** - appears when an address has a suggested action (renew, archive, or create); disappears when dismissed or no longer applicable.
  - **Applied filters** - appears while list filters are active; close it or clear the filters to remove it.
  - **Saved-login refill** - appears when the current site matches a saved login; disappears when dismissed or the match is lost.
  - **Form autofill** - appears when a form is detected and the strip is enabled; close it or disable it in strip preferences.
  - **WebMCP access** - appears when a current site is identified; disappears when there is no current site.
  - **OTP/magic-link verification** - appears when eligible live mail contains a code or link and the strip is enabled; disappears when no eligible message remains or the strip is hidden.
  - **Renewal/failover** - appears when renewal or retry needs attention; disappears when dismissed or the condition clears.
- **Default identity picker strip** - stays visible while Autofill → Profiles is open and disappears when leaving the page; this is a page-scoped selector, not an action strip.
- **Mail detail verification panel** - appears inline when the selected message has an OTP or magic link; it is removed when the selected message has neither. It is page content, not a floating strip.

## Navigation and page action controls

The **Activity** page shows both the floating navbar with its **Refresh FAB** and an Activity toolbar. **Mail detail** and **Address detail** show their toolbars without the floating navbar.

| Page               | Navigation                    | Toolbar buttons                                                                   |
| ------------------ | ----------------------------- | --------------------------------------------------------------------------------- |
| **Activity**       | Floating navbar + Refresh FAB | Export Activity, Reset Activity                                                   |
| **Mail detail**    | Toolbar only                  | Archive, Delete, Download, Print, Forward, Mark unread, Create rule               |
| **Address detail** | Toolbar only                  | Mark all read, Mark all unread, Archive/Unarchive, Delete, Refresh, Export emails |

When Mail or Address detail is open in a split pane, its toolbar belongs to that pane and the parent page retains its navigation. The first-run Onboarding screen hides the floating navbar.

## FAB, search, and filters by page

In compact layout, the FAB is beside the floating navbar; wide layout places the corresponding action in the sidebar. Search and filter entries below refer to controls within the page, not the app-wide Command Palette.

| Page or tab                                 | FAB action                                                           | Search                                        | Filters                                                                                                    |
| ------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Mailbox**                                 | Create address                                                       | Email search with query shortcuts             | Sender, sort, unread, OTP, attachment, date, and saved filters. Mailbox status tabs are tabs, not filters. |
| **Addresses**                               | Create address                                                       | Address and tag search, including `tag:`      | Creation date, auto-renew, tags, provider, and instance                                                    |
| **Autofill → Profiles**                     | Create identity                                                      | Identity search                               | Email, country, and date-of-birth range                                                                    |
| **Autofill → Credentials**                  | Saved Logins action is shown                                         | Credential/domain search                      | Identity, mailbox address, and credential health                                                           |
| **Autofill → Sites**                        | Go to Credentials                                                    | Site/domain search                            | None                                                                                                       |
| **Organize → Tags**                         | Create tag                                                           | None                                          | None                                                                                                       |
| **Organize → Labels**                       | Create label                                                         | None                                          | None                                                                                                       |
| **Organize → Saved Searches**               | Create-filter action is shown                                        | None                                          | None; this tab manages saved filters rather than filtering its own list                                    |
| **Automation → Mailbox rules / Site rules** | Add a rule for the active tab                                        | Rule search                                   | The two rule types are tabs; no separate filter control                                                    |
| **Activity**                                | Refresh activity                                                     | No page-wide search                           | Action type and address; the address picker has its own search field                                       |
| **Settings**                                | Focus Settings search; subpages use the shell's scroll-to-top action | Settings search; Constants has its own search | None                                                                                                       |
| **About**                                   | Back                                                                 | None                                          | None                                                                                                       |
| **Mail detail / Address detail**            | Toolbar actions; no compact-layout FAB                               | None                                          | None                                                                                                       |

The **Address Selector drawer** has a contextual address search with address and tag suggestions. It is separate from Mailbox's page search. The **Command Palette** is app-wide and searches both records and actions.

**Current FAB gaps:** Autofill → Credentials shows a Saved Logins action, but its page handler has no action for that tab. Organize → Saved Searches shows a Create-filter action, but its handler does not create a filter there; saved filters are created from Mailbox search.

## Dialogs and stacked dialogs by page

This section maps each dialog to the page that opens it. The shared confirmation component is opened by page-specific actions; it is not one dialog that is permanently available on every page.

### Mailbox

- **QR code** - displays a scannable code for the current address.
- **Create address** - chooses a custom or random username and the available provider/domain options; opened from Mailbox address actions or the Command Palette.
- **Apply tags to the current address** - selects tags to assign to the active address.
- **Delete address confirmation** - identifies the address being deleted and confirms the destructive action; opened from the address selector.
- **Clear all OTPs confirmation** - confirms clearing OTP data from the mailbox.
- **Save filter / Manage filters** - saves the current search/filter criteria or manages saved filters.
- **Hide action-row prompt** - explains the action-row visibility choice.
- **Address Selector drawer** - searches and selects addresses, shows address/tag suggestions, and provides address actions.

#### Dialogs stacked over the Address Selector drawer

The drawer remains open behind these dialogs:

- **Tag dialog** - selects or edits tags for the chosen address.
- **Address-action confirmation** - names the address action and asks the user to confirm it, such as deletion.
- **Cross-tab move confirmation** - identifies the address and destination status tab before moving it.

### Mail detail

- **Label messages** - chooses or creates a label and its color for the selected message(s).
- **Choose email download format** - selects EML, Markdown, or PDF for the message download.

### Addresses

- **Create address** - same address-creation choices as Mailbox; opened from the FAB.
- **Export emails** - selects export options for one address or the selected addresses.
- **Delete address confirmation** - identifies one or multiple addresses and confirms deletion.
- **Unarchive before renewal confirmation** - explains that renewal requires restoring the address first and asks whether to continue.
- **Move between Live and Inactive confirmation** - confirms the address status change.

### Address detail

- **Apply tags to this address** - selects tags for the current address.
- **Delete address confirmation** - identifies the current address and confirms deletion.
- **Export this address's emails** - selects export options for this address's messages.

### Autofill

- **Create/edit identity** - edits the identity fields used by autofill.
- **Discard identity changes / delete identity confirmation** - identifies the pending changes or identity and confirms the requested destructive action.
- **Confirm saved-login export** - explains the credential export and asks the user to confirm it.

### Organize

- **Create/edit tag** - edits the tag name, color, and associated address selection.
- **Assign addresses after creating a tag** - selects addresses to receive the new tag.
- **Create/rename label** - edits a label's name and color.
- **Edit/rename saved search** - edits the saved search name and criteria.
- **Confirm deleting a tag, label, or saved search** - identifies the item and confirms removal.
- **Confirm merging tag spellings or unifying tag colors** - explains the detected tag difference and confirms the merge or color change.

### Automation

- **Create/edit mailbox rule** - sets the incoming-message match conditions and actions.
- **Create/edit site rule** - sets the website match and the identity/provider behavior for that site.
- **Confirm deleting a rule** - identifies the rule and confirms removal.

### Activity

- **Confirm resetting activity data** - explains that recorded activity will be cleared and asks for confirmation.

### Settings

- **Master-password and vault dialogs** - enter or verify the master password and manage vault lock/unlock actions.
- **Import backup / Export backup** - choose a backup file or configure and confirm the data to export.
- **Confirm resetting settings or constants** - identifies the settings scope and confirms the reset.
- **Edit mail-provider configuration** - edits provider-specific configuration values.
- **Confirm changing the default provider domain** - shows the domain change and asks whether to apply it.
- **WebDAV settings dialog** - configures the WebDAV endpoint and authentication/backup settings.

### Onboarding

- **Import backup** - selects and reviews a backup for restoration; opened from the first-run onboarding screen.
- After an address is created, onboarding can start the Product Tour.

### About

- **Keyboard-shortcuts sheet** - lists available shortcuts and their actions.
- **Replay Product Tour** - confirms or starts the guided product walkthrough.

### App-wide

Only these two launchers are app-wide:

- **Command Palette** - searches saved records and related actions, then opens or runs the selected result.
- **Keyboard-shortcuts sheet** - lists available shortcuts and their actions; opened by its keyboard shortcut or from About.

## Mailbox page: layout and interactions

Read this section from top to bottom. It describes the compact Mailbox page; in wide layouts, the same content may be split between panes or navigation may move into the sidebar.

1. **Current-address card.** A pill-shaped address control shows the selected email with an expiry/status progress ring and status text. Previous/next buttons move between addresses in the same lifecycle status; the `+N` badge indicates additional live addresses. If the provider supports multiple domains, its domain chip cycles domains. Clicking the address opens the Address Selector drawer; double-clicking copies it. The chevron also opens the drawer.
2. **Notification bell.** A normal click enables or disables notifications. Its context menu (right-click; long-press where the browser emits a context menu) opens snooze controls for **5 minutes**, **30 minutes**, **1 day**, or a custom duration in minutes/hours/days. An active snooze can be cleared there.
3. **Primary address-action row.** When visible, it contains **Copy**, **QR**, and a status-dependent address action: **Archive** or **Unarchive**, plus **Delete** or **Restore**. The QR dialog shows the address as a scannable code, with download and copy-image actions.
4. **Address settings row.** The **Auto-renew** toggle appears only when the provider supports renewal and the selected address is eligible. The address's tag pill opens the tag dialog.
5. **Pin/reveal control.** The small control at the card's bottom-right switches between keeping the primary and address-settings rows visible and revealing them only on hover. Focusing Mailbox search or selecting messages hides them.
6. **Search and list-controls row.** The search field supports free text and query shortcuts. Removable query pills appear inside it; the shortcut button opens shortcut guidance, and the microphone appears only when browser speech recognition is available and enabled. A separate **Filter** button opens structured controls for sender, sort order, unread, OTP, attachments, date range, and saved filters; this button is distinct from the query shortcuts. **Layout** opens options for favicons, labels, OTP labels, attachment badges, thread grouping, starred-only display, strip visibility, page size, sorting, and reset. **Refresh** checks the current mailbox. While search is focused, Filter, Layout, and Refresh hide, and filter chips for sender, sort, unread, OTP, attachment, and date appear below the search field; saved filters are also available from this focused filter row.
7. **Mailbox tabs and labels.** The list is scoped by **All**, **Inbox**, **Archived**, **Deleted**, or **Stored locally** when applicable. Labels provide an additional list filter. In wide layouts these controls may be owned by the sidebar; they remain available inline during search when needed.
8. **Message list.** Matching messages appear below the tabs and labels. Rows expose message details and applicable status such as unread, OTP, attachment, labels, and thread grouping; selecting a row opens its detail view or split pane.

The **Hide action row** dialog explains that the rows can be revealed by hovering and offers a “don't show again” choice. The structured Filter menu and the query-shortcut pills are separate controls even though both affect the displayed list.

## Navigation: sidebar, rail, and bottom pill

### Compact layout

- The floating navbar is the primary navigation control, rendered as a compact bottom navigation pill.
- Its item count adapts to available width; overflow pages are placed under **More**.
- The pill is a segmented control and uses `fitNavPill`; it is not an action-button row.
- The compact header shows page-level chrome and the More entry where applicable.

### Wide layout

- The persistent sidebar appears only in Sidepanel/App contexts at **800 px or wider**. Popup never gets this sidebar.
- Expanded sidebar width is **220 px**. It shows the logo, a view-specific create/action button, all navigation pages, the active page's nested tabs, and theme controls.
- Unlike the floating pill, the sidebar has room to show items that would be in More, so it displays the ordered navigation items directly.
- Sidebar active-page tabs come from the shared active-tabs store. Mailbox additionally exposes its folders and labels there.
- The sidebar can collapse to an icon rail of about **56 px**. The rail is also used when UI density is set to `minimised`; labels become accessible names/titles, and nested tabs are not shown in the rail.
- In wide layout the compact header and floating navbar are hidden; the sidebar owns persistent navigation and theme controls.

## Dialogs, modal popups, and bottom sheets

### The preference

The **Dialog presentation** setting is stored as `dialogPresentationBottomSheet` and defaults to `false`:

- `false`: use a centered modal/dialog presentation.
- `true`: use a bottom-sheet presentation where the component supports the preference.

This is a presentation choice for an overlay, not a switch to the browser's Extension Popup surface. The shared `ModalDialog` component automatically renders a `BottomSheet` when the preference is enabled; its callers generally do not need their own presentation branch.

### Known preference-aware overlays

| Overlay                                                                                                                                                           | How presentation is selected                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Any dialog built with **`ModalDialog`** (for example confirmation, tag, QR, and dialogs in Mailbox, Addresses, Organize, Automation, and provider/settings views) | Shared `ModalDialog` preference switch.                                                                                                    |
| **Address selector drawer** opened from Mailbox                                                                                                                   | Reads the same preference and selects its dialog or bottom-sheet shell. Its action row and content can have presentation-specific styling. |
| **Command Palette**                                                                                                                                               | Custom overlay reads the preference and changes its placement/shape.                                                                       |
| **Keyboard Shortcuts Cheat Sheet**                                                                                                                                | Custom overlay reads the preference and changes its placement/shape.                                                                       |
| **Master Password**                                                                                                                                               | Custom overlay reads the preference and changes its placement/shape.                                                                       |
| **Export Backup**                                                                                                                                                 | Custom overlay reads the preference and changes its placement/shape.                                                                       |

Not every overlay is automatically converted. A component must use `ModalDialog` or explicitly read `dialogPresentationBottomSheet`; a directly used `BottomSheet` is a bottom sheet by design. Check the component before assuming the preference affects it.

### Mailbox address selector: two layers

The Mailbox address selector is composed of two separate UI blocks:

1. **Inline selector block - `AddressSelectorBar.svelte`**: rendered inside `MailboxView`. It shows the current address/account pill, expiry status, navigation, and notification control. The page's Copy/QR/archive/delete row and Auto-renew/tag row are separate controls rendered by `MailboxView` below it.
2. **Open selector overlay - `AddressSelectorDrawer.svelte`**: mounted by the inline block. It shows the selectable addresses and quick actions. Its presentation follows the preference: centered dialog or bottom sheet.

The drawer's four address actions (**Archive**, **Delete**, **Add tag**, **Auto-renew**) are separate from the Mailbox page's own action rows. When discussing drawer action-row spacing, name the overlay presentation (for example, “bottom-sheet selector overlay”). “Mailbox address selector” alone can refer to either layer.

## Action button rows

Action rows use the shared `responsiveButtonLayout` fitter; the bottom navigation pill is a separate segmented control. A row locks one tier for its lifetime. **S** is the default; use **XS** for rows under 320 px or with four or more actions. The fitter preserves the authored gap when the row fits, then spends space in order: side padding, icon-to-label spacing, discrete font/icon steps, inter-button gap, and finally label truncation at the tier floors.

Stacked icon-over-label actions still use the fitter. A row that opts into fitting their contents must set `data-responsive-button-layout-interior="fit"`; without it, the shared fitter preserves their authored typography, icon size, padding, and internal gap. The Mailbox address-selector action row has four stacked actions (Archive, Delete, Add tag, Auto-renew), uses XS, and opts into interior fitting in both presentations. Its authored outer gap is 4 px in bottom-sheet presentation and 18 px in centered-dialog presentation.

### Naming guidance

- Use **extension popup** for the toolbar-opened 360 × 600 surface.
- Use **centered dialog** or **modal** for the centered in-app overlay.
- Use **bottom sheet** for the bottom-aligned overlay.
- Use **drawer** for the Mailbox address selector when referring to that feature, and specify “dialog presentation” or “bottom-sheet presentation” if the distinction matters.

## Layout source map

These files own the current behavior summarized above:

- Entry surfaces: `src/entrypoints/popup/Popup.svelte`, `src/entrypoints/sidepanel/Sidepanel.svelte`, `src/entrypoints/app/App.svelte`
- Shared shell and surface switching: `src/ui/blocks/layout/AppLayout.svelte`, `src/ui/blocks/layout/AppShell.svelte`
- Width thresholds: `src/utils/ui/breakpoints.ts`, `src/ui/blocks/layout/use-layout-measurement.svelte.ts`
- Sidebar and compact navigation: `src/ui/blocks/layout/SidebarNav.svelte`, `src/ui/blocks/layout/BottomNavBar.svelte`, `src/ui/blocks/layout/FloatingFooter.svelte`, `src/utils/ui/nav-layout.ts`
- Split layouts: `src/ui/blocks/layout/SplitViewShell.svelte`, `MailboxSplitView.svelte`, `AddressesSplitView.svelte`, `AutofillSplitView.svelte`, `SettingsSplitView.svelte`
- Overlay primitives: `src/ui/components/composites/ModalDialog.svelte`, `src/ui/components/composites/BottomSheet.svelte`
- Account selector presentation: `src/ui/blocks/addresses/AddressSelectorDrawer.svelte`
- Mailbox page and address-action rows: `src/ui/views/mailbox/MailboxView.svelte`, `src/ui/blocks/addresses/AddressSelectorBar.svelte`
- Mailbox search, filters, layout, and refresh controls: `src/ui/blocks/mail/FilterList.svelte`, `src/ui/components/composites/SearchBar.svelte`
- Preference control: `src/ui/views/SettingsView.svelte`

When a layout is intentionally changed, update this map in the same change so it stays useful as a shared reference.
