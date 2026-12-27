# Component inventory

## CMP-LOCALFLAG — CountryFlag and current shared UI contracts

`CountryFlag` (`src/ui/components/primitives/CountryFlag.svelte`) renders local decorative SVG artwork for the eight configured language-country choices, with a neutral globe fallback. LanguageMenu composes it in every trigger/option; LanguageSwitcher forwards `flagOnly` and `placement`. Sidebar utilities and collapse placement, MailSubject's optional `showBrandPrefix`, listening-state search templates and shortcut focus follow the [current UI contract](../02-interface/Mailbox-Rows-Sidebar-and-Search-States.md).

## CMP-MAILREC — Mailbox persistence adapter

`src/utils/storage/mailbox-record-storage.ts` owns v2 roots, scoped immutable records, mixed-format hydration, proof reuse, staged commits and removal. Its consumers are storage-keys, import/backup hydration, import undo, AppLayout live projection, Automation's rule preview and demo message insertion. `features/address/email-sync.ts` keeps the selected projection intact on failed hydration. [Full contract and acceptance matrix](../03-architecture/Per-Message-Mailbox-Migration.md).

## CMP-PERF26 — Deferred shell surfaces

`LazyOverlayFallback` composes ModalDialog and ViewFallback for cancellable
loading/failure of optional dialogs and menus. It accepts `failed: boolean` and
`onClose: () => void`; its localized title is Loading or Failed to load view.
ModalDialog owns keyboard dismissal, portal placement and focus cleanup.
AppShell, AddressesSplitView, Footer, SidebarNav and PageTour consume it.
The lazy component state adds a non-starting `resolved` getter; previously
always-mounted surfaces retain their instances after first resolution so their
original open/close effects and animations still run. See
[performance contracts](../04-engineering/Verified-Mailbox-Performance-Costs.md).

## CMP-NAV26 — Settings tabs, shortcut grid and indicator anchors

`BrowserShortcutSettings` is composed by KeyboardShortcutsView: enumerated native
commands, capability-dependent editing, explicit Refresh, save errors and browser
settings navigation. KeyboardShortcutsView contains 23 SettingCard command rows
in a responsive grid and focuses its recording control. `live-bindings.ts` bridges
the UI document's settings to row-reorder actions and their accessibility hints.
NavIconIndicator adds `anchor: 'icon' | 'label'` (default icon); Footer selects the
anchor from active state. Sidebar children carry optional KnownIconName values
from the page's tab publication. Settings child pages reuse existing workspace
tabs and retained page shells. [Complete props and behavior](../02-interface/Sidebar-Settings-Tabs-and-Editable-Shortcuts.md).

## CMP-MAILV11 — Label icons and mailbox action refinements

`LabelIconPicker` provides twelve localized, wrapping icon toggle buttons for
Organize and new-label dialogs. `Badge.variant="label"` displays the chosen icon
without the address-tag hash. `ListSelectionBar` fits mailbox actions in rows of
three; `MailTimestamp.showUnread` optionally adds a dot after time. The export
dialog owns an ephemeral preparation cache. [Props, interactions and evidence](../02-interface/Label-Read-Export-and-Notification-Actions.md).

## CMP-WORKSPACE — Sidebar and mailbox time additions

`MailTimeSettings` owns the shared Settings → Mail time-format preference and
visible save failures. `MailTimestamp` owns localized, ticking local received
times, truthful deletion metadata and the inline cloud-offline glyph. Both list
renderings, reader/thread headers, hover preview and verification history reuse
it. LanguageMenu adds a compact country/code trigger; LanguageSwitcher remains
the preference owner. SidebarAddressPicker reuses its search and rows in an
external anchored panel. ExportBackupDialog adds JSON/ZIP selection and shares
password protection with ImportBackupDialog's ZIP unlock/preview flow.

Full props, data boundaries, limits and evidence: [workspace contracts](../02-interface/Sidebar-Timestamps-and-Explorable-Backup.md).

## CMP-MAILV10 — Attachment reputation and workspace pages

- `VirusTotalSettings`: Settings → Mail card, disabled by default, encrypted-key Save/Remove and permission disclosure. No populated secret input on load.
- `AttachmentReputation`: attachment action in the reader and library; hidden while disabled, explicit Check hash, live result and report link. No mount-triggered acquisition.
- `WorkspacePage`: mounted utility-page host, inert and hidden while inactive; publishes reactive visibility to page controls.
- `MessageTabs`: accepts scoped message tabs and uniquely keyed utility tabs; shared switching, close, overflow and keyboard behavior.
- `MailSubject`: optionally separates a generated website prefix from original text; mailbox rows disable that prefix and show the sender/brand on a dedicated row. Fine-pointer hover retains justified expanded subjects. See [current row contract](../02-interface/Mailbox-Rows-Sidebar-and-Search-States.md).

Contracts, limits and evidence: [Attachment reputation and workspace tabs](../03-architecture/Attachment-Reputation-and-Workspace-Tabs.md).

## CMP-POST-UNSUBSCRIBE — PostUnsubscribeDialog

Source: `src/ui/blocks/dialogs/PostUnsubscribeDialog.svelte`. No external props. AppShell mounts one controller across all views. It reads the pending-review/request stores, loads active and archived logical message maps for the requested exact sender domain, and opens a shared ModalDialog. Children: native-row labels with Checkbox, ButtonGroup with Keep messages/Archive/Delete Btn controls. Loading, failure, empty, selected and busy states are explicit. Closing retains the pending request record; resolution removes it. The details-only unsubscribe badge creates/reuses the record before opening the sender destination; mailbox dock buttons request this same dialog. Full persistence, action and accessibility contract: [RP-006](../02-interface/Release-Polish-Bun144-and-Unsubscribe.md#rp-006--persistent-post-unsubscribe-review).

Updated shared component contracts: FloatingAction cleanup is descriptor-owned (RP-005); EmailBody adds measured, keyboard-focusable outer-table scrollers (RP-008). Existing shared props remain as inventoried below.

## CMP-UNSUBSCRIBE — MessageUnsubscribeBadge (subsequent addition)

Source: `src/ui/blocks/mail/MessageUnsubscribeBadge.svelte`. Required prop `email:Email`, no default. The derived sender action is read-only; no destination produces no DOM. A native button wraps the neutral mail-icon Badge, opens the sender's supplied page or mailto draft, stops propagation and logs/toasts navigation failures. Used only by MailView current-message metadata and older thread bodies, never mailbox-list rows. Destination disclosure and possible confirmation are localized in all eight languages. See [REQ-UNSUB-001](../03-architecture/Duration-Phone-Deals-and-Unsubscribe.md#req-unsub-001--sender-provided-action-in-message-details-only).

## CMP-MAILCODES — MessageCodeBadges (subsequent addition)

Source: `src/ui/blocks/mail/MessageCodeBadges.svelte`. Shared by MailboxView list rows and MailView metadata. Props: required `email:Email`; optional `id:string` (only the list supplies its stable OTP-badge ID); `hideOtp:boolean=false`; optional `onCopyOtp:(code:string)=>void`. Order: supported/possible OTP, coupon, Reminder, Deal. Children: Icon and Badge. Pointer and Enter/Space copy actions stop row propagation; coupon copy uses the sensitive-clipboard helper and visible success/failure feedback. Reminder and Deal are passive. See [MAILCODE-005](../03-architecture/Message-Code-Evidence.md#mailcode-005--badge-contract) and the [Deal continuation](../03-architecture/Duration-Phone-Deals-and-Unsubscribe.md#mailcode-007--deal-category) for states, localization and proof. The extracted inventory below remains the historical snapshot.

This index defines stable IDs and extracted interface facts for every discovered Svelte component. It includes pages, shells, overlays, and primitives. It does not certify that every import is reachable or every state has been visually verified. Detailed authored behavior in the interface specifications takes precedence over an expression whose meaning is not yet resolved.

Defaults below are initializer expressions. “Not specified” means the destructure supplies no initializer; it does not prove the component has no render-time fallback (Btn, for example, resolves defaults at render time). Conditional expressions are source evidence, not a substitute for an authored state machine. Snippet children and dynamic/lazy routing may not be represented by static child edges.

| ID           | Component                                    | Kind       | Source                                                      |
| ------------ | -------------------------------------------- | ---------- | ----------------------------------------------------------- |
| CMP-56DAE5F2 | [App](#cmp-56dae5f2)                         | Entrypoint | `src/entrypoints/app/App.svelte`                            |
| CMP-E6E27375 | [Popup](#cmp-e6e27375)                       | Entrypoint | `src/entrypoints/popup/Popup.svelte`                        |
| CMP-7E5B06E0 | [Sidepanel](#cmp-7e5b06e0)                   | Entrypoint | `src/entrypoints/sidepanel/Sidepanel.svelte`                |
| CMP-5E59E21B | [ActivityDashboardDialog](#cmp-5e59e21b)     | Block      | `src/ui/blocks/activity/ActivityDashboardDialog.svelte`     |
| CMP-185E7787 | [ActivityExplorer](#cmp-185e7787)            | Block      | `src/ui/blocks/activity/ActivityExplorer.svelte`            |
| CMP-4651EC2A | [AddressCard](#cmp-4651ec2a)                 | Block      | `src/ui/blocks/addresses/AddressCard.svelte`                |
| CMP-AC48C7B4 | [AddressSelectorBar](#cmp-ac48c7b4)          | Block      | `src/ui/blocks/addresses/AddressSelectorBar.svelte`         |
| CMP-908BE1F8 | [AddressSelectorDrawer](#cmp-908be1f8)       | Block      | `src/ui/blocks/addresses/AddressSelectorDrawer.svelte`      |
| CMP-5E2E507D | [AttachmentLibraryDialog](#cmp-5e2e507d)     | Dialog     | `src/ui/blocks/dialogs/AttachmentLibraryDialog.svelte`      |
| CMP-FDCFE9EF | [ConfirmDialog](#cmp-fdcfe9ef)               | Dialog     | `src/ui/blocks/dialogs/ConfirmDialog.svelte`                |
| CMP-D7C2F2FD | [CreateAddressDialog](#cmp-d7c2f2fd)         | Dialog     | `src/ui/blocks/dialogs/CreateAddressDialog.svelte`          |
| CMP-EE72662B | [ExportBackupDialog](#cmp-ee72662b)          | Dialog     | `src/ui/blocks/dialogs/ExportBackupDialog.svelte`           |
| CMP-9974868A | [ExportWizardDialog](#cmp-9974868a)          | Dialog     | `src/ui/blocks/dialogs/ExportWizardDialog.svelte`           |
| CMP-A19C87A7 | [ImportBackupDialog](#cmp-a19c87a7)          | Dialog     | `src/ui/blocks/dialogs/ImportBackupDialog.svelte`           |
| CMP-D95AD75D | [MasterPasswordModal](#cmp-d95ad75d)         | Dialog     | `src/ui/blocks/dialogs/MasterPasswordModal.svelte`          |
| CMP-2829ED37 | [QrDialog](#cmp-2829ed37)                    | Dialog     | `src/ui/blocks/dialogs/QrDialog.svelte`                     |
| CMP-2D5ECC7C | [RelatedMessagesDialog](#cmp-2d5ecc7c)       | Dialog     | `src/ui/blocks/dialogs/RelatedMessagesDialog.svelte`        |
| CMP-2A02E3E8 | [TagDialog](#cmp-2a02e3e8)                   | Dialog     | `src/ui/blocks/dialogs/TagDialog.svelte`                    |
| CMP-B12CBB4C | [ClipboardCountdown](#cmp-b12cbb4c)          | Block      | `src/ui/blocks/feedback/ClipboardCountdown.svelte`          |
| CMP-9D8D0820 | [OfflineBanner](#cmp-9d8d0820)               | Block      | `src/ui/blocks/feedback/OfflineBanner.svelte`               |
| CMP-1149F829 | [Toast](#cmp-1149f829)                       | Block      | `src/ui/blocks/feedback/Toast.svelte`                       |
| CMP-9F89753F | [ToastContainer](#cmp-9f89753f)              | Block      | `src/ui/blocks/feedback/ToastContainer.svelte`              |
| CMP-F7E58A47 | [AddressDetailPane](#cmp-f7e58a47)           | Block      | `src/ui/blocks/layout/AddressDetailPane.svelte`             |
| CMP-575B11E0 | [AddressesListPane](#cmp-575b11e0)           | Block      | `src/ui/blocks/layout/AddressesListPane.svelte`             |
| CMP-A363F279 | [AddressesSplitView](#cmp-a363f279)          | Block      | `src/ui/blocks/layout/AddressesSplitView.svelte`            |
| CMP-38FEA4D7 | [AppLayout](#cmp-38fea4d7)                   | Block      | `src/ui/blocks/layout/AppLayout.svelte`                     |
| CMP-2B0910B4 | [AppShell](#cmp-2b0910b4)                    | Block      | `src/ui/blocks/layout/AppShell.svelte`                      |
| CMP-58FD5CAB | [AutofillSplitView](#cmp-58fd5cab)           | Block      | `src/ui/blocks/layout/AutofillSplitView.svelte`             |
| CMP-7158A6B3 | [ErrorBoundary](#cmp-7158a6b3)               | Block      | `src/ui/blocks/layout/ErrorBoundary.svelte`                 |
| CMP-CF5D3BDB | [FloatingFooter](#cmp-cf5d3bdb)              | Block      | `src/ui/blocks/layout/FloatingFooter.svelte`                |
| CMP-8695F941 | [Footer](#cmp-8695f941)                      | Block      | `src/ui/blocks/layout/Footer.svelte`                        |
| CMP-40648CBA | [Header](#cmp-40648cba)                      | Block      | `src/ui/blocks/layout/Header.svelte`                        |
| CMP-ED980F02 | [LoadingState](#cmp-ed980f02)                | Block      | `src/ui/blocks/layout/LoadingState.svelte`                  |
| CMP-7EB0DC54 | [MailboxSplitView](#cmp-7eb0dc54)            | Block      | `src/ui/blocks/layout/MailboxSplitView.svelte`              |
| CMP-2C21E2D1 | [MessageDetailPane](#cmp-2c21e2d1)           | Block      | `src/ui/blocks/layout/MessageDetailPane.svelte`             |
| CMP-F76ADAF6 | [SecondaryViews](#cmp-f76adaf6)              | Block      | `src/ui/blocks/layout/SecondaryViews.svelte`                |
| CMP-CB394BB1 | [SettingsSplitView](#cmp-cb394bb1)           | Block      | `src/ui/blocks/layout/SettingsSplitView.svelte`             |
| CMP-250AB9D7 | [SettingsView](#cmp-250ab9d7)                | Block      | `src/ui/blocks/layout/SettingsView.svelte`                  |
| CMP-5FAD9F5B | [SidebarAddressPicker](#cmp-5fad9f5b)        | Block      | `src/ui/blocks/layout/SidebarAddressPicker.svelte`          |
| CMP-C9A04620 | [SidebarNav](#cmp-c9a04620)                  | Block      | `src/ui/blocks/layout/SidebarNav.svelte`                    |
| CMP-9987B809 | [SplitPaneEmptyState](#cmp-9987b809)         | Block      | `src/ui/blocks/layout/SplitPaneEmptyState.svelte`           |
| CMP-7FF26214 | [SplitViewShell](#cmp-7ff26214)              | Block      | `src/ui/blocks/layout/SplitViewShell.svelte`                |
| CMP-13EBCEBB | [ViewFallback](#cmp-13ebcebb)                | Block      | `src/ui/blocks/layout/ViewFallback.svelte`                  |
| CMP-4A792DE8 | [FilterList](#cmp-4a792de8)                  | Block      | `src/ui/blocks/mail/FilterList.svelte`                      |
| CMP-AB4C7EB2 | [ListSelectionBar](#cmp-ab4c7eb2)            | Block      | `src/ui/blocks/mail/ListSelectionBar.svelte`                |
| CMP-36153904 | [MailboxStripDock](#cmp-36153904)            | Block      | `src/ui/blocks/mail/MailboxStripDock.svelte`                |
| CMP-65798984 | [MessageTabs](#cmp-65798984)                 | Block      | `src/ui/blocks/mail/MessageTabs.svelte`                     |
| CMP-849F260D | [ResponsiveMailboxTags](#cmp-849f260d)       | Block      | `src/ui/blocks/mail/ResponsiveMailboxTags.svelte`           |
| CMP-317D6235 | [VerificationHistory](#cmp-317d6235)         | Block      | `src/ui/blocks/mail/VerificationHistory.svelte`             |
| CMP-ACA27AB0 | [VerificationSettings](#cmp-aca27ab0)        | Block      | `src/ui/blocks/mail/VerificationSettings.svelte`            |
| CMP-EAD40926 | [CommandPalette](#cmp-ead40926)              | Block      | `src/ui/blocks/overlays/CommandPalette.svelte`              |
| CMP-C4A24F95 | [KeyboardShortcutsCheatSheet](#cmp-c4a24f95) | Block      | `src/ui/blocks/overlays/KeyboardShortcutsCheatSheet.svelte` |
| CMP-D603DE25 | [Onboarding](#cmp-d603de25)                  | Block      | `src/ui/blocks/overlays/Onboarding.svelte`                  |
| CMP-FEFF3BD9 | [ProductTour](#cmp-feff3bd9)                 | Block      | `src/ui/blocks/overlays/ProductTour.svelte`                 |
| CMP-0EDDC93F | [ShortcutDiscovery](#cmp-0eddc93f)           | Block      | `src/ui/blocks/overlays/ShortcutDiscovery.svelte`           |
| CMP-CFCCF75C | [LanguageSwitcher](#cmp-cfccf75c)            | Block      | `src/ui/blocks/widgets/LanguageSwitcher.svelte`             |
| CMP-B0BECD4D | [ActiveFilterChips](#cmp-b0becd4d)           | Composite  | `src/ui/components/composites/ActiveFilterChips.svelte`     |
| CMP-87A6BF93 | [AppLoadingSkeleton](#cmp-87a6bf93)          | Composite  | `src/ui/components/composites/AppLoadingSkeleton.svelte`    |
| CMP-20F2A18E | [BottomSheet](#cmp-20f2a18e)                 | Composite  | `src/ui/components/composites/BottomSheet.svelte`           |
| CMP-44D2843D | [ButtonGroup](#cmp-44d2843d)                 | Composite  | `src/ui/components/composites/ButtonGroup.svelte`           |
| CMP-E9FDB15F | [ColorPicker](#cmp-e9fdb15f)                 | Composite  | `src/ui/components/composites/ColorPicker.svelte`           |
| CMP-6DDB99D8 | [CopyButton](#cmp-6ddb99d8)                  | Composite  | `src/ui/components/composites/CopyButton.svelte`            |
| CMP-E049FC89 | [DragHint](#cmp-e049fc89)                    | Composite  | `src/ui/components/composites/DragHint.svelte`              |
| CMP-BA8BF0DD | [EmailBody](#cmp-ba8bf0dd)                   | Composite  | `src/ui/components/composites/EmailBody.svelte`             |
| CMP-CC5F8B2A | [EmptyState](#cmp-cc5f8b2a)                  | Composite  | `src/ui/components/composites/EmptyState.svelte`            |
| CMP-CE421A39 | [FloatingAction](#cmp-ce421a39)              | Composite  | `src/ui/components/composites/FloatingAction.svelte`        |
| CMP-3020F4E8 | [LanguageMenu](#cmp-3020f4e8)                | Composite  | `src/ui/components/composites/LanguageMenu.svelte`          |
| CMP-2889ECDF | [MenuList](#cmp-2889ecdf)                    | Composite  | `src/ui/components/composites/MenuList.svelte`              |
| CMP-B1BFE1ED | [MessageSourcePreview](#cmp-b1bfe1ed)        | Composite  | `src/ui/components/composites/MessageSourcePreview.svelte`  |
| CMP-27DDF4B4 | [ModalDialog](#cmp-27ddf4b4)                 | Composite  | `src/ui/components/composites/ModalDialog.svelte`           |
| CMP-79C43C8F | [ProviderCreateMenu](#cmp-79c43c8f)          | Composite  | `src/ui/components/composites/ProviderCreateMenu.svelte`    |
| CMP-9B316F77 | [ScrollSpy](#cmp-9b316f77)                   | Composite  | `src/ui/components/composites/ScrollSpy.svelte`             |
| CMP-1B1B1D03 | [SearchBar](#cmp-1b1b1d03)                   | Composite  | `src/ui/components/composites/SearchBar.svelte`             |
| CMP-7847DFFF | [SearchFilterHeader](#cmp-7847dfff)          | Composite  | `src/ui/components/composites/SearchFilterHeader.svelte`    |
| CMP-678DB146 | [SettingCard](#cmp-678db146)                 | Composite  | `src/ui/components/composites/SettingCard.svelte`           |
| CMP-A5CF8D61 | [SubpageShell](#cmp-a5cf8d61)                | Composite  | `src/ui/components/composites/SubpageShell.svelte`          |
| CMP-D53E42DB | [Tabs](#cmp-d53e42db)                        | Composite  | `src/ui/components/composites/Tabs.svelte`                  |
| CMP-BD178AC0 | [TotpBadge](#cmp-bd178ac0)                   | Composite  | `src/ui/components/composites/TotpBadge.svelte`             |
| CMP-C3222DDF | [WebDAVSettingsCard](#cmp-c3222ddf)          | Composite  | `src/ui/components/composites/WebDAVSettingsCard.svelte`    |
| CMP-C1A65523 | [AppLogo](#cmp-c1a65523)                     | Block      | `src/ui/components/icons/AppLogo.svelte`                    |
| CMP-DB89C013 | [Icon](#cmp-db89c013)                        | Block      | `src/ui/components/icons/Icon.svelte`                       |
| CMP-433EBFC2 | [AutoRenewToggle](#cmp-433ebfc2)             | Primitive  | `src/ui/components/primitives/AutoRenewToggle.svelte`       |
| CMP-6476320F | [Avatar](#cmp-6476320f)                      | Primitive  | `src/ui/components/primitives/Avatar.svelte`                |
| CMP-7C77467F | [Badge](#cmp-7c77467f)                       | Primitive  | `src/ui/components/primitives/Badge.svelte`                 |
| CMP-52A3D2B4 | [Btn](#cmp-52a3d2b4)                         | Primitive  | `src/ui/components/primitives/Btn.svelte`                   |
| CMP-2626574E | [Checkbox](#cmp-2626574e)                    | Primitive  | `src/ui/components/primitives/Checkbox.svelte`              |
| CMP-92DB346B | [Dropdown](#cmp-92db346b)                    | Primitive  | `src/ui/components/primitives/Dropdown.svelte`              |
| CMP-4D9BFE47 | [FaviconImage](#cmp-4d9bfe47)                | Primitive  | `src/ui/components/primitives/FaviconImage.svelte`          |
| CMP-9394F6D2 | [IconButton](#cmp-9394f6d2)                  | Primitive  | `src/ui/components/primitives/IconButton.svelte`            |
| CMP-81AEC6CE | [InputField](#cmp-81aec6ce)                  | Primitive  | `src/ui/components/primitives/InputField.svelte`            |
| CMP-609FB2D6 | [NavIconIndicator](#cmp-609fb2d6)            | Primitive  | `src/ui/components/primitives/NavIconIndicator.svelte`      |
| CMP-BCA7D91D | [ProgressBar](#cmp-bca7d91d)                 | Primitive  | `src/ui/components/primitives/ProgressBar.svelte`           |
| CMP-A9B404E0 | [ProviderPill](#cmp-a9b404e0)                | Primitive  | `src/ui/components/primitives/ProviderPill.svelte`          |
| CMP-3ABBBC90 | [Radio](#cmp-3abbbc90)                       | Primitive  | `src/ui/components/primitives/Radio.svelte`                 |
| CMP-E858AEDF | [Skeleton](#cmp-e858aedf)                    | Primitive  | `src/ui/components/primitives/Skeleton.svelte`              |
| CMP-185EE600 | [TagPill](#cmp-185ee600)                     | Primitive  | `src/ui/components/primitives/TagPill.svelte`               |
| CMP-288A8AB1 | [ThemeToggle](#cmp-288a8ab1)                 | Primitive  | `src/ui/components/primitives/ThemeToggle.svelte`           |
| CMP-FB76E1E9 | [Toggle](#cmp-fb76e1e9)                      | Primitive  | `src/ui/components/primitives/Toggle.svelte`                |
| CMP-8942FD70 | [AboutView](#cmp-8942fd70)                   | View       | `src/ui/views/AboutView.svelte`                             |
| CMP-038B2119 | [ActivityView](#cmp-038b2119)                | View       | `src/ui/views/ActivityView.svelte`                          |
| CMP-E634BB6A | [AutomationView](#cmp-e634bb6a)              | View       | `src/ui/views/AutomationView.svelte`                        |
| CMP-706A1152 | [OrganizeView](#cmp-706a1152)                | View       | `src/ui/views/OrganizeView.svelte`                          |
| CMP-46CDA9CC | [PlaygroundView](#cmp-46cda9cc)              | View       | `src/ui/views/PlaygroundView.svelte`                        |
| CMP-FF518D12 | [SettingsView](#cmp-ff518d12)                | View       | `src/ui/views/SettingsView.svelte`                          |
| CMP-8E08C261 | [AddressView](#cmp-8e08c261)                 | View       | `src/ui/views/addresses/AddressView.svelte`                 |
| CMP-756C04AD | [AddressesView](#cmp-756c04ad)               | View       | `src/ui/views/addresses/AddressesView.svelte`               |
| CMP-1B263EC0 | [AutofillView](#cmp-1b263ec0)                | View       | `src/ui/views/autofill/AutofillView.svelte`                 |
| CMP-09763B78 | [IdentitiesView](#cmp-09763b78)              | View       | `src/ui/views/autofill/IdentitiesView.svelte`               |
| CMP-9FE1009C | [LoginHealthScorecard](#cmp-9fe1009c)        | View       | `src/ui/views/autofill/LoginHealthScorecard.svelte`         |
| CMP-7F1AB946 | [SavedLoginsView](#cmp-7f1ab946)             | View       | `src/ui/views/autofill/SavedLoginsView.svelte`              |
| CMP-3A78E89E | [SitesView](#cmp-3a78e89e)                   | View       | `src/ui/views/autofill/SitesView.svelte`                    |
| CMP-FD4C8A2A | [MailView](#cmp-fd4c8a2a)                    | View       | `src/ui/views/mailbox/MailView.svelte`                      |
| CMP-D922DBA9 | [MailboxView](#cmp-d922dba9)                 | View       | `src/ui/views/mailbox/MailboxView.svelte`                   |
| CMP-D160938E | [AddressAccentColorsView](#cmp-d160938e)     | View       | `src/ui/views/settings/AddressAccentColorsView.svelte`      |
| CMP-B493D8F7 | [ConstantsSettingsView](#cmp-b493d8f7)       | View       | `src/ui/views/settings/ConstantsSettingsView.svelte`        |
| CMP-F2ACC649 | [DiagnosticsView](#cmp-f2acc649)             | View       | `src/ui/views/settings/DiagnosticsView.svelte`              |
| CMP-05937C2D | [HtmlRenderingSettingsView](#cmp-05937c2d)   | View       | `src/ui/views/settings/HtmlRenderingSettingsView.svelte`    |
| CMP-D9A97D28 | [KeyboardShortcutsView](#cmp-d9a97d28)       | View       | `src/ui/views/settings/KeyboardShortcutsView.svelte`        |
| CMP-EF534827 | [MailProviderView](#cmp-ef534827)            | View       | `src/ui/views/settings/MailProviderView.svelte`             |
| CMP-1F8D5CFF | [NavbarOrderSettingsView](#cmp-1f8d5cff)     | View       | `src/ui/views/settings/NavbarOrderSettingsView.svelte`      |
| CMP-935E39E7 | [PageZoomSettingsView](#cmp-935e39e7)        | View       | `src/ui/views/settings/PageZoomSettingsView.svelte`         |
| CMP-0CDB8744 | [StoragePerformanceView](#cmp-0cdb8744)      | View       | `src/ui/views/settings/StoragePerformanceView.svelte`       |
| CMP-9439E0B7 | [ToolbarSettingsView](#cmp-9439e0b7)         | View       | `src/ui/views/settings/ToolbarSettingsView.svelte`          |

## CMP-56DAE5F2

### App

Source: `src/entrypoints/app/App.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [AppLayout](#cmp-38fea4d7), [AppLoadingSkeleton](#cmp-87a6bf93).

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `$isLoading`

## CMP-E6E27375

### Popup

Source: `src/entrypoints/popup/Popup.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [AppLayout](#cmp-38fea4d7), [AppLoadingSkeleton](#cmp-87a6bf93).

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `$isLoading`

## CMP-7E5B06E0

### Sidepanel

Source: `src/entrypoints/sidepanel/Sidepanel.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [AppLayout](#cmp-38fea4d7), [AppLoadingSkeleton](#cmp-87a6bf93).

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `$isLoading`

## CMP-5E59E21B

### ActivityDashboardDialog

Source: `src/ui/blocks/activity/ActivityDashboardDialog.svelte`.

Static markup parents: [ActivityView](#cmp-038b2119).

Resolved child components: [ButtonGroup](#cmp-44d2843d), [ModalDialog](#cmp-27ddf4b4), [Btn](#cmp-52a3d2b4), [Checkbox](#cmp-2626574e), [IconButton](#cmp-9394f6d2).

| Property   | Contract                                                       | Default / initializer          | Evidence line |
| ---------- | -------------------------------------------------------------- | ------------------------------ | ------------- |
| `open`     | Required: `boolean`                                            | `Not specified in destructure` | 21            |
| `cards`    | Required: `ActivityCardPreference[]`                           | `Not specified in destructure` | 21            |
| `saving`   | Required: `boolean`                                            | `Not specified in destructure` | 21            |
| `onClose`  | Required: `() => void`                                         | `Not specified in destructure` | 21            |
| `onChange` | Required: `(cards: ActivityCardPreference[]) => Promise<void>` | `Not specified in destructure` | 21            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onchange`, `onclick`.

Named render regions: `footer`.

## CMP-185E7787

### ActivityExplorer

Source: `src/ui/blocks/activity/ActivityExplorer.svelte`.

Event action groups opt into first-visible/focus fitting while keeping all
buttons mounted. See [PERF-NAV-003](../04-engineering/Brave-Navigation-CPU.md#perf-nav-003--fit-offscreen-activity-actions-when-needed)
for initialization, keyboard and teardown behavior.

Static markup parents: [ActivityView](#cmp-038b2119).

Resolved child components: [ButtonGroup](#cmp-44d2843d), [ModalDialog](#cmp-27ddf4b4), [SearchFilterHeader](#cmp-7847dfff), [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4), [Checkbox](#cmp-2626574e), [Dropdown](#cmp-92db346b), [IconButton](#cmp-9394f6d2), [InputField](#cmp-81aec6ce), [Skeleton](#cmp-e858aedf).

| Property       | Contract                                                                                                               | Default / initializer          | Evidence line |
| -------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------- |
| `events`       | Required: `ActivityEvent[]`                                                                                            | `Not specified in destructure` | 47            |
| `history`      | Required: `ActivityHistory \| null`                                                                                    | `Not specified in destructure` | 48            |
| `loading`      | Required: `boolean`                                                                                                    | `Not specified in destructure` | 49            |
| `chartDay`     | Optional: `string \| null`                                                                                             | `null`                         | 50            |
| `chartHour`    | Optional: `number \| null`                                                                                             | `null`                         | 51            |
| `chartType`    | Optional: `string`                                                                                                     | `'all'`                        | 52            |
| `chartQuery`   | Optional: `string`                                                                                                     | `''`                           | 53            |
| `onClearChart` | Required: `() => void`                                                                                                 | `Not specified in destructure` | 54            |
| `onOpen`       | Optional: `(     event: ActivityEvent,     target: 'inbox' \| 'message' \| 'login' \| 'settings'   ) => Promise<void>` | `Not specified in destructure` | 55            |
| `titleFor`     | Required: `(type: ActivityEvent['type'], data: ActivityEvent['data']) => string`                                       | `Not specified in destructure` | 56            |
| `subtitleFor`  | Required: `(type: ActivityEvent['type'], data: ActivityEvent['data']) => string \| undefined`                          | `Not specified in destructure` | 57            |
| `iconFor`      | Required: `(type: ActivityEvent['type']) => KnownIconName`                                                             | `Not specified in destructure` | 58            |
| `timeFor`      | Required: `(timestamp: number) => string`                                                                              | `Not specified in destructure` | 59            |
| `onCopy`       | Required: `(otp: string) => Promise<void>`                                                                             | `Not specified in destructure` | 60            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `period === 'custom'`
- `chartDay \|\| chartHour !== null \|\| chartType !== 'all' \|\| chartQuery`
- `chartDay`
- `chartHour !== null`
- `chartCategoryKeys[chartType]`
- `history`
- `loading`
- `!rows.length`
- `event.type === 'otp_detected' && event.data.otp`
- `!event.data.otp.includes('•')`
- `details`
- `details.data.address`
- `details.data.website`
- `details.data.provider`
- `details.data.subject`
- `details.data.message`
- `details.data.errorCode`

## CMP-4651EC2A

### AddressCard

Source: `src/ui/blocks/addresses/AddressCard.svelte`.

Static markup parents: [AddressSelectorDrawer](#cmp-908be1f8).

Resolved child components: [MenuList](#cmp-2889ecdf), [Icon](#cmp-db89c013), [Avatar](#cmp-6476320f), [Badge](#cmp-7c77467f), [ProviderPill](#cmp-a9b404e0), [TagPill](#cmp-185ee600).

| Property             | Contract                                             | Default / initializer                                | Evidence line |
| -------------------- | ---------------------------------------------------- | ---------------------------------------------------- | ------------- |
| `account`            | Required: `Address`                                  | `Not specified in destructure`                       | 29            |
| `selectedEmail`      | Optional: `string`                                   | `''`                                                 | 30            |
| `isArchived`         | Optional: `boolean`                                  | `false`                                              | 31            |
| `onSelectAddress`    | Optional: `(address: string) => void`                | `() => {}`                                           | 32            |
| `onToggleAutoExtend` | Optional: `(account: Address) => void`               | `() => {}`                                           | 33            |
| `onArchiveAddress`   | Optional: `(account: Address) => void`               | `() => {}`                                           | 34            |
| `onUnarchiveAddress` | Optional: `(account: Address) => void`               | `() => {}`                                           | 35            |
| `onRemoveAddress`    | Optional: `(address: string) => void`                | `() => {}`                                           | 36            |
| `onRestoreAddress`   | Optional: `(address: string) => void`                | `() => {}`                                           | 37            |
| `onTagAddress`       | Optional: `(account: Address) => void`               | `() => {}`                                           | 38            |
| `onMarkAllRead`      | Optional: `(account: Address) => void`               | `(_account: Address) => {}`                          | 39            |
| `onMarkAllUnread`    | Optional: `(account: Address) => void`               | `(_account: Address) => {}`                          | 40            |
| `canMarkAllRead`     | Optional: `boolean`                                  | `undefined as boolean \| undefined`                  | 42            |
| `canMarkAllUnread`   | Optional: `boolean`                                  | `undefined as boolean \| undefined`                  | 43            |
| `accountEmails`      | Optional: `Email[]`                                  | `undefined as Email[] \| undefined`                  | 45            |
| `selected`           | Optional: `boolean`                                  | `false`                                              | 51            |
| `draggable`          | Optional: `boolean`                                  | `false`                                              | 52            |
| `onDragStart`        | Optional: `(e: DragEvent, account: Address) => void` | `() => {}`                                           | 53            |
| `onDragEnd`          | Optional: `() => void`                               | `() => {}`                                           | 54            |
| `onDrop`             | Optional: `(e: DragEvent) => void`                   | `() => {}`                                           | 55            |
| `isDragging`         | Optional: `boolean`                                  | `false`                                              | 56            |
| `isDropTarget`       | Optional: `boolean`                                  | `false`                                              | 57            |
| `hideInstanceBadge`  | Optional: `boolean`                                  | `false`                                              | 58            |
| `tagUsage`           | Optional: `Record<string, string[]>`                 | `undefined as Record<string, string[]> \| undefined` | 64            |
| `tagColors`          | Optional: `Record<string, string>`                   | `undefined as Record<string, string> \| undefined`   | 72            |
| `onEditAddress`      | Optional: `(account: Address) => void`               | `See inherited/named contract`                       | 98            |
| `isInAvailable`      | Optional: `boolean`                                  | `See inherited/named contract`                       | 99            |
| `isInUnavailable`    | Optional: `boolean`                                  | `See inherited/named contract`                       | 100           |

DOM event attributes: `onclick`, `ondragend`, `ondragover`, `ondragstart`, `ondrop`.

Conditional rendering predicates (evaluate in owning component state):

- `isSelected && !selected`
- `isDeletedAddress`
- `addressTagsList(account).length`
- `menuOpen`
- `isArchivedAddress`
- `!isDeletedAddress`
- `isDeletedAddress`
- `supportsAutoRenew && !isDeletedAddress`

Copy keys: `address.archivedExpiredAgo`, `address.archivedExpiredNoRenewAgo`, `address.archivedExpiresIn`, `address.expiredAgo`, `address.expiredNoRenewAgo`, `address.expiresIn`, `address.renewsIn`, `address.statusArchived`, `address.statusDeleted`, `address.statusLive`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-AC48C7B4

### AddressSelectorBar

Source: `src/ui/blocks/addresses/AddressSelectorBar.svelte`.

Static markup parents: [MailboxView](#cmp-d922dba9).

Resolved child components: [AddressSelectorDrawer](#cmp-908be1f8), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f).

| Property                | Contract                                                                                           | Default / initializer                                                                     | Evidence line |
| ----------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------- |
| `selectedEmail`         | Optional: `string`                                                                                 | `''`                                                                                      | 32            |
| `accounts`              | Optional: `Address[]`                                                                              | `[]`                                                                                      | 33            |
| `allAddresses`          | Optional: `Address[]`                                                                              | `[]`                                                                                      | 34            |
| `displayedEmail`        | Optional: `string`                                                                                 | `$bindable('')`                                                                           | 35            |
| `onSelectAddress`       | Optional: `(address: string) => void`                                                              | `() => {}`                                                                                | 36            |
| `onEditAddress`         | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 37            |
| `onCreateAddress`       | Optional: `(provider?: string, instanceId?: string) => void`                                       | `() => {}`                                                                                | 38            |
| `onNavigateToManage`    | Optional: `() => void`                                                                             | `() => {}`                                                                                | 39            |
| `onReloadAddresses`     | Optional: `() => Promise<void>`                                                                    | `async () => {}`                                                                          | 40            |
| `onToggleAutoExtend`    | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 41            |
| `onArchiveAddress`      | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 42            |
| `onUnarchiveAddress`    | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 43            |
| `onRemoveAddress`       | Optional: `(address: string) => void`                                                              | `() => {}`                                                                                | 44            |
| `onRestoreAddress`      | Optional: `(address: string) => void`                                                              | `() => {}`                                                                                | 45            |
| `onTagAddress`          | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 46            |
| `onManageTags`          | Optional: `() => void`                                                                             | `() => {}`                                                                                | 47            |
| `onMarkAllRead`         | Optional: `(account: Address) => void \| Promise<void>`                                            | `async (_account: Address) => {}`                                                         | 48            |
| `onMarkAllUnread`       | Optional: `(account: Address) => void \| Promise<void>`                                            | `async (_account: Address) => {}`                                                         | 49            |
| `dropdownOpen`          | Optional: `boolean`                                                                                | `false`                                                                                   | 50            |
| `onDropdownOpenChange`  | Optional: `(open: boolean) => void`                                                                | `() => {}`                                                                                | 51            |
| `showToast`             | Optional: `(message: string, type?: string, undo?: (() => void \| Promise<void>) \| null) => void` | `(_message: string, _type?: string, _undo?: (() => void \| Promise<void>) \| null) => {}` | 52            |
| `defaultDomain`         | Optional: `string`                                                                                 | `''`                                                                                      | 53            |
| `notificationsEnabled`  | Optional: `boolean`                                                                                | `true`                                                                                    | 55            |
| `onToggleNotifications` | Optional: `() => void`                                                                             | `() => {}`                                                                                | 56            |
| `gesturesEnabled`       | Optional: `boolean`                                                                                | `true`                                                                                    | 58            |

DOM event attributes: `onclick`, `oncontextmenu`, `ondblclick`, `onkeydown`, `onpointercancel`, `onpointerdown`, `onpointerup`.

Conditional rendering predicates (evaluate in owning component state):

- `currentAddress && currentLifecycleStatus !== 'deleted'`
- `isMultiDomain`
- `liveAddressesCount > 1`
- `currentAddress && currentLifecycleStatus !== 'deleted'`
- `currentLifecycleStatus === 'active'`
- `renewalInProgress`
- `pcfg?.expiry?.renewalLabel === 'autoExtend'`
- `currentLifecycleStatus === 'active'`
- `currentAddress.expiresAt`
- `renewable && currentAddress.autoExtend && renewalLabel === 'autoExtend'`
- `renewable && currentAddress.autoExtend`
- `currentLifecycleStatus === 'expired'`
- `currentAddress.accountStatus === 'archived' && !currentAddress.expiresAt`
- `currentAddress.archiveReason === 'auto-renew-failed' && currentAddress.lastFailureAt && currentAddress.autoExtend && currentAddress.nextRetryAt`
- `currentAddress.archiveReason === 'auto-extend-failed' && currentAddress.lastFailureAt && currentAddress.autoExtend && currentAddress.nextRetryAt`
- `currentAddress.archiveReason === 'manual' && currentAddress.autoExtend && currentAddress.lastFailureAt && currentAddress.nextRetryAt`
- `renewalLabel === 'autoExtend'`
- `currentAddress.accountStatus === 'archived' && currentAddress.autoExtend`
- `renewalLabel === 'autoExtend'`
- `currentAddress.archiveReason === 'expired'`
- `renewable && renewalLabel === 'autoExtend'`
- `renewable`
- `currentAddress.archiveReason === 'auto-renew-failed' && currentAddress.lastFailureAt`
- `currentAddress.archiveReason === 'auto-extend-failed' && currentAddress.lastFailureAt`
- `currentAddress.archiveReason === 'manual' && currentAddress.expiresAt && currentAddress.expiresAt <= currentTime`
- `renewable && renewalLabel === 'autoExtend'`
- `renewable`
- `currentAddress.expiresAt && currentAddress.expiresAt > currentTime`
- `!currentAddress.expiresAt`
- `notifSnoozeOpen`
- `selectedSnoozeOption === 'custom'`
- `snoozeUntil > Date.now()`

Copy keys: `addressView.domainChangeFailed`, `errors.storageWriteFailed`, `time.durationAgo`, `time.durationH`, `time.durationHM`, `toasts.domainChanged`, `toasts.emailAddressCopied`, `toasts.operationFailed`, `toasts.undoSuperseded`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-908BE1F8

### AddressSelectorDrawer

Source: `src/ui/blocks/addresses/AddressSelectorDrawer.svelte`.

Static markup parents: [AddressSelectorBar](#cmp-ac48c7b4).

Resolved child components: [AddressCard](#cmp-4651ec2a), [TagDialog](#cmp-2a02e3e8), [BottomSheet](#cmp-20f2a18e), [ButtonGroup](#cmp-44d2843d), [ModalDialog](#cmp-27ddf4b4), [SearchBar](#cmp-1b1b1d03), [Tabs](#cmp-d53e42db), [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

| Property             | Contract                                                                                           | Default / initializer                                                                     | Evidence line |
| -------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------- |
| `open`               | Optional: `boolean`                                                                                | `false`                                                                                   | 55            |
| `onClose`            | Optional: `() => void`                                                                             | `() => {}`                                                                                | 56            |
| `selectedEmail`      | Optional: `string`                                                                                 | `''`                                                                                      | 57            |
| `accounts`           | Optional: `Address[]`                                                                              | `[]`                                                                                      | 58            |
| `allAddresses`       | Optional: `Address[]`                                                                              | `[]`                                                                                      | 59            |
| `onSelectAddress`    | Optional: `(address: string) => void`                                                              | `() => {}`                                                                                | 60            |
| `onEditAddress`      | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 61            |
| `onCreateAddress`    | Optional: `(provider?: string, instanceId?: string) => void`                                       | `() => {}`                                                                                | 62            |
| `onNavigateToManage` | Optional: `() => void`                                                                             | `() => {}`                                                                                | 63            |
| `onReloadAddresses`  | Optional: `() => Promise<void>`                                                                    | `async () => {}`                                                                          | 64            |
| `onToggleAutoExtend` | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 65            |
| `onArchiveAddress`   | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 66            |
| `onUnarchiveAddress` | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 67            |
| `onRemoveAddress`    | Optional: `(address: string) => void`                                                              | `() => {}`                                                                                | 68            |
| `onRestoreAddress`   | Optional: `(address: string) => void`                                                              | `() => {}`                                                                                | 69            |
| `onTagAddress`       | Optional: `(account: Address) => void`                                                             | `() => {}`                                                                                | 70            |
| `onManageTags`       | Optional: `() => void`                                                                             | `() => {}`                                                                                | 71            |
| `onMarkAllRead`      | Optional: `(account: Address) => void \| Promise<void>`                                            | `async (_account: Address) => {}`                                                         | 72            |
| `onMarkAllUnread`    | Optional: `(account: Address) => void \| Promise<void>`                                            | `async (_account: Address) => {}`                                                         | 73            |
| `showToast`          | Optional: `(message: string, type?: string, undo?: (() => void \| Promise<void>) \| null) => void` | `(_message: string, _type?: string, _undo?: (() => void \| Promise<void>) \| null) => {}` | 74            |

DOM event attributes: `onchange`, `onclick`, `ondragenter`, `ondragleave`, `ondragover`, `ondrop`, `onkeydown`, `onpointerdown`.

Conditional rendering predicates (evaluate in owning component state):

- `presentation !== 'bottomSheet'`
- `openSection === 'live'`
- `openSection === 'inactive'`
- `!availableCollapsed && accountsByCategory.available.length > 0`
- `!unavailableCollapsed && accountsByCategory.unavailable.length > 0`
- `marqueeActive && marqueeRect`
- `tagDialogOpen && tagTargetAddress`
- `open`
- `presentation === 'bottomSheet'`
- `crossTabPrompt`
- `prompt.direction === 'toInactive'`
- `prompt.direction === 'toLiveRenew'`
- `actionDropPrompt`
- `prompt.action === 'archive'`
- `prompt.action === 'delete'`
- `prompt.action === 'tag'`

Named render regions: `addressSection`, `selectorPane`, `footer`, `footer`.

Copy keys: `address.cannotActivateExpiredNoRenew`, `toasts.tagSaveFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-5E2E507D

### AttachmentLibraryDialog

Source: `src/ui/blocks/dialogs/AttachmentLibraryDialog.svelte`.

Static markup parents: [MailboxView](#cmp-d922dba9).

Resolved child components: [ActiveFilterChips](#cmp-b0becd4d), [AppLoadingSkeleton](#cmp-87a6bf93), [ButtonGroup](#cmp-44d2843d), [EmptyState](#cmp-cc5f8b2a), [MessageSourcePreview](#cmp-b1bfe1ed), [ModalDialog](#cmp-27ddf4b4), [SearchFilterHeader](#cmp-7847dfff), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f), [Btn](#cmp-52a3d2b4), [Dropdown](#cmp-92db346b).

| Property  | Contract               | Default / initializer          | Evidence line |
| --------- | ---------------------- | ------------------------------ | ------------- |
| `onClose` | Required: `() => void` | `Not specified in destructure` | 34            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `loading`
- `failed`
- `filtered.length === 0`
- `entry.archived`
- `entry.fileType`
- `entry.message.subject`
- `!attachmentDownloadUrl(entry.attachment?.downloadUrl)`
- `attachmentDownloadUrl(entry.attachment?.downloadUrl)`
- `limit < filtered.length`
- `source`

Copy keys: `attachmentLibrary.allInboxes`, `attachmentLibrary.allTypes`, `attachmentLibrary.downloadFailed`, `attachmentLibrary.fileType`, `attachmentLibrary.inbox`, `attachmentLibrary.loadFailed`, `common.search`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-FDCFE9EF

### ConfirmDialog

Source: `src/ui/blocks/dialogs/ConfirmDialog.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4), [ActivityView](#cmp-038b2119), [AutomationView](#cmp-e634bb6a), [OrganizeView](#cmp-706a1152), [SettingsView](#cmp-ff518d12), [SavedLoginsView](#cmp-7f1ab946), [ConstantsSettingsView](#cmp-b493d8f7), [KeyboardShortcutsView](#cmp-d9a97d28).

Resolved child components: [ButtonGroup](#cmp-44d2843d), [ModalDialog](#cmp-27ddf4b4), [Btn](#cmp-52a3d2b4).

| Property           | Contract                                                                                                                                                                                                                          | Default / initializer          | Evidence line |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------- |
| `confirmDialog`    | Required: `{     message: string;     onConfirm: () => void;     title?: string;     confirmLabel?: string;     secondaryLabel?: string;     onSecondary?: () => void;     note?: string;     destructive?: boolean;   } \| null` | `Not specified in destructure` | 21            |
| `confirmDialogRef` | Optional: `HTMLElement \| null`                                                                                                                                                                                                   | `$bindable(null)`              | 21            |
| `onClose`          | Required: `() => void`                                                                                                                                                                                                            | `Not specified in destructure` | 21            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `confirmDialog`
- `confirmDialog.note`
- `confirmDialog.onSecondary && confirmDialog.secondaryLabel`

Named render regions: `footer`.

## CMP-D7C2F2FD

### CreateAddressDialog

Source: `src/ui/blocks/dialogs/CreateAddressDialog.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [ModalDialog](#cmp-27ddf4b4), [Dropdown](#cmp-92db346b).

| Property         | Contract                                                                             | Default / initializer          | Evidence line |
| ---------------- | ------------------------------------------------------------------------------------ | ------------------------------ | ------------- |
| `open`           | Required: `boolean`                                                                  | `Not specified in destructure` | 21            |
| `onClose`        | Required: `() => void`                                                               | `Not specified in destructure` | 21            |
| `onCreate`       | Required: `(type: 'random' \| 'custom', username?: string, domain?: string) => void` | `Not specified in destructure` | 21            |
| `providerConfig` | Optional: `ProviderConfig`                                                           | `Not specified in destructure` | 21            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onchange`, `onclick`, `oninput`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `supportsCustomEmail`
- `inboxType === 'custom'`
- `domains.length > 1`
- `domains.length > 1`
- `validationError`
- `domains.length > 1 && inboxType === 'random'`

Named render regions: `footer`.

## CMP-EE72662B

### ExportBackupDialog

Source: `src/ui/blocks/dialogs/ExportBackupDialog.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [Icon](#cmp-db89c013), [IconButton](#cmp-9394f6d2).

| Property    | Contract                               | Default / initializer   | Evidence line |
| ----------- | -------------------------------------- | ----------------------- | ------------- |
| `open`      | Optional: `boolean`                    | `false`                 | 35            |
| `onClose`   | Optional: `() => void`                 | `() => {}`              | 36            |
| `onSuccess` | Optional: `(message?: string) => void` | `(_msg?: string) => {}` | 37            |
| `onError`   | Optional: `(message: string) => void`  | `(_msg: string) => {}`  | 38            |

DOM event attributes: `onchange`, `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `open`
- `!isProcessing`
- `isDone`
- `showPasswordNudge`
- `preview`
- `cat.id === 'identities'`
- `cat.id === 'savedLogins'`
- `cat.id === 'addresses'`
- `cat.id === 'filters'`
- `cat.id === 'mailboxRules'`
- `cat.id === 'siteRules'`
- `preview && selectedCategories.length > 0`
- `secretsWarning`
- `vaultLocked && !excludeSecrets && (selected.savedLogins \|\| selected.identities)`
- `webdavSettings?.url`
- `usePassword`
- `passwordError`
- `!isDone`

Copy keys: `backup.selectAtLeastOne`, `backup.vaultLockedWarning`, `errors.backupPasswordTooShort`, `preferences.passwordsDoNotMatch`, `toasts.dataExportedSuccessfully`, `webdav.uploadFailed`, `webdav.uploadSuccess`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-9974868A

### ExportWizardDialog

Source: `src/ui/blocks/dialogs/ExportWizardDialog.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

| Property          | Contract                                      | Default / initializer           | Evidence line |
| ----------------- | --------------------------------------------- | ------------------------------- | ------------- |
| `open`            | Optional: `boolean`                           | `false`                         | 15            |
| `account`         | Optional: `Address \| null`                   | `null as Address \| null`       | 16            |
| `messages`        | Optional: `Email[]`                           | `[] as Email[]`                 | 17            |
| `onClose`         | Optional: `() => void`                        | `() => {}`                      | 18            |
| `onExecuteExport` | Optional: `(format: string) => Promise<void>` | `async (_format: string) => {}` | 19            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `isDone`
- `isProcessing`
- `exportError`
- `selectedFormat === 'json'`
- `selectedFormat === 'eml'`
- `selectedFormat === 'mbox'`
- `isDone`
- `exportError && !isProcessing`
- `!isProcessing`

Named render regions: `footer`.

## CMP-A19C87A7

### ImportBackupDialog

Source: `src/ui/blocks/dialogs/ImportBackupDialog.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

| Property        | Contract                                                       | Default / initializer                                | Evidence line |
| --------------- | -------------------------------------------------------------- | ---------------------------------------------------- | ------------- |
| `open`          | Optional: `boolean`                                            | `false`                                              | 38            |
| `onClose`       | Optional: `() => void`                                         | `() => {}`                                           | 39            |
| `onSuccess`     | Optional: `(summary?: string, result?: ImportSummary) => void` | `(_summary?: string, _result?: ImportSummary) => {}` | 40            |
| `onError`       | Optional: `(message: string) => void`                          | `(_msg: string) => {}`                               | 41            |
| `loadAddresses` | Optional: `() => Promise<void>`                                | `async () => {}`                                     | 42            |

DOM event attributes: `onchange`, `onclick`, `ondragenter`, `ondragleave`, `ondragover`, `ondrop`, `onerror`, `onkeydown`, `onload`.

Conditional rendering predicates (evaluate in owning component state):

- `!isDone`
- `isDone`
- `undecryptableCount > 0`
- `reauthQueue.length > 0`
- `item.status === 'done'`
- `item.status === 'working'`
- `item.status === 'failed'`
- `reauthPending > 0`
- `reauthAllDone`
- `step === 1`
- `parseError`
- `fileName`
- `fileBytes`
- `needsPassword && parsed?.kind === 'encrypted'`
- `step === 2 && payload && inspection`
- `inspection.exportDate \|\| inspection.version`
- `inspection.version`
- `inspection.exportDate`
- `inspection.approximateBytes`
- `inspection.secretsExcluded`
- `inspection.counts.addressesTotal > 0`
- `categoryCountLabel(cat)`
- `selected.addresses && presentCategories.includes('addresses')`
- `expiredMode === 'all' && inspection.counts.addressesExpiredNonRenewable > 0`
- `expiredMode === 'skip' && inspection.counts.addressesExpired > 0`
- `dryRun`
- `dryRun.secretsImportBlocked`
- `dryRun.secretsDroppable > 0`
- `step === 3 && dryRun`
- `selected.addresses`
- `dryRun.newIdentities \|\| dryRun.skippedExistingIdentities`
- `conflictPolicy === 'replace'`
- `dryRun.secretsImportBlocked`
- `dryRun.secretsDroppable > 0`
- `importError`
- `isDone`
- `step === 1`
- `step === 2`
- `showClipboardFallback`

Named render regions: `importFooter`, `footer`.

Copy keys: `backup.clipboardEmpty`, `backup.emptyBackup`, `backup.fileTooLarge`, `backup.keyMismatchWarning`, `backup.keyReencryptedNote`, `backup.secretsDroppedWarning`, `backup.selectAtLeastOne`, `backup.summaryAddresses`, `backup.summaryIdentities`, `backup.summaryLogins`, `backup.summarySkippedExpired`, `backup.undecryptableSecretsWarning`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-D95AD75D

### MasterPasswordModal

Source: `src/ui/blocks/dialogs/MasterPasswordModal.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [Icon](#cmp-db89c013), [IconButton](#cmp-9394f6d2), [InputField](#cmp-81aec6ce).

| Property    | Contract                                                                                                              | Default / initializer                                                         | Evidence line |
| ----------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------- |
| `isOpen`    | Optional: `boolean`                                                                                                   | `false`                                                                       | 14            |
| `mode`      | Optional: `'setup' \| 'change' \| 'switch' \| 'rotate'`                                                               | `'setup'`                                                                     | 21            |
| `vaultMode` | Optional: `'standard' \| 'password' \| 'biometrics'`                                                                  | `'standard'`                                                                  | 23            |
| `preflight` | Optional: `{ migratable: number; undecryptable: number; checked: boolean } \| null`                                   | `null`                                                                        | 25            |
| `onClose`   | Optional: `() => void`                                                                                                | `() => {}`                                                                    | 26            |
| `onSave`    | Optional: `(payload: {     currentPassword?: string;     newPassword: string;   }) => boolean \| Promise<boolean>`    | `async (_payload: { currentPassword?: string; newPassword: string }) => true` | 27            |
| `onVerify`  | Optional: `(     password: string   ) => 'ok' \| 'wrong' \| 'locked-out' \| Promise<'ok' \| 'wrong' \| 'locked-out'>` | `async (_password: string) => 'wrong' as const`                               | 28            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `isOpen`
- `error`
- `phase === 'verify'`
- `!biometricRotate`
- `mode === 'rotate' && preflight`
- `preflight.undecryptable > 0`
- `mode === 'change' \|\| (mode === 'rotate' && vaultMode === 'password')`
- `mode !== 'rotate'`

Copy keys: `preferences.masterPasswordFailed`, `settings.masterPasswordCurrentRequired`, `settings.masterPasswordMismatch`, `settings.masterPasswordTooShort`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-2829ED37

### QrDialog

Source: `src/ui/blocks/dialogs/QrDialog.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013).

| Property        | Contract                              | Default / initializer          | Evidence line |
| --------------- | ------------------------------------- | ------------------------------ | ------------- |
| `open`          | Required: `boolean`                   | `Not specified in destructure` | 19            |
| `selectedEmail` | Required: `string`                    | `Not specified in destructure` | 20            |
| `qrCanvas`      | Optional: `HTMLCanvasElement \| null` | `$bindable(null)`              | 21            |
| `onClose`       | Required: `() => void`                | `Not specified in destructure` | 22            |
| `onDownload`    | Required: `() => void`                | `Not specified in destructure` | 23            |
| `onCopyImage`   | Required: `() => void`                | `Not specified in destructure` | 24            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `generationError`

Named render regions: `footer`.

## CMP-2D5ECC7C

### RelatedMessagesDialog

Source: `src/ui/blocks/dialogs/RelatedMessagesDialog.svelte`.

Static markup parents: [SavedLoginsView](#cmp-7f1ab946).

Resolved child components: [ActiveFilterChips](#cmp-b0becd4d), [AppLoadingSkeleton](#cmp-87a6bf93), [EmptyState](#cmp-cc5f8b2a), [MessageSourcePreview](#cmp-b1bfe1ed), [ModalDialog](#cmp-27ddf4b4), [SearchFilterHeader](#cmp-7847dfff), [Badge](#cmp-7c77467f), [Btn](#cmp-52a3d2b4), [Dropdown](#cmp-92db346b).

| Property  | Contract                                                      | Default / initializer          | Evidence line |
| --------- | ------------------------------------------------------------- | ------------------------------ | ------------- |
| `login`   | Required: `Pick<CredentialsHistoryItem, 'domain' \| 'email'>` | `Not specified in destructure` | 32            |
| `onClose` | Required: `() => void`                                        | `Not specified in destructure` | 33            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `loading`
- `failed`
- `filtered.length === 0`
- `entry.archived`
- `limit < filtered.length`
- `source`

Copy keys: `common.search`, `relatedMessages.all`, `relatedMessages.category`, `relatedMessages.loadFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-2A02E3E8

### TagDialog

Source: `src/ui/blocks/dialogs/TagDialog.svelte`.

Static markup parents: [AddressSelectorDrawer](#cmp-908be1f8), [AddressesSplitView](#cmp-a363f279), [AppShell](#cmp-2b0910b4), [MailboxView](#cmp-d922dba9).

Resolved child components: [ColorPicker](#cmp-e9fdb15f), [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013), [TagPill](#cmp-185ee600).

| Property          | Contract                                                              | Default / initializer          | Evidence line |
| ----------------- | --------------------------------------------------------------------- | ------------------------------ | ------------- |
| `open`            | Required: `boolean`                                                   | `Not specified in destructure` | 44            |
| `currentTag`      | Required: `string \| null`                                            | `Not specified in destructure` | 45            |
| `currentTagColor` | Required: `string \| null`                                            | `Not specified in destructure` | 46            |
| `currentTags`     | Optional: `Array<{ name: string; color: string }>`                    | `[]`                           | 47            |
| `existingTags`    | Required: `string[]`                                                  | `Not specified in destructure` | 48            |
| `tagColors`       | Required: `Record<string, string>`                                    | `Not specified in destructure` | 49            |
| `tagAddresses`    | Optional: `Record<string, string[]>`                                  | `{}`                           | 50            |
| `onClose`         | Required: `() => void`                                                | `Not specified in destructure` | 51            |
| `onManageTags`    | Optional: `() => void`                                                | `Not specified in destructure` | 52            |
| `onSaveTags`      | Required: `(tags: Array<{ name: string; color: string }>) => unknown` | `Not specified in destructure` | 53            |
| `portal`          | Optional: `boolean`                                                   | `true`                         | 54            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `oninput`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `onManageTags`
- `chosenSwatch === c`
- `recolorsExistingTag`
- `selectedTags.length > 0`
- `availableExistingTags.length > 0`

Named render regions: `headerActions`, `footer`.

Copy keys: `common.addTag`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-B12CBB4C

### ClipboardCountdown

Source: `src/ui/blocks/feedback/ClipboardCountdown.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: None.

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `latest`
- `waiting`

## CMP-9D8D0820

### OfflineBanner

Source: `src/ui/blocks/feedback/OfflineBanner.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract               | Default / initializer | Evidence line |
| ----------- | ---------------------- | --------------------- | ------------- |
| `onDismiss` | Optional: `() => void` | `() => {}`            | 5             |

DOM event attributes: `onclick`.

## CMP-1149F829

### Toast

Source: `src/ui/blocks/feedback/Toast.svelte`.

Static markup parents: [ToastContainer](#cmp-9f89753f).

Resolved child components: [Icon](#cmp-db89c013).

| Property  | Contract                         | Default / initializer          | Evidence line |
| --------- | -------------------------------- | ------------------------------ | ------------- |
| `toast`   | Required: `Toast`                | `Not specified in destructure` | 14            |
| `onClose` | Required: `(id: string) => void` | `Not specified in destructure` | 14            |

DOM event attributes: `onclick`, `onfocusin`, `onfocusout`.

Conditional rendering predicates (evaluate in owning component state):

- `visible`
- `toast.type === 'success'`
- `toast.type === 'error'`
- `toast.type === 'warning'`
- `toast.type === 'expired'`
- `toast.type === 'archived'`
- `toast.type === 'deleted'`
- `toast.type === 'copy'`
- `toast.type === 'auto-renew'`
- `toast.type === 'back'`
- `toast.type === 'chart'`
- `toast.type === 'bell'`
- `toast.type === 'chevron-down'`
- `toast.type === 'chevron-up'`
- `toast.type === 'download'`
- `toast.type === 'edit'`
- `toast.type === 'envelope'`
- `toast.type === 'filter'`
- `toast.type === 'flame'`
- `toast.type === 'github'`
- `toast.type === 'globe'`
- `toast.type === 'inbox'`
- `toast.type === 'lock'`
- `toast.type === 'mail'`
- `toast.type === 'monitor'`
- `toast.type === 'moon'`
- `toast.type === 'plus'`
- `toast.type === 'qr'`
- `toast.type === 'refresh'`
- `toast.type === 'search'`
- `toast.type === 'settings'`
- `toast.type === 'shield'`
- `toast.type === 'sun'`
- `toast.type === 'tag'`
- `toast.type === 'user'`
- `toast.undoAction`

## CMP-9F89753F

### ToastContainer

Source: `src/ui/blocks/feedback/ToastContainer.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4), [SettingsView](#cmp-ff518d12), [MailProviderView](#cmp-ef534827).

Resolved child components: [Toast](#cmp-1149f829).

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: None found.

## CMP-F7E58A47

### AddressDetailPane

Source: `src/ui/blocks/layout/AddressDetailPane.svelte`.

Static markup parents: [AddressesSplitView](#cmp-a363f279), [AppShell](#cmp-2b0910b4).

Resolved child components: [ViewFallback](#cmp-13ebcebb).

| Property                 | Contract                                                | Default / initializer          | Evidence line |
| ------------------------ | ------------------------------------------------------- | ------------------------------ | ------------- |
| `mode`                   | Required: `DetailMode`                                  | `Not specified in destructure` | 16            |
| `currentEmailDetail`     | Required: `Address \| null`                             | `Not specified in destructure` | 17            |
| `emails`                 | Required: `Email[]`                                     | `Not specified in destructure` | 18            |
| `savedLogins`            | Required: `CredentialsHistoryItem[]`                    | `Not specified in destructure` | 19            |
| `loading`                | Optional: `boolean`                                     | `false`                        | 20            |
| `onBack`                 | Required: `() => void`                                  | `Not specified in destructure` | 21            |
| `onNavigateToMailbox`    | Required: `() => void \| Promise<void>`                 | `Not specified in destructure` | 22            |
| `onOpenMessageDetail`    | Required: `(thread: Email[]) => void`                   | `Not specified in destructure` | 23            |
| `onRefreshMessages`      | Required: `() => void \| Promise<void>`                 | `Not specified in destructure` | 24            |
| `onExportEmail`          | Required: `() => void`                                  | `Not specified in destructure` | 25            |
| `onAddressDomainChanged` | Required: `(address: string) => void \| Promise<void>`  | `Not specified in destructure` | 26            |
| `onArchiveAddress`       | Required: `(account: Address) => void \| Promise<void>` | `Not specified in destructure` | 27            |
| `onUnarchiveAddress`     | Required: `(account: Address) => void \| Promise<void>` | `Not specified in destructure` | 28            |
| `onRemoveAddress`        | Required: `(address: string) => void \| Promise<void>`  | `Not specified in destructure` | 29            |
| `onToggleAutoExtend`     | Required: `(account: Address) => void \| Promise<void>` | `Not specified in destructure` | 30            |
| `onExtendAddress`        | Required: `(account: Address) => void \| Promise<void>` | `Not specified in destructure` | 31            |
| `onOpenTagDialog`        | Required: `() => void`                                  | `Not specified in destructure` | 32            |
| `onOpenQrDialog`         | Required: `(email: string) => void`                     | `Not specified in destructure` | 33            |
| `onOpenSavedLogins`      | Required: `(email: string, domain?: string) => void`    | `Not specified in destructure` | 34            |
| `onOpenSite`             | Optional: `(domain: string) => void`                    | `Not specified in destructure` | 35            |
| `onOpenIdentities`       | Required: `(email: string) => void`                     | `Not specified in destructure` | 36            |
| `showToast`              | Required: `ToastFn`                                     | `Not specified in destructure` | 37            |
| `tagUsage`               | Optional: `Record<string, string[]>`                    | `{}`                           | 38            |
| `tagColors`              | Optional: `Record<string, string>`                      | `{}`                           | 39            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `addressView.component`

## CMP-575B11E0

### AddressesListPane

Source: `src/ui/blocks/layout/AddressesListPane.svelte`.

Static markup parents: [AddressesSplitView](#cmp-a363f279).

Resolved child components: [ViewFallback](#cmp-13ebcebb).

| Property                 | Contract                                        | Default / initializer          | Evidence line |
| ------------------------ | ----------------------------------------------- | ------------------------------ | ------------- |
| `onBack`                 | Type from named/inherited contract or inference | `Not specified in destructure` | 7             |
| `mgmtTab`                | Type from named/inherited contract or inference | `Not specified in destructure` | 8             |
| `mgmtSearch`             | Type from named/inherited contract or inference | `Not specified in destructure` | 9             |
| `selectedAddresses`      | Type from named/inherited contract or inference | `Not specified in destructure` | 10            |
| `mgmtAddresses`          | Type from named/inherited contract or inference | `Not specified in destructure` | 11            |
| `allAddresses`           | Type from named/inherited contract or inference | `Not specified in destructure` | 12            |
| `allSelected`            | Type from named/inherited contract or inference | `Not specified in destructure` | 13            |
| `loadingAddresses`       | Type from named/inherited contract or inference | `Not specified in destructure` | 14            |
| `storedEmails`           | Type from named/inherited contract or inference | `Not specified in destructure` | 15            |
| `preExpiryWindowMinutes` | Type from named/inherited contract or inference | `Not specified in destructure` | 16            |
| `onTabChange`            | Type from named/inherited contract or inference | `Not specified in destructure` | 17            |
| `onSearchChange`         | Type from named/inherited contract or inference | `Not specified in destructure` | 18            |
| `onScrollDirection`      | Type from named/inherited contract or inference | `Not specified in destructure` | 19            |
| `onToggleSelectAll`      | Type from named/inherited contract or inference | `Not specified in destructure` | 20            |
| `onToggleSelect`         | Type from named/inherited contract or inference | `Not specified in destructure` | 21            |
| `onArchiveSelected`      | Type from named/inherited contract or inference | `Not specified in destructure` | 22            |
| `onUnarchiveSelected`    | Type from named/inherited contract or inference | `Not specified in destructure` | 23            |
| `onDeleteSelected`       | Type from named/inherited contract or inference | `Not specified in destructure` | 24            |
| `onExportSelected`       | Type from named/inherited contract or inference | `Not specified in destructure` | 25            |
| `onMarkSelectedRead`     | Type from named/inherited contract or inference | `Not specified in destructure` | 26            |
| `onMarkSelectedUnread`   | Type from named/inherited contract or inference | `Not specified in destructure` | 27            |
| `onTagSelected`          | Type from named/inherited contract or inference | `Not specified in destructure` | 28            |
| `onOpenAddressView`      | Type from named/inherited contract or inference | `Not specified in destructure` | 29            |
| `onArchiveAddress`       | Type from named/inherited contract or inference | `Not specified in destructure` | 30            |
| `onUnarchiveAddress`     | Type from named/inherited contract or inference | `Not specified in destructure` | 31            |
| `onDeleteAddresses`      | Type from named/inherited contract or inference | `Not specified in destructure` | 32            |
| `onArchiveAddresses`     | Type from named/inherited contract or inference | `Not specified in destructure` | 33            |
| `onUnarchiveAddresses`   | Type from named/inherited contract or inference | `Not specified in destructure` | 34            |
| `onRenewAddresses`       | Type from named/inherited contract or inference | `Not specified in destructure` | 35            |
| `onExportAddressEmails`  | Type from named/inherited contract or inference | `Not specified in destructure` | 36            |
| `onGenerateNewAddress`   | Type from named/inherited contract or inference | `Not specified in destructure` | 37            |
| `onEditAddress`          | Type from named/inherited contract or inference | `Not specified in destructure` | 38            |
| `onExtendAddress`        | Type from named/inherited contract or inference | `Not specified in destructure` | 39            |
| `onToggleAutoExtend`     | Type from named/inherited contract or inference | `Not specified in destructure` | 40            |
| `onTagAddress`           | Type from named/inherited contract or inference | `Not specified in destructure` | 41            |
| `onMarkAddressAllRead`   | Type from named/inherited contract or inference | `Not specified in destructure` | 42            |
| `onMarkAddressAllUnread` | Type from named/inherited contract or inference | `Not specified in destructure` | 43            |
| `onReorderAddresses`     | Type from named/inherited contract or inference | `Not specified in destructure` | 44            |
| `highlightAddress`       | Type from named/inherited contract or inference | `Not specified in destructure` | 45            |

Named property contract: `AddressListPaneProps`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `addressesView.component`

## CMP-A363F279

### AddressesSplitView

Source: `src/ui/blocks/layout/AddressesSplitView.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [TagDialog](#cmp-2a02e3e8), [AddressDetailPane](#cmp-f7e58a47), [AddressesListPane](#cmp-575b11e0), [SplitPaneEmptyState](#cmp-9987b809), [SplitViewShell](#cmp-7ff26214).

| Property                   | Contract                                        | Default / initializer          | Evidence line |
| -------------------------- | ----------------------------------------------- | ------------------------------ | ------------- |
| `layoutSplit`              | Type from named/inherited contract or inference | `Not specified in destructure` | 13            |
| `layoutVerticalSplit`      | Type from named/inherited contract or inference | `Not specified in destructure` | 14            |
| `splitModeFlash`           | Type from named/inherited contract or inference | `Not specified in destructure` | 15            |
| `showSplitPane`            | Type from named/inherited contract or inference | `Not specified in destructure` | 16            |
| `splitPaneCollapsed`       | Type from named/inherited contract or inference | `Not specified in destructure` | 17            |
| `hideDetailWhileSelecting` | Type from named/inherited contract or inference | `false`                        | 18            |
| `splitListWidthPx`         | Type from named/inherited contract or inference | `Not specified in destructure` | 19            |
| `currentEmailDetail`       | Type from named/inherited contract or inference | `Not specified in destructure` | 20            |
| `emails`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 21            |
| `savedLogins`              | Type from named/inherited contract or inference | `Not specified in destructure` | 22            |
| `loading`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 23            |
| `mgmtTab`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 24            |
| `mgmtSearch`               | Type from named/inherited contract or inference | `Not specified in destructure` | 25            |
| `selectedAddresses`        | Type from named/inherited contract or inference | `Not specified in destructure` | 26            |
| `mgmtAddresses`            | Type from named/inherited contract or inference | `Not specified in destructure` | 27            |
| `allAddresses`             | Type from named/inherited contract or inference | `Not specified in destructure` | 28            |
| `allSelected`              | Type from named/inherited contract or inference | `Not specified in destructure` | 29            |
| `loadingAddresses`         | Type from named/inherited contract or inference | `Not specified in destructure` | 30            |
| `allStoredEmails`          | Type from named/inherited contract or inference | `Not specified in destructure` | 31            |
| `autoRenewWindowMinutes`   | Type from named/inherited contract or inference | `Not specified in destructure` | 32            |
| `addressViewTagDialogOpen` | Type from named/inherited contract or inference | `Not specified in destructure` | 33            |
| `addressViewTagTarget`     | Type from named/inherited contract or inference | `Not specified in destructure` | 34            |
| `addressViewTagTargets`    | Type from named/inherited contract or inference | `Not specified in destructure` | 35            |
| `allExistingTags`          | Type from named/inherited contract or inference | `Not specified in destructure` | 36            |
| `allTagColors`             | Type from named/inherited contract or inference | `Not specified in destructure` | 37            |
| `allTagAddresses`          | Type from named/inherited contract or inference | `Not specified in destructure` | 38            |
| `highlightAddress`         | Type from named/inherited contract or inference | `Not specified in destructure` | 39            |
| `onBack`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 40            |
| `onTabChange`              | Type from named/inherited contract or inference | `Not specified in destructure` | 41            |
| `onSearchChange`           | Type from named/inherited contract or inference | `Not specified in destructure` | 42            |
| `onScrollDirection`        | Type from named/inherited contract or inference | `Not specified in destructure` | 43            |
| `onToggleSelectAll`        | Type from named/inherited contract or inference | `Not specified in destructure` | 44            |
| `onToggleSelect`           | Type from named/inherited contract or inference | `Not specified in destructure` | 45            |
| `onArchiveSelected`        | Type from named/inherited contract or inference | `Not specified in destructure` | 46            |
| `onUnarchiveSelected`      | Type from named/inherited contract or inference | `Not specified in destructure` | 47            |
| `onDeleteSelected`         | Type from named/inherited contract or inference | `Not specified in destructure` | 48            |
| `onExportSelected`         | Type from named/inherited contract or inference | `Not specified in destructure` | 49            |
| `onMarkSelectedRead`       | Type from named/inherited contract or inference | `Not specified in destructure` | 50            |
| `onMarkSelectedUnread`     | Type from named/inherited contract or inference | `Not specified in destructure` | 51            |
| `onTagSelected`            | Type from named/inherited contract or inference | `Not specified in destructure` | 52            |
| `onOpenAddressView`        | Type from named/inherited contract or inference | `Not specified in destructure` | 53            |
| `onArchiveAddress`         | Type from named/inherited contract or inference | `Not specified in destructure` | 54            |
| `onUnarchiveAddress`       | Type from named/inherited contract or inference | `Not specified in destructure` | 55            |
| `onDeleteAddresses`        | Type from named/inherited contract or inference | `Not specified in destructure` | 56            |
| `onArchiveAddresses`       | Type from named/inherited contract or inference | `Not specified in destructure` | 57            |
| `onUnarchiveAddresses`     | Type from named/inherited contract or inference | `Not specified in destructure` | 58            |
| `onRenewAddresses`         | Type from named/inherited contract or inference | `Not specified in destructure` | 59            |
| `onExportAddressEmails`    | Type from named/inherited contract or inference | `Not specified in destructure` | 60            |
| `onGenerateNewAddress`     | Type from named/inherited contract or inference | `Not specified in destructure` | 61            |
| `onEditAddress`            | Type from named/inherited contract or inference | `Not specified in destructure` | 62            |
| `onExtendAddress`          | Type from named/inherited contract or inference | `Not specified in destructure` | 63            |
| `onToggleAutoExtend`       | Type from named/inherited contract or inference | `Not specified in destructure` | 64            |
| `onTagAddress`             | Type from named/inherited contract or inference | `Not specified in destructure` | 65            |
| `onMarkAddressAllRead`     | Type from named/inherited contract or inference | `Not specified in destructure` | 66            |
| `onMarkAddressAllUnread`   | Type from named/inherited contract or inference | `Not specified in destructure` | 67            |
| `onReorderAddresses`       | Type from named/inherited contract or inference | `Not specified in destructure` | 68            |
| `onOpenMessageDetail`      | Type from named/inherited contract or inference | `Not specified in destructure` | 69            |
| `onDetailBack`             | Type from named/inherited contract or inference | `Not specified in destructure` | 70            |
| `onRefreshMessages`        | Type from named/inherited contract or inference | `Not specified in destructure` | 71            |
| `onExportEmail`            | Type from named/inherited contract or inference | `Not specified in destructure` | 72            |
| `onAddressDomainChanged`   | Type from named/inherited contract or inference | `Not specified in destructure` | 73            |
| `onNavigateToMailbox`      | Type from named/inherited contract or inference | `Not specified in destructure` | 74            |
| `onRemoveAddress`          | Type from named/inherited contract or inference | `Not specified in destructure` | 75            |
| `onToggleDetailAutoExtend` | Type from named/inherited contract or inference | `Not specified in destructure` | 76            |
| `onExtendDetailAddress`    | Type from named/inherited contract or inference | `Not specified in destructure` | 77            |
| `onOpenDetailTagDialog`    | Type from named/inherited contract or inference | `Not specified in destructure` | 78            |
| `onOpenQrDialog`           | Type from named/inherited contract or inference | `Not specified in destructure` | 79            |
| `onOpenSavedLogins`        | Type from named/inherited contract or inference | `Not specified in destructure` | 80            |
| `onOpenSite`               | Type from named/inherited contract or inference | `Not specified in destructure` | 81            |
| `onOpenIdentities`         | Type from named/inherited contract or inference | `Not specified in destructure` | 82            |
| `showToast`                | Type from named/inherited contract or inference | `Not specified in destructure` | 83            |
| `onCloseTagDialog`         | Type from named/inherited contract or inference | `Not specified in destructure` | 84            |
| `onManageTags`             | Type from named/inherited contract or inference | `Not specified in destructure` | 85            |
| `onSaveTags`               | Type from named/inherited contract or inference | `Not specified in destructure` | 86            |
| `onToggleSplitPane`        | Type from named/inherited contract or inference | `Not specified in destructure` | 87            |
| `onWidthChange`            | Type from named/inherited contract or inference | `Not specified in destructure` | 88            |
| `onExpandSplitPane`        | Type from named/inherited contract or inference | `Not specified in destructure` | 89            |

Named property contract: `Omit<AddressListPaneProps, 'storedEmails' \| 'preExpiryWindowMinutes'> & {   layoutSplit: boolean;   layoutVerticalSplit: boolean;   splitModeFlash: boolean;   showSplitPane: boolean;   splitPaneCollapsed: boolean;   hideDetailWhileSelecting?: boolean;   splitListWidthPx: number;   currentEmailDetail: Address \| null;   emails: Email[];   savedLogins: CredentialsHistoryItem[];   loading: boolean;   /** Derived by this view: mapped to AddressListPaneProps.storedEmails. */   allStoredEmails: Record<string, Email[]>;   /** Derived by this view: mapped to AddressListPaneProps.preExpiryWindowMinutes. */   autoRenewWindowMinutes: number;   addressViewTagDialogOpen: boolean;   addressViewTagTarget: Address \| null;   addressViewTagTargets: Address[];   allExistingTags: string[];   allTagColors: Record<string, string>;   allTagAddresses: Record<string, string[]>;   onOpenMessageDetail: (thread: Email[]) => void;   onDetailBack: () => void;   onRefreshMessages: () => void \| Promise<void>;   onExportEmail: () => void;   onAddressDomainChanged: (address: string) => void \| Promise<void>;   onNavigateToMailbox: () => void \| Promise<void>;   onRemoveAddress: (address: string) => void \| Promise<void>;   onToggleDetailAutoExtend: (account: Address) => void \| Promise<void>;   onExtendDetailAddress: (account: Address) => void \| Promise<void>;   onOpenDetailTagDialog: () => void;   onOpenQrDialog: (email: string) => void;   onOpenSavedLogins: (email: string, domain?: string) => void;   onOpenSite?: (domain: string) => void;   onOpenIdentities: (email: string) => void;   showToast: ToastFn;   onCloseTagDialog: () => void;   onManageTags: () => void;   onSaveTags: (tags: Array<{ name: string; color: string }>) => unknown;   onToggleSplitPane: () => void;   onWidthChange: (width: number) => void;   onExpandSplitPane: () => void; }`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `addressViewTagDialogOpen && (layoutSplit \|\| layoutVerticalSplit) && addressViewTagTarget?.id !== currentEmailDetail?.id`
- `currentEmailDetail`
- `addressViewTagDialogOpen && addressViewTagTarget?.id === currentEmailDetail?.id`

Named render regions: `mainPane`, `detailPane`.

## CMP-38FEA4D7

### AppLayout

Source: `src/ui/blocks/layout/AppLayout.svelte`.

Static markup parents: [App](#cmp-56dae5f2), [Popup](#cmp-e6e27375), [Sidepanel](#cmp-7e5b06e0).

Resolved child components: [ShortcutDiscovery](#cmp-0eddc93f), [ModalDialog](#cmp-27ddf4b4), [Btn](#cmp-52a3d2b4), [AppShell](#cmp-2b0910b4), [ErrorBoundary](#cmp-7158a6b3).

| Property  | Contract                                    | Default / initializer | Evidence line |
| --------- | ------------------------------------------- | --------------------- | ------------- |
| `context` | Optional: `'popup' \| 'sidepanel' \| 'app'` | `'popup'`             | 13            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `shortcutDiscoveryOpen`
- `manualArchivedRenewalPrompt`

Named render regions: `footer`.

Copy keys: `actionTitle.tempMailAndAutofill`, `address.newMailAddress`, `backup.exportTitle`, `common.refresh`, `common.settings`, `contentAutofill.noActiveAddress`, `contentAutofill.returnToForm`, `contentAutofill.setupRequired`, `inbox.focusSearch`, `inbox.otpCopied`, `inbox.staleContentReloadFailed`, `nav.about`, `nav.addresses`, `nav.autofill`, `nav.credentials`, `nav.keyboardShortcuts`, `nav.mailbox`, `nav.sites`, `savedLoginInfo.vaultLockedTitle`, `toasts.archiveFailed`, `toasts.autoCopyToggled`, `toasts.autoRenewToggled`, `toasts.emailsExportedAsFormat`, `toasts.expiryExtendFailed`, `toasts.expiryExtended`, `toasts.exportFailed`, `toasts.extendingExpiry`, `toasts.operationFailed`, `toasts.otpAutoCopied`, `toasts.otpCopyFailed`, `toasts.someActionsFailed`, `toasts.unarchiveFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-2B0910B4

### AppShell

Source: `src/ui/blocks/layout/AppShell.svelte`.

Static markup parents: [AppLayout](#cmp-38fea4d7).

Resolved child components: [ConfirmDialog](#cmp-fdcfe9ef), [CreateAddressDialog](#cmp-d7c2f2fd), [TagDialog](#cmp-2a02e3e8), [ClipboardCountdown](#cmp-b12cbb4c), [OfflineBanner](#cmp-9d8d0820), [ToastContainer](#cmp-9f89753f), [AddressDetailPane](#cmp-f7e58a47), [AddressesSplitView](#cmp-a363f279), [AutofillSplitView](#cmp-58fd5cab), [FloatingFooter](#cmp-cf5d3bdb), [Header](#cmp-40648cba), [MailboxSplitView](#cmp-7eb0dc54), [SecondaryViews](#cmp-f76adaf6), [SettingsView](#cmp-250ab9d7), [SidebarNav](#cmp-c9a04620), [ListSelectionBar](#cmp-ab4c7eb2), [CommandPalette](#cmp-ead40926), [KeyboardShortcutsCheatSheet](#cmp-c4a24f95), [Onboarding](#cmp-d603de25), [ProductTour](#cmp-feff3bd9), [AppLoadingSkeleton](#cmp-87a6bf93), [EmptyState](#cmp-cc5f8b2a), [Icon](#cmp-db89c013).

| Property                              | Contract                                                                                                                                                                                                | Default / initializer                                                                | Evidence line |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------- |
| `context`                             | Required: `'popup' \| 'sidepanel' \| 'app'`                                                                                                                                                             | `Not specified in destructure`                                                       | 491           |
| `contentReloadRequiredTabId`          | Optional: `number \| null`                                                                                                                                                                              | `null`                                                                               | 492           |
| `onReloadRequiredTab`                 | Optional: `() => void \| Promise<void>`                                                                                                                                                                 | `Not specified in destructure`                                                       | 493           |
| `layoutWide`                          | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 494           |
| `isOffline`                           | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 495           |
| `offlineDismissed`                    | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 496           |
| `isOnboardingShell`                   | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 497           |
| `contentBottomSafeAreaPx`             | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 498           |
| `themeMode`                           | Required: `ThemeMode`                                                                                                                                                                                   | `Not specified in destructure`                                                       | 499           |
| `contrastLevel`                       | Required: `ContrastLevel`                                                                                                                                                                               | `Not specified in destructure`                                                       | 500           |
| `totalUnreadCount`                    | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 501           |
| `showHeaderBack`                      | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 502           |
| `isMoreOnlyPage`                      | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 503           |
| `headerPageTitle`                     | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 504           |
| `headerPageIcon`                      | Optional: `KnownIconName`                                                                                                                                                                               | `Not specified in destructure`                                                       | 505           |
| `uiDensity`                           | Required: `UiDensity`                                                                                                                                                                                   | `Not specified in destructure`                                                       | 506           |
| `hideFloatingFooterForDetail`         | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 507           |
| `addressBootstrapReady`               | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 508           |
| `loading`                             | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 509           |
| `loadingEmails`                       | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 510           |
| `version`                             | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 511           |
| `activeViewForExpand`                 | Required: `View`                                                                                                                                                                                        | `Not specified in destructure`                                                       | 512           |
| `layoutRootEl`                        | Optional: `HTMLElement \| null`                                                                                                                                                                         | `$bindable<HTMLElement \| null>(null)`                                               | 513           |
| `currentView`                         | Optional: `View`                                                                                                                                                                                        | `$bindable<View>('mailbox')`                                                         | 514           |
| `accountSelectorDropdownOpen`         | Optional: `boolean`                                                                                                                                                                                     | `$bindable(false)`                                                                   | 515           |
| `organizeTabValue`                    | Optional: `'tags' \| 'labels' \| 'filters'`                                                                                                                                                             | `$bindable<'tags' \| 'labels' \| 'filters'>('tags')`                                 | 516           |
| `organizeTabSignal`                   | Optional: `number`                                                                                                                                                                                      | `$bindable(0)`                                                                       | 517           |
| `autofillTabValue`                    | Optional: `'profiles' \| 'credentials' \| 'sites'`                                                                                                                                                      | `$bindable<'profiles' \| 'credentials' \| 'sites'>('profiles')`                      | 518           |
| `autofillTabSignal`                   | Optional: `number`                                                                                                                                                                                      | `$bindable(0)`                                                                       | 519           |
| `paletteWebsiteFilter`                | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 520           |
| `paletteWebsiteFilterSignal`          | Optional: `number`                                                                                                                                                                                      | `$bindable(0)`                                                                       | 521           |
| `tagCreateSignal`                     | Optional: `number`                                                                                                                                                                                      | `$bindable(0)`                                                                       | 522           |
| `labelCreateSignal`                   | Optional: `number`                                                                                                                                                                                      | `$bindable(0)`                                                                       | 523           |
| `identityCreateSignal`                | Optional: `number`                                                                                                                                                                                      | `$bindable(0)`                                                                       | 524           |
| `vaultLockSignal`                     | Optional: `number`                                                                                                                                                                                      | `0`                                                                                  | 526           |
| `savedLoginsFocusSignal`              | Optional: `number`                                                                                                                                                                                      | `$bindable(0)`                                                                       | 527           |
| `settingsSubpage`                     | Optional: `string \| null`                                                                                                                                                                              | `$bindable<string \| null>(null)`                                                    | 528           |
| `previousViewBeforeSubpage`           | Optional: `View \| null`                                                                                                                                                                                | `$bindable<View \| null>(null)`                                                      | 529           |
| `selectedThread`                      | Optional: `Email[]`                                                                                                                                                                                     | `$bindable<Email[]>([])`                                                             | 530           |
| `openMessageTabs`                     | Required: `OpenedMessageTab[]`                                                                                                                                                                          | `Not specified in destructure`                                                       | 531           |
| `activeMessageTabKey`                 | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 532           |
| `selectMessageTab`                    | Required: `(key: string) => void`                                                                                                                                                                       | `Not specified in destructure`                                                       | 533           |
| `closeMessageTab`                     | Required: `(key: string) => void`                                                                                                                                                                       | `Not specified in destructure`                                                       | 534           |
| `onMessageScroll`                     | Required: `(key: string, scrollTop: number) => void`                                                                                                                                                    | `Not specified in destructure`                                                       | 535           |
| `splitSecondaryView`                  | Optional: `View \| null`                                                                                                                                                                                | `$bindable<View \| null>(null)`                                                      | 536           |
| `splitListWidthPx`                    | Optional: `number`                                                                                                                                                                                      | `$bindable(420)`                                                                     | 537           |
| `mailProviderSplitOpen`               | Optional: `boolean`                                                                                                                                                                                     | `$bindable(false)`                                                                   | 538           |
| `currentEmailDetail`                  | Optional: `Address \| null`                                                                                                                                                                             | `$bindable<Address \| null>(null)`                                                   | 539           |
| `selectedAddresses`                   | Optional: `Set<string>`                                                                                                                                                                                 | `$bindable<Set<string>>(new Set())`                                                  | 540           |
| `mgmtTab`                             | Optional: `string`                                                                                                                                                                                      | `$bindable('active')`                                                                | 541           |
| `mgmtSearch`                          | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 542           |
| `automationInitialSender`             | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 543           |
| `displayedEmail`                      | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 544           |
| `mailboxListTab`                      | Optional: `'inbox' \| 'archived' \| 'deleted' \| 'storedLocally' \| 'all'`                                                                                                                              | `$bindable<'inbox' \| 'archived' \| 'deleted' \| 'storedLocally' \| 'all'>('inbox')` | 545           |
| `activeMailboxLabel`                  | Optional: `string \| null`                                                                                                                                                                              | `$bindable<string \| null>(null)`                                                    | 546           |
| `sortBy`                              | Optional: `string`                                                                                                                                                                                      | `$bindable('newest')`                                                                | 547           |
| `otpOnly`                             | Optional: `boolean`                                                                                                                                                                                     | `$bindable(false)`                                                                   | 548           |
| `unreadOnly`                          | Optional: `boolean`                                                                                                                                                                                     | `$bindable(false)`                                                                   | 549           |
| `hasAttachment`                       | Optional: `boolean`                                                                                                                                                                                     | `$bindable(false)`                                                                   | 550           |
| `senderDomain`                        | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 551           |
| `senderEmail`                         | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 552           |
| `recipient`                           | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 553           |
| `subject`                             | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 554           |
| `notSenderDomain`                     | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 555           |
| `notSenderEmail`                      | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 556           |
| `notRecipient`                        | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 557           |
| `notSubject`                          | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 558           |
| `selectedSenders`                     | Optional: `string[]`                                                                                                                                                                                    | `$bindable<string[]>([])`                                                            | 559           |
| `dateFrom`                            | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 560           |
| `dateTo`                              | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 561           |
| `loginInfoEmailFilter`                | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 562           |
| `identitiesEmailFilter`               | Optional: `string`                                                                                                                                                                                      | `$bindable('')`                                                                      | 563           |
| `settingsState`                       | Required: `SettingsState`                                                                                                                                                                               | `Not specified in destructure`                                                       | 564           |
| `settingsSetters`                     | Required: `SettingsSetters`                                                                                                                                                                             | `Not specified in destructure`                                                       | 565           |
| `settingsActions`                     | Required: `SettingsActions`                                                                                                                                                                             | `Not specified in destructure`                                                       | 566           |
| `pageZoomSettings`                    | Required: `PageZoomSettings`                                                                                                                                                                            | `Not specified in destructure`                                                       | 567           |
| `globalZoomScale`                     | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 568           |
| `onTogglePageZoom`                    | Required: `(view: View, enabled: boolean) => void`                                                                                                                                                      | `Not specified in destructure`                                                       | 569           |
| `onChangePageZoom`                    | Required: `(view: View, direction: PageZoomDirection) => void`                                                                                                                                          | `Not specified in destructure`                                                       | 570           |
| `onApplyAutoRenewToAll`               | Required: `(value: boolean) => Promise<number>`                                                                                                                                                         | `Not specified in destructure`                                                       | 571           |
| `overlayState`                        | Required: `OverlayState`                                                                                                                                                                                | `Not specified in destructure`                                                       | 572           |
| `overlaySetters`                      | Required: `OverlaySetters`                                                                                                                                                                              | `Not specified in destructure`                                                       | 573           |
| `overlayActions`                      | Required: `OverlayActions`                                                                                                                                                                              | `Not specified in destructure`                                                       | 574           |
| `qrCanvas`                            | Optional: `HTMLCanvasElement \| null`                                                                                                                                                                   | `$bindable<HTMLCanvasElement \| null>(null)`                                         | 575           |
| `qrDialogEmail`                       | Optional: `string \| null`                                                                                                                                                                              | `null`                                                                               | 576           |
| `tooltipRef`                          | Optional: `HTMLElement \| null`                                                                                                                                                                         | `$bindable<HTMLElement \| null>(null)`                                               | 577           |
| `bottomFloatingLayerEl`               | Optional: `HTMLElement \| null`                                                                                                                                                                         | `$bindable<HTMLElement \| null>(null)`                                               | 578           |
| `splitHostRef`                        | Optional: `HTMLElement \| null`                                                                                                                                                                         | `$bindable<HTMLElement \| null>(null)`                                               | 579           |
| `accounts`                            | Required: `Address[]`                                                                                                                                                                                   | `Not specified in destructure`                                                       | 580           |
| `allAddresses`                        | Required: `Address[]`                                                                                                                                                                                   | `Not specified in destructure`                                                       | 581           |
| `unreadByAddress`                     | Required: `Record<string, number>`                                                                                                                                                                      | `Not specified in destructure`                                                       | 582           |
| `selectedEmail`                       | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 583           |
| `emails`                              | Required: `Email[]`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 584           |
| `savedLogins`                         | Required: `CredentialsHistoryItem[]`                                                                                                                                                                    | `Not specified in destructure`                                                       | 585           |
| `allStoredEmails`                     | Required: `Record<string, Email[]>`                                                                                                                                                                     | `Not specified in destructure`                                                       | 586           |
| `exportWizardAddress`                 | Required: `Address \| null`                                                                                                                                                                             | `Not specified in destructure`                                                       | 588           |
| `exportWizardMessages`                | Required: `Email[]`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 589           |
| `sidebarMailboxLabels`                | Required: `string[]`                                                                                                                                                                                    | `Not specified in destructure`                                                       | 590           |
| `mailboxLabelCounts`                  | Required: `Record<string, number>`                                                                                                                                                                      | `Not specified in destructure`                                                       | 591           |
| `mailboxFolderCounts`                 | Required: `Record<string, number>`                                                                                                                                                                      | `Not specified in destructure`                                                       | 592           |
| `sidebarLiveCount`                    | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 593           |
| `sidebarInactiveCount`                | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 594           |
| `sidebarTagCount`                     | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 595           |
| `sidebarLabelCount`                   | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 596           |
| `sidebarFilterCount`                  | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 597           |
| `sidebarProfileCount`                 | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 598           |
| `sidebarCredentialCount`              | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 599           |
| `mgmtAddresses`                       | Required: `Address[]`                                                                                                                                                                                   | `Not specified in destructure`                                                       | 600           |
| `allSelected`                         | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 601           |
| `loadingAddresses`                    | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 602           |
| `addressViewTagDialogOpen`            | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 603           |
| `addressViewTagTarget`                | Required: `Address \| null`                                                                                                                                                                             | `Not specified in destructure`                                                       | 604           |
| `addressViewTagTargets`               | Required: `Address[]`                                                                                                                                                                                   | `Not specified in destructure`                                                       | 605           |
| `allExistingTags`                     | Required: `string[]`                                                                                                                                                                                    | `Not specified in destructure`                                                       | 606           |
| `allTagColors`                        | Required: `Record<string, string>`                                                                                                                                                                      | `Not specified in destructure`                                                       | 607           |
| `allTagAddresses`                     | Required: `Record<string, string[]>`                                                                                                                                                                    | `Not specified in destructure`                                                       | 608           |
| `highlightAddress`                    | Required: `string \| null`                                                                                                                                                                              | `Not specified in destructure`                                                       | 609           |
| `layoutSplit`                         | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 610           |
| `layoutVerticalSplit`                 | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 611           |
| `splitModeFlash`                      | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 612           |
| `showSplitPane`                       | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 613           |
| `splitPaneCollapsed`                  | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 614           |
| `hasPrevMessage`                      | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 615           |
| `hasNextMessage`                      | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 616           |
| `analytics`                           | Required: `AnalyticsState`                                                                                                                                                                              | `Not specified in destructure`                                                       | 617           |
| `analyticsLoading`                    | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 618           |
| `savedSearchFilters`                  | Required: `SavedSearchFilter[]`                                                                                                                                                                         | `Not specified in destructure`                                                       | 619           |
| `identities`                          | Required: `Identity[]`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 620           |
| `selectedIdentityId`                  | Required: `string \| null`                                                                                                                                                                              | `Not specified in destructure`                                                       | 621           |
| `identityEditIdSignal`                | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 622           |
| `autofillBlocklist`                   | Required: `string[]`                                                                                                                                                                                    | `Not specified in destructure`                                                       | 623           |
| `scrollChromeHidden`                  | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 624           |
| `searchQuery`                         | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 625           |
| `filteredEmails`                      | Required: `Email[]`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 626           |
| `latestOtp`                           | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 627           |
| `latestOtpSender`                     | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 628           |
| `latestOtpSenderName`                 | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 629           |
| `otpContext`                          | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 630           |
| `formDetected`                        | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 631           |
| `humanVerificationRequired`           | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 632           |
| `archivedSectionOpen`                 | Required: `'active' \| 'archived' \| 'expired' \| null`                                                                                                                                                 | `Not specified in destructure`                                                       | 633           |
| `providerFailoverHint`                | Required: `FailoverState \| null`                                                                                                                                                                       | `Not specified in destructure`                                                       | 634           |
| `archivedSearch`                      | Required: `string`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 635           |
| `confirmDialog`                       | Required: `ConfirmDialogState \| null`                                                                                                                                                                  | `Not specified in destructure`                                                       | 636           |
| `paletteCommands`                     | Required: `PaletteCommand[]`                                                                                                                                                                            | `Not specified in destructure`                                                       | 637           |
| `retentionCleanupDismissed`           | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 638           |
| `oldEmailCount`                       | Required: `number`                                                                                                                                                                                      | `Not specified in destructure`                                                       | 639           |
| `showQuotaBanner`                     | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 640           |
| `setThemeMode`                        | Required: `(mode: ThemeMode) => void`                                                                                                                                                                   | `Not specified in destructure`                                                       | 641           |
| `setContrastLevel`                    | Required: `(level: ContrastLevel) => void`                                                                                                                                                              | `Not specified in destructure`                                                       | 642           |
| `handleHeaderBack`                    | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 643           |
| `handleSettingsSubpageBack`           | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 644           |
| `handleScrollDirection`               | Required: `(direction: 'up' \| 'down', atTop?: boolean) => void`                                                                                                                                        | `Not specified in destructure`                                                       | 645           |
| `handleLongPressNavbar`               | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 646           |
| `expandCurrentView`                   | Required: `() => void \| Promise<void>`                                                                                                                                                                 | `Not specified in destructure`                                                       | 647           |
| `toggleSplitPane`                     | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 648           |
| `sidebarCollapsed`                    | Required: `boolean`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 649           |
| `sidebarPosition`                     | Required: `SidebarPosition`                                                                                                                                                                             | `Not specified in destructure`                                                       | 650           |
| `onToggleSidebarCollapse`             | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 651           |
| `onDensityChange`                     | Optional: `(value: UiDensity) => void`                                                                                                                                                                  | `Not specified in destructure`                                                       | 652           |
| `expandSplitPane`                     | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 653           |
| `openCreateAddressDialog`             | Required: `(provider?: string, instanceId?: string) => void`                                                                                                                                            | `Not specified in destructure`                                                       | 654           |
| `handleCreateAddressWithProvider`     | Required: `(provider?: string, instanceId?: string) => Promise<void>`                                                                                                                                   | `Not specified in destructure`                                                       | 655           |
| `handleCreateAddress`                 | Required: `(     type: 'random' \| 'custom',     username?: string,     domain?: string   ) => Promise<unknown>`                                                                                        | `Not specified in destructure`                                                       | 656           |
| `createAddress`                       | Required: `(provider?: string, instanceId?: string) => Promise<unknown>`                                                                                                                                | `Not specified in destructure`                                                       | 657           |
| `selectAddress`                       | Required: `(address: string) => Promise<void>`                                                                                                                                                          | `Not specified in destructure`                                                       | 658           |
| `refreshMailbox`                      | Required: `(addressId?: string) => Promise<void>`                                                                                                                                                       | `Not specified in destructure`                                                       | 659           |
| `toggleNotifications`                 | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 660           |
| `openAddressView`                     | Required: `(address: Address) => void`                                                                                                                                                                  | `Not specified in destructure`                                                       | 661           |
| `refreshCurrentAddressMessages`       | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 662           |
| `handleAddressDomainChanged`          | Required: `(address: string) => Promise<void>`                                                                                                                                                          | `Not specified in destructure`                                                       | 663           |
| `navigateFromAddressToMailbox`        | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 664           |
| `handleAddressUnarchive`              | Required: `(account: Address) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 665           |
| `handleAddressAutoExtend`             | Required: `(account: Address) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 666           |
| `handleAddressExtend`                 | Required: `(account: Address) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 667           |
| `toggleSelectAll`                     | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 668           |
| `toggleSelect`                        | Required: `(id: string) => void`                                                                                                                                                                        | `Not specified in destructure`                                                       | 669           |
| `archiveSelected`                     | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 670           |
| `unarchiveSelected`                   | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 671           |
| `deleteSelected`                      | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 672           |
| `exportSelected`                      | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 673           |
| `deleteAddressesDirect`               | Required: `(addresses: Address[]) => Promise<void>`                                                                                                                                                     | `Not specified in destructure`                                                       | 674           |
| `archiveAddress`                      | Required: `(account: Address) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 675           |
| `unarchiveAddress`                    | Required: `(account: Address) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 676           |
| `archiveAddressesBulk`                | Required: `(accounts: Address[]) => Promise<void>`                                                                                                                                                      | `Not specified in destructure`                                                       | 677           |
| `unarchiveAddressesBulk`              | Required: `(accounts: Address[]) => Promise<void>`                                                                                                                                                      | `Not specified in destructure`                                                       | 678           |
| `renewAddressesBulk`                  | Required: `(accounts: Address[]) => Promise<void>`                                                                                                                                                      | `Not specified in destructure`                                                       | 679           |
| `removeAddress`                       | Required: `(address: string) => Promise<void>`                                                                                                                                                          | `Not specified in destructure`                                                       | 680           |
| `restoreAddress`                      | Required: `(address: string) => Promise<void>`                                                                                                                                                          | `Not specified in destructure`                                                       | 681           |
| `toggleAutoExtend`                    | Required: `(account: Address) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 682           |
| `extendAddress`                       | Required: `(account: Address) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 683           |
| `reorderAddressesById`                | Required: `(sourceId: string, targetId: string) => void`                                                                                                                                                | `Not specified in destructure`                                                       | 684           |
| `openMessageDetail`                   | Required: `(thread: Email[]) => void`                                                                                                                                                                   | `Not specified in destructure`                                                       | 685           |
| `markSelectedThreadUnreadAndClose`    | Required: `(mode: 'split' \| 'page') => void`                                                                                                                                                           | `Not specified in destructure`                                                       | 686           |
| `archiveSelectedThread`               | Required: `(mode: 'split' \| 'page') => void`                                                                                                                                                           | `Not specified in destructure`                                                       | 687           |
| `deleteSelectedThread`                | Required: `(mode: 'split' \| 'page') => void`                                                                                                                                                           | `Not specified in destructure`                                                       | 688           |
| `createRuleFromMessage`               | Required: `(from?: string) => void`                                                                                                                                                                     | `Not specified in destructure`                                                       | 689           |
| `searchFromMessage`                   | Required: `(query: string) => void`                                                                                                                                                                     | `Not specified in destructure`                                                       | 690           |
| `navigateToPrevMessage`               | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 691           |
| `navigateToNextMessage`               | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 692           |
| `autofillForm`                        | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 693           |
| `copyOtpFromMessage`                  | Required: `(otp: string) => Promise<void>`                                                                                                                                                              | `Not specified in destructure`                                                       | 694           |
| `applySearchQuery`                    | Required: `(v: string) => void`                                                                                                                                                                         | `Not specified in destructure`                                                       | 695           |
| `clearFilters`                        | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 696           |
| `archiveSelectedEmails`               | Required: `(items: Email[]) => Promise<void>`                                                                                                                                                           | `Not specified in destructure`                                                       | 697           |
| `deleteSelectedEmails`                | Required: `(items: Email[]) => Promise<void>`                                                                                                                                                           | `Not specified in destructure`                                                       | 698           |
| `restoreSelectedEmails`               | Required: `(items: Email[]) => Promise<void>`                                                                                                                                                           | `Not specified in destructure`                                                       | 699           |
| `saveFilter`                          | Required: `(input: SaveFilterInput) => Promise<void>`                                                                                                                                                   | `Not specified in destructure`                                                       | 700           |
| `loadFilter`                          | Required: `(filter: SavedSearchFilter) => Promise<void>`                                                                                                                                                | `Not specified in destructure`                                                       | 701           |
| `renameFilter`                        | Required: `(id: string, name: string) => Promise<void>`                                                                                                                                                 | `Not specified in destructure`                                                       | 702           |
| `deleteFilter`                        | Required: `(id: string) => Promise<void>`                                                                                                                                                               | `Not specified in destructure`                                                       | 703           |
| `loadSavedSearchFilters`              | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 704           |
| `saveSettings`                        | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 705           |
| `toggleDeveloperSettings`             | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 706           |
| `toggleEnableLogging`                 | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 707           |
| `handleProviderChange`                | Required: `(provider: string) => Promise<void>`                                                                                                                                                         | `Not specified in destructure`                                                       | 708           |
| `saveAutoCopy`                        | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 709           |
| `saveAutoRenew`                       | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 710           |
| `saveAutoRenewWindowMinutes`          | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 711           |
| `handleColorChange`                   | Required: `(color: string) => Promise<void>`                                                                                                                                                            | `Not specified in destructure`                                                       | 712           |
| `loadProviderInstances`               | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 713           |
| `addCustomInstance`                   | Required: `(name: string, url: string) => Promise<void>`                                                                                                                                                | `Not specified in destructure`                                                       | 714           |
| `hardReset`                           | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 715           |
| `updateAutoRefreshInterval`           | Required: `(intervalMs: number) => Promise<void>`                                                                                                                                                       | `Not specified in destructure`                                                       | 716           |
| `openMailProviderSettings`            | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 717           |
| `exportData`                          | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 718           |
| `importData`                          | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 719           |
| `loadAnalytics`                       | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 720           |
| `handleResetAnalytics`                | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 721           |
| `loadSettings`                        | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 722           |
| `loadLoginInfo`                       | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 723           |
| `loadAddresses`                       | Required: `(skipEmailSelection?: boolean) => Promise<void>`                                                                                                                                             | `Not specified in destructure`                                                       | 724           |
| `stableLoadAddresses`                 | Required: `(skipEmailSelection?: boolean) => Promise<void>`                                                                                                                                             | `Not specified in destructure`                                                       | 725           |
| `checkMessages`                       | Required: `(addressId: string) => Promise<void>`                                                                                                                                                        | `Not specified in destructure`                                                       | 726           |
| `openQrDialog`                        | Required: `(email?: string) => void`                                                                                                                                                                    | `Not specified in destructure`                                                       | 727           |
| `closeQrDialog`                       | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 728           |
| `downloadQrCode`                      | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 729           |
| `copyQrImage`                         | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 730           |
| `handleExecuteExport`                 | Required: `(format: string) => Promise<void>`                                                                                                                                                           | `Not specified in destructure`                                                       | 731           |
| `exportAddressEmails`                 | Required: `(target: Address \| Address[]) => Promise<void>`                                                                                                                                             | `Not specified in destructure`                                                       | 732           |
| `showToast`                           | Required: `(     message: string \| { message: string; type?: ToastType; icon?: ToastType },     type?: ToastType,     undoAction?: (() => void) \| null,     actionLabel?: string \| null   ) => void` | `Not specified in destructure`                                                       | 733           |
| `showConfirm`                         | Required: `(     message: string,     onConfirm: () => void,     options?: Omit<ConfirmDialogState, 'message' \| 'onConfirm'> \| undefined   ) => void`                                                 | `Not specified in destructure`                                                       | 734           |
| `closeConfirm`                        | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 735           |
| `startProductTour`                    | Required: `() => void \| Promise<void>`                                                                                                                                                                 | `Not specified in destructure`                                                       | 736           |
| `finishProductTour`                   | Required: `() => void \| Promise<void>`                                                                                                                                                                 | `Not specified in destructure`                                                       | 737           |
| `skipProductTour`                     | Required: `() => void \| Promise<void>`                                                                                                                                                                 | `Not specified in destructure`                                                       | 738           |
| `setSelectedIdentity`                 | Required: `(id: string \| null) => Promise<void>`                                                                                                                                                       | `Not specified in destructure`                                                       | 739           |
| `handleRequestQuotaUnlimitedStorage`  | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 740           |
| `dismissQuotaBanner`                  | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 741           |
| `dismissRetentionCleanup`             | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 742           |
| `cleanupOldEmailsNow`                 | Required: `() => Promise<void>`                                                                                                                                                                         | `Not specified in destructure`                                                       | 743           |
| `openAddressViewTagDialog`            | Required: `(address: Address) => void`                                                                                                                                                                  | `Not specified in destructure`                                                       | 744           |
| `openAddressViewTagDialogForSelected` | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 745           |
| `closeAddressViewTagDialog`           | Required: `() => void`                                                                                                                                                                                  | `Not specified in destructure`                                                       | 746           |
| `saveAddressViewTags`                 | Required: `(tags: Array<{ name: string; color: string }>) => unknown`                                                                                                                                   | `Not specified in destructure`                                                       | 747           |
| `addressDetailToast`                  | Required: `ToastFn`                                                                                                                                                                                     | `Not specified in destructure`                                                       | 748           |
| `removeFromAutofillBlocklist`         | Required: `(domain: string) => void`                                                                                                                                                                    | `Not specified in destructure`                                                       | 749           |
| `addToAutofillBlocklistSetting`       | Required: `(domain: string) => void`                                                                                                                                                                    | `Not specified in destructure`                                                       | 750           |
| `toggleAutofillBlocklistSetting`      | Required: `(domain: string) => void`                                                                                                                                                                    | `Not specified in destructure`                                                       | 751           |
| `onDeleteLogin`                       | Required: `(id: string) => Promise<void>`                                                                                                                                                               | `Not specified in destructure`                                                       | 752           |
| `onReorderLogin`                      | Required: `(sourceId: string, targetId: string) => Promise<void>`                                                                                                                                       | `Not specified in destructure`                                                       | 753           |
| `selectedProvider`                    | Required: `string`                                                                                                                                                                                      | `See inherited/named contract`                                                       | 268           |

Named property contract: `AppShellProps`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `onfocusin`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `layoutWide && !(isOffline && !offlineDismissed) && !isOnboardingShell`
- `isOffline && !offlineDismissed`
- `!layoutWide && addressBootstrapReady`
- `!addressBootstrapReady`
- `currentView === 'addresses'`
- `currentView === 'addressView'`
- `currentView === 'settings'`
- `currentView === 'analytics'`
- `currentView === 'autofill' \|\| currentView === 'loginInfo' \|\| currentView === 'identities'`
- `addressBootstrapReady && accounts.length === 0 && !loadingAddresses && allAddresses.length === 0`
- `!isView(currentView)`
- `currentView === 'mailbox' && contentReloadRequiredTabId !== null`
- `currentView === 'mailbox' && humanVerificationRequired`
- `!retentionCleanupDismissed && oldEmailCount > 0`
- `showQuotaBanner`
- `addressBootstrapReady && !layoutWide && !hideFloatingFooterForDetail && !selectionReplacesFooter && (accounts.length > 0 \|\| allAddresses.length > 0) && !isOnboardingShell`
- `overlayState.QrDialogComponent`
- `addressViewTagDialogOpen && !(layoutSplit \|\| layoutVerticalSplit)`
- `overlayState.ExportWizardDialogComponent && overlayState.exportWizardOpen`
- `overlayState.ExportBackupDialogComponent && overlayState.showExportBackupDialog`
- `overlayState.ImportBackupDialogComponent && overlayState.showImportBackupDialog`
- `overlayState.activeTooltip`
- `viewportTooSmall`

Copy keys: `emailList.noEmailsFound`, `errors.addressNotFound`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-58FD5CAB

### AutofillSplitView

Source: `src/ui/blocks/layout/AutofillSplitView.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [SplitPaneEmptyState](#cmp-9987b809), [SplitViewShell](#cmp-7ff26214), [ViewFallback](#cmp-13ebcebb).

| Property                     | Contract                                                                                                                                       | Default / initializer                  | Evidence line |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------------- |
| `context`                    | Required: `'popup' \| 'sidepanel' \| 'app'`                                                                                                    | `Not specified in destructure`         | 10            |
| `layoutSplit`                | Required: `boolean`                                                                                                                            | `Not specified in destructure`         | 11            |
| `layoutVerticalSplit`        | Required: `boolean`                                                                                                                            | `Not specified in destructure`         | 12            |
| `splitModeFlash`             | Required: `boolean`                                                                                                                            | `Not specified in destructure`         | 13            |
| `showSplitPane`              | Required: `boolean`                                                                                                                            | `Not specified in destructure`         | 14            |
| `splitPaneCollapsed`         | Required: `boolean`                                                                                                                            | `Not specified in destructure`         | 15            |
| `splitListWidthPx`           | Required: `number`                                                                                                                             | `Not specified in destructure`         | 16            |
| `splitHostRef`               | Optional: `HTMLElement \| null`                                                                                                                | `$bindable<HTMLElement \| null>(null)` | 17            |
| `initialTab`                 | Required: `AutofillTab`                                                                                                                        | `Not specified in destructure`         | 18            |
| `tabSignal`                  | Required: `number`                                                                                                                             | `Not specified in destructure`         | 19            |
| `tabSignalValue`             | Required: `AutofillTab`                                                                                                                        | `Not specified in destructure`         | 20            |
| `paletteWebsiteFilter`       | Required: `string`                                                                                                                             | `Not specified in destructure`         | 21            |
| `paletteWebsiteFilterSignal` | Required: `number`                                                                                                                             | `Not specified in destructure`         | 22            |
| `initialSiteDomain`          | Optional: `string`                                                                                                                             | `''`                                   | 23            |
| `savedLogins`                | Required: `CredentialsHistoryItem[]`                                                                                                           | `Not specified in destructure`         | 24            |
| `identities`                 | Required: `Identity[]`                                                                                                                         | `Not specified in destructure`         | 25            |
| `allAddresses`               | Required: `Address[]`                                                                                                                          | `Not specified in destructure`         | 26            |
| `mailboxAddresses`           | Required: `string[]`                                                                                                                           | `Not specified in destructure`         | 27            |
| `activeMailboxAddress`       | Required: `string`                                                                                                                             | `Not specified in destructure`         | 28            |
| `loginInfoEmailFilter`       | Required: `string`                                                                                                                             | `Not specified in destructure`         | 29            |
| `identitiesEmailFilter`      | Required: `string`                                                                                                                             | `Not specified in destructure`         | 30            |
| `focusSearchSignal`          | Required: `number`                                                                                                                             | `Not specified in destructure`         | 31            |
| `identityCreateSignal`       | Required: `number`                                                                                                                             | `Not specified in destructure`         | 32            |
| `identityEditIdSignal`       | Required: `string`                                                                                                                             | `Not specified in destructure`         | 33            |
| `vaultLockSignal`            | Required: `number`                                                                                                                             | `Not specified in destructure`         | 34            |
| `onDeleteLogin`              | Required: `(id: string) => void`                                                                                                               | `Not specified in destructure`         | 35            |
| `onReorderLogin`             | Required: `(sourceId: string, targetId: string) => void`                                                                                       | `Not specified in destructure`         | 36            |
| `onOpenInbox`                | Required: `(address: string) => Promise<void>`                                                                                                 | `Not specified in destructure`         | 37            |
| `onShowToast`                | Required: `(message: string) => void`                                                                                                          | `Not specified in destructure`         | 38            |
| `onShowConfirm`              | Required: `(     message: string,     onConfirm: () => void,     options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => void` | `Not specified in destructure`         | 39            |
| `onToggleSplitPane`          | Required: `() => void`                                                                                                                         | `Not specified in destructure`         | 40            |
| `onWidthChange`              | Required: `(width: number) => void`                                                                                                            | `Not specified in destructure`         | 41            |
| `onExpandSplitPane`          | Required: `() => void`                                                                                                                         | `Not specified in destructure`         | 42            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `autofillView.component`

Named render regions: `mainPane`, `detailPane`.

## CMP-7158A6B3

### ErrorBoundary

Source: `src/ui/blocks/layout/ErrorBoundary.svelte`.

Static markup parents: [AppLayout](#cmp-38fea4d7), [SettingsView](#cmp-ff518d12).

Resolved child components: [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

| Property       | Contract               | Default / initializer          | Evidence line |
| -------------- | ---------------------- | ------------------------------ | ------------- |
| `children`     | Required: `Snippet`    | `Not specified in destructure` | 20            |
| `fallback`     | Optional: `string`     | `''`                           | 21            |
| `onRetry`      | Optional: `() => void` | `Not specified in destructure` | 22            |
| `fullRecovery` | Optional: `boolean`    | `true`                         | 24            |

DOM event attributes: `onclick`, `onerror`.

Conditional rendering predicates (evaluate in owning component state):

- `error && error.message`
- `statusMsg`
- `hardResetConfirm`
- `lastExportAt`
- `fullRecovery`

Named render regions: `failed`.

Copy keys: `errorBoundary.hardResetting`, `errorBoundary.revertFailed`, `errorBoundary.revertSuccess`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-CF5D3BDB

### FloatingFooter

Source: `src/ui/blocks/layout/FloatingFooter.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [Icon](#cmp-db89c013).

| Property                      | Contract                                                      | Default / initializer                  | Evidence line |
| ----------------------------- | ------------------------------------------------------------- | -------------------------------------- | ------------- |
| `currentView`                 | Required: `View`                                              | `Not specified in destructure`         | 39            |
| `scrollChromeHidden`          | Required: `boolean`                                           | `Not specified in destructure`         | 40            |
| `organizeTab`                 | Required: `OrganizeTabKind`                                   | `Not specified in destructure`         | 41            |
| `accounts`                    | Required: `Address[]`                                         | `Not specified in destructure`         | 42            |
| `unreadByAddress`             | Required: `Record<string, number>`                            | `Not specified in destructure`         | 43            |
| `loading`                     | Required: `boolean`                                           | `Not specified in destructure`         | 44            |
| `providerInstances`           | Required: `ProviderInstance[]`                                | `Not specified in destructure`         | 45            |
| `demoModeActive`              | Required: `boolean`                                           | `Not specified in destructure`         | 46            |
| `rootElement`                 | Optional: `HTMLElement \| null`                               | `$bindable<HTMLElement \| null>(null)` | 47            |
| `onNavigate`                  | Required: `(view: View) => void`                              | `Not specified in destructure`         | 48            |
| `onLongPressNavbar`           | Required: `() => void`                                        | `Not specified in destructure`         | 49            |
| `onCreateAddressWithProvider` | Required: `(providerId: string, instanceId?: string) => void` | `Not specified in destructure`         | 50            |
| `onOpenProviderSettings`      | Required: `() => void`                                        | `Not specified in destructure`         | 51            |
| `onRefresh`                   | Required: `() => void \| Promise<void>`                       | `Not specified in destructure`         | 52            |
| `onCreateAddress`             | Required: `() => void \| Promise<void>`                       | `Not specified in destructure`         | 53            |
| `onCreateIdentity`            | Required: `() => void`                                        | `Not specified in destructure`         | 54            |
| `onCreateTag`                 | Required: `() => void`                                        | `Not specified in destructure`         | 55            |
| `onCreateLabel`               | Required: `() => void`                                        | `Not specified in destructure`         | 56            |
| `onCreateFilter`              | Required: `() => void`                                        | `Not specified in destructure`         | 57            |
| `onOpenSavedLogins`           | Required: `() => void`                                        | `Not specified in destructure`         | 58            |
| `onExpandCurrentView`         | Required: `() => void \| Promise<void>`                       | `Not specified in destructure`         | 59            |
| `onScrollToTop`               | Required: `() => void`                                        | `Not specified in destructure`         | 60            |
| `onExitDemoMode`              | Required: `() => void \| Promise<void>`                       | `Not specified in destructure`         | 61            |

Named property contract: `FloatingFooterProps`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `demoModeActive`

## CMP-8695F941

### Footer

Source: `src/ui/blocks/layout/Footer.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ProviderCreateMenu](#cmp-79c43c8f), [Icon](#cmp-db89c013), [NavIconIndicator](#cmp-609fb2d6).

| Property                      | Contract                                                      | Default / initializer                               | Evidence line |
| ----------------------------- | ------------------------------------------------------------- | --------------------------------------------------- | ------------- |
| `currentView`                 | Optional: `View`                                              | `'mailbox'`                                         | 96            |
| `onNavigate`                  | Optional: `(view: View) => void`                              | `() => {}`                                          | 97            |
| `accounts`                    | Optional: `Address[]`                                         | `[]`                                                | 98            |
| `unreadByAddress`             | Optional: `Record<string, number>`                            | `{}`                                                | 99            |
| `loading`                     | Optional: `boolean`                                           | `false`                                             | 100           |
| `onFabClick`                  | Optional: `(kind: FooterFabKind) => void`                     | `() => {}`                                          | 101           |
| `onCreateAddressWithProvider` | Optional: `(providerId: string, instanceId?: string) => void` | `(_providerId: string, _instanceId?: string) => {}` | 102           |
| `onOpenProviderSettings`      | Optional: `() => void`                                        | `() => {}`                                          | 103           |
| `onLongPressNavbar`           | Optional: `() => void`                                        | `() => {}`                                          | 104           |
| `providerInstances`           | Optional: `ProviderInstance[]`                                | `[] as ProviderInstance[]`                          | 105           |
| `organizeTab`                 | Optional: `OrganizeTabKind`                                   | `'tags' as OrganizeTabKind`                         | 106           |
| `scrollChromeHidden`          | Optional: `boolean`                                           | `false`                                             | 107           |

DOM event attributes: `onclick`, `oncontextmenu`, `onkeydown`, `onmouseenter`, `onmouseleave`, `onpointercancel`, `onpointerdown`, `onpointermove`, `onpointerup`.

Conditional rendering predicates (evaluate in owning component state):

- `moreOpen && moreItems.length > 0`
- `countText \|\| itemDot`
- `pillReady`
- `countText \|\| labelDot \|\| (isMore && moreHasIndicator)`
- `fabKind !== 'none'`

Copy keys: `nav.mailbox`, `nav.mailboxUnread`, `nav.unreadForAddress`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-40648CBA

### Header

Source: `src/ui/blocks/layout/Header.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [AppLogo](#cmp-c1a65523), [Icon](#cmp-db89c013), [ThemeToggle](#cmp-288a8ab1).

| Property           | Contract                                                | Default / initializer                     | Evidence line |
| ------------------ | ------------------------------------------------------- | ----------------------------------------- | ------------- |
| `themeMode`        | Optional: `'light' \| 'auto' \| 'dark'`                 | `'auto'`                                  | 33            |
| `onThemeChange`    | Optional: `(mode: 'light' \| 'auto' \| 'dark') => void` | `() => {}`                                | 34            |
| `contrastLevel`    | Optional: `ContrastLevel`                               | `'standard' as ContrastLevel`             | 35            |
| `onContrastChange` | Optional: `(level: ContrastLevel) => void`              | `(_c: ContrastLevel) => {}`               | 36            |
| `expandState`      | Optional: `ExpandedAppState`                            | `{}`                                      | 37            |
| `showBack`         | Optional: `boolean`                                     | `false`                                   | 39            |
| `onBack`           | Optional: `() => void`                                  | `() => {}`                                | 40            |
| `onLogoClick`      | Optional: `() => void`                                  | `() => {}`                                | 42            |
| `pageTitle`        | Optional: `string`                                      | `'' as string`                            | 44            |
| `morePageChrome`   | Optional: `boolean`                                     | `false`                                   | 46            |
| `pageIcon`         | Optional: `KnownIconName`                               | `undefined as KnownIconName \| undefined` | 48            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `effectiveShowBack`
- `(morePageChrome \|\| dynamicHeader?.title \|\| dynamicHeader?.titleKey) && effectivePageTitle`
- `effectivePageIcon`

## CMP-ED980F02

### LoadingState

Source: `src/ui/blocks/layout/LoadingState.svelte`.

Static markup parents: [SecondaryViews](#cmp-f76adaf6), [ViewFallback](#cmp-13ebcebb).

Resolved child components: None.

| Property | Contract           | Default / initializer | Evidence line |
| -------- | ------------------ | --------------------- | ------------- |
| `class`  | Optional: `string` | `''`                  | 4             |

DOM event attributes: None found.

## CMP-7EB0DC54

### MailboxSplitView

Source: `src/ui/blocks/layout/MailboxSplitView.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [MessageDetailPane](#cmp-2c21e2d1), [SplitPaneEmptyState](#cmp-9987b809), [SplitViewShell](#cmp-7ff26214), [ViewFallback](#cmp-13ebcebb), [MessageTabs](#cmp-65798984).

| Property                      | Contract                                                                                                                                                                                                                                                                                                         | Default / initializer              | Evidence line |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------- |
| `layoutWide`                  | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 189           |
| `layoutSplit`                 | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 190           |
| `layoutVerticalSplit`         | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 191           |
| `splitModeFlash`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 192           |
| `showSplitPane`               | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 193           |
| `splitPaneCollapsed`          | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 194           |
| `hideDetailWhileSelecting`    | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 195           |
| `splitListWidthPx`            | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 196           |
| `displayedEmail`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `$bindable('')`                    | 197           |
| `emailListTab`                | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `$bindable<EmailListTab>('inbox')` | 198           |
| `activeLabelFilter`           | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `$bindable<string \| null>(null)`  | 199           |
| `selectedThread`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 200           |
| `openMessageTabs`             | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 201           |
| `activeMessageTabKey`         | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 202           |
| `onSelectMessageTab`          | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 203           |
| `onCloseMessageTab`           | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 204           |
| `onMessageScroll`             | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 205           |
| `providerFailoverHint`        | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 206           |
| `selectedProvider`            | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 207           |
| `selectedProviderInstance`    | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 208           |
| `providerInstances`           | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 209           |
| `autoRenew`                   | Required: `boolean`                                                                                                                                                                                                                                                                                              | `Not specified in destructure`     | 210           |
| `notificationsEnabled`        | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 211           |
| `soundEnabled`                | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 212           |
| `expiryWarningThreshold`      | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 213           |
| `autoRefreshInterval`         | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 214           |
| `emailPreviewMode`            | Required: `EmailPreviewMode`                                                                                                                                                                                                                                                                                     | `Not specified in destructure`     | 215           |
| `defaultDomain`               | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 216           |
| `allAddresses`                | Required: `Address[]`                                                                                                                                                                                                                                                                                            | `Not specified in destructure`     | 217           |
| `openSection`                 | Required: `'active' \| 'archived' \| 'expired' \| null`                                                                                                                                                                                                                                                          | `Not specified in destructure`     | 218           |
| `mailProviderSplitOpen`       | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 219           |
| `hasPrevMessage`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 220           |
| `hasNextMessage`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 221           |
| `onProviderChange`            | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 222           |
| `onSetAutoRenew`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 223           |
| `onSetNotificationsEnabled`   | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 224           |
| `onSetSoundEnabled`           | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 225           |
| `onSetExpiryWarningThreshold` | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 226           |
| `onSetAutoRefreshInterval`    | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 227           |
| `onSetEmailPreviewMode`       | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 228           |
| `onSetProviderInstance`       | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 229           |
| `onAddCustomInstance`         | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 230           |
| `onLoadProviderInstances`     | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 231           |
| `onSetDefaultDomain`          | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 232           |
| `onSaveSettings`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 233           |
| `onToggleSplitPane`           | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 234           |
| `onWidthChange`               | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 235           |
| `onExpandSplitPane`           | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 236           |
| `onSetMailProviderSplitOpen`  | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 237           |
| `onCloseMessageDetail`        | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 238           |
| `onMarkUnread`                | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 239           |
| `onArchiveThread`             | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 240           |
| `onDeleteThread`              | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 241           |
| `onPrevMessage`               | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 242           |
| `onNextMessage`               | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 243           |
| `onSearchText`                | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 244           |
| `mailboxProps`                | Type from named/inherited contract or inference                                                                                                                                                                                                                                                                  | `Not specified in destructure`     | 245           |
| `context`                     | Required: `Context`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 29            |
| `selectedEmail`               | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 30            |
| `hideListTabsUnlessSearch`    | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 31            |
| `dropdownOpen`                | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 32            |
| `accounts`                    | Required: `Address[]`                                                                                                                                                                                                                                                                                            | `See inherited/named contract`     | 33            |
| `loading`                     | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 35            |
| `searchQuery`                 | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 36            |
| `sortBy`                      | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 37            |
| `otpOnly`                     | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 38            |
| `unreadOnly`                  | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 39            |
| `hasAttachment`               | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 40            |
| `senderDomain`                | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 41            |
| `senderEmail`                 | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 42            |
| `recipient`                   | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 43            |
| `subject`                     | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 44            |
| `notSenderDomain`             | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 45            |
| `notSenderEmail`              | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 46            |
| `notRecipient`                | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 47            |
| `notSubject`                  | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 48            |
| `selectedSenders`             | Required: `string[]`                                                                                                                                                                                                                                                                                             | `See inherited/named contract`     | 49            |
| `dateFrom`                    | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 50            |
| `dateTo`                      | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 51            |
| `activeThreadMessageId`       | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 52            |
| `activeThreadInbox`           | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 53            |
| `filteredEmails`              | Required: `Email[]`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 54            |
| `emails`                      | Required: `Email[]`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 55            |
| `allStoredEmails`             | Required: `Record<string, Email[]>`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 56            |
| `latestOtp`                   | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 57            |
| `latestOtpSender`             | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 58            |
| `latestOtpSenderName`         | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 59            |
| `otpContext`                  | Required: `string`                                                                                                                                                                                                                                                                                               | `See inherited/named contract`     | 60            |
| `formDetected`                | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 61            |
| `savedSearchFilters`          | Required: `SavedSearchFilter[]`                                                                                                                                                                                                                                                                                  | `See inherited/named contract`     | 62            |
| `savedLogins`                 | Required: `CredentialsHistoryItem[]`                                                                                                                                                                                                                                                                             | `See inherited/named contract`     | 63            |
| `onOpenMagicLink`             | Required: `(url: string, address?: string) => void`                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 65            |
| `onRefillSavedLogin`          | Required: `(login: CredentialsHistoryItem) => void \| Promise<void>`                                                                                                                                                                                                                                             | `See inherited/named contract`     | 66            |
| `onSaveFilterQuick`           | Required: `() => void`                                                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 67            |
| `onDropdownOpenChange`        | Required: `(open: boolean) => void`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 68            |
| `onSelectAddress`             | Required: `(email: string) => void \| Promise<void>`                                                                                                                                                                                                                                                             | `See inherited/named contract`     | 69            |
| `onCopyEmail`                 | Required: `() => void \| Promise<void>`                                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 70            |
| `onOpenQrDialog`              | Required: `() => void`                                                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 71            |
| `onCreateAddress`             | Required: `(provider?: string, instanceId?: string) => void \| Promise<void>`                                                                                                                                                                                                                                    | `See inherited/named contract`     | 72            |
| `showToast`                   | Required: `ToastFn`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 74            |
| `showConfirm`                 | Required: `(     message: string,     onConfirm: () => void,     options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => void`                                                                                                                                                                   | `See inherited/named contract`     | 75            |
| `onRefreshMailbox`            | Required: `(id?: string) => Promise<void>`                                                                                                                                                                                                                                                                       | `See inherited/named contract`     | 80            |
| `onToggleNotifications`       | Required: `() => void`                                                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 81            |
| `onArchiveAddress`            | Required: `(account: Address) => void \| Promise<void>`                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 82            |
| `onUnarchiveAddress`          | Required: `(account: Address) => void \| Promise<void>`                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 83            |
| `onRemoveAddress`             | Required: `(address: string) => void \| Promise<void>`                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 84            |
| `onRestoreAddress`            | Required: `(address: string) => void \| Promise<void>`                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 85            |
| `onReloadAddresses`           | Required: `(skipEmailSelection?: boolean) => Promise<void>`                                                                                                                                                                                                                                                      | `See inherited/named contract`     | 86            |
| `onToggleAutoExtend`          | Required: `(account: Address) => void \| Promise<void>`                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 87            |
| `onExtendAddress`             | Required: `(account: Address) => void \| Promise<void>`                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 88            |
| `onAutofillForm`              | Required: `() => void`                                                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 89            |
| `onCreateIdentity`            | Required: `() => void`                                                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 90            |
| `scrollChromeHidden`          | Required: `boolean`                                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 91            |
| `onScrollDirection`           | Required: `(direction: 'up' \| 'down', atTop?: boolean) => void`                                                                                                                                                                                                                                                 | `See inherited/named contract`     | 92            |
| `onOpenMessageDetail`         | Required: `(thread: Email[]) => void`                                                                                                                                                                                                                                                                            | `See inherited/named contract`     | 93            |
| `onSearchChange`              | Required: `(value: string) => void`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 94            |
| `onSortChange`                | Required: `(value: string) => void`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 95            |
| `onOtpOnlyChange`             | Required: `(value: boolean) => void`                                                                                                                                                                                                                                                                             | `See inherited/named contract`     | 96            |
| `onUnreadOnlyChange`          | Required: `(value: boolean) => void`                                                                                                                                                                                                                                                                             | `See inherited/named contract`     | 97            |
| `onHasAttachmentChange`       | Required: `(value: boolean) => void`                                                                                                                                                                                                                                                                             | `See inherited/named contract`     | 98            |
| `onSenderDomainChange`        | Required: `(value: string) => void`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 99            |
| `onSelectedSendersChange`     | Required: `(value: string[]) => void`                                                                                                                                                                                                                                                                            | `See inherited/named contract`     | 100           |
| `onDateFromChange`            | Required: `(value: string) => void`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 101           |
| `onDateToChange`              | Required: `(value: string) => void`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 102           |
| `onClearFilters`              | Required: `() => void \| Promise<void>`                                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 103           |
| `onArchiveEmails`             | Required: `(messages: Email[]) => void \| Promise<void>`                                                                                                                                                                                                                                                         | `See inherited/named contract`     | 104           |
| `onDeleteEmails`              | Required: `(messages: Email[]) => void \| Promise<void>`                                                                                                                                                                                                                                                         | `See inherited/named contract`     | 105           |
| `onRestoreEmails`             | Required: `(messages: Email[]) => void \| Promise<void>`                                                                                                                                                                                                                                                         | `See inherited/named contract`     | 106           |
| `onSaveFilter`                | Required: `(     name: string,     searchQuery: string,     hasOTP: boolean,     hasAttachment: boolean,     senderDomain: string,     dateFrom: string,     dateTo: string,     selectedSenders: string[],     sortBy: string,     recipient: string,     subject: string,     unreadOnly: boolean   ) => void` | `See inherited/named contract`     | 107           |
| `onLoadFilter`                | Required: `(filter: SavedSearchFilter) => void`                                                                                                                                                                                                                                                                  | `See inherited/named contract`     | 121           |
| `onRenameFilter`              | Required: `(id: string, name: string) => void`                                                                                                                                                                                                                                                                   | `See inherited/named contract`     | 122           |
| `onDeleteFilter`              | Required: `(id: string) => void`                                                                                                                                                                                                                                                                                 | `See inherited/named contract`     | 123           |
| `onNavigateToManage`          | Required: `() => void \| Promise<void>`                                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 124           |
| `onToggleAutoRenew`           | Required: `() => void \| Promise<void>`                                                                                                                                                                                                                                                                          | `See inherited/named contract`     | 126           |
| `onCopyOtpFromMessage`        | Required: `(otp: string) => void`                                                                                                                                                                                                                                                                                | `See inherited/named contract`     | 127           |
| `onCreateRuleFromEmail`       | Required: `(from?: string) => void`                                                                                                                                                                                                                                                                              | `See inherited/named contract`     | 128           |
| `onManageTags`                | Required: `() => void`                                                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 129           |
| `onManageLabels`              | Required: `() => void`                                                                                                                                                                                                                                                                                           | `See inherited/named contract`     | 130           |

Named property contract: `MailboxSplitViewProps`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `mailboxView.component`
- `mailProviderSplitOpen`
- `mailProviderView.component`
- `openMessageTabs.length > 0`
- `selectedThread.length > 0`

Named render regions: `mainPane`, `detailPane`.

## CMP-2C21E2D1

### MessageDetailPane

Source: `src/ui/blocks/layout/MessageDetailPane.svelte`.

Static markup parents: [MailboxSplitView](#cmp-7eb0dc54), [SecondaryViews](#cmp-f76adaf6).

Resolved child components: [ViewFallback](#cmp-13ebcebb).

| Property            | Contract                                             | Default / initializer          | Evidence line |
| ------------------- | ---------------------------------------------------- | ------------------------------ | ------------- |
| `mode`              | Required: `DetailMode`                               | `Not specified in destructure` | 9             |
| `context`           | Required: `'popup' \| 'sidepanel' \| 'app'`          | `Not specified in destructure` | 10            |
| `selectedThread`    | Required: `Email[]`                                  | `Not specified in destructure` | 11            |
| `hasPrev`           | Required: `boolean`                                  | `Not specified in destructure` | 12            |
| `hasNext`           | Required: `boolean`                                  | `Not specified in destructure` | 13            |
| `mailboxAddress`    | Required: `string`                                   | `Not specified in destructure` | 14            |
| `messageScrollKey`  | Optional: `string`                                   | `''`                           | 15            |
| `scrollTop`         | Optional: `number`                                   | `0`                            | 16            |
| `onScrollTopChange` | Optional: `(key: string, scrollTop: number) => void` | `() => {}`                     | 17            |
| `onBack`            | Required: `() => void`                               | `Not specified in destructure` | 18            |
| `onPrev`            | Required: `() => void`                               | `Not specified in destructure` | 19            |
| `onNext`            | Required: `() => void`                               | `Not specified in destructure` | 20            |
| `onCreateRule`      | Required: `(from?: string) => void`                  | `Not specified in destructure` | 21            |
| `onMarkUnread`      | Required: `() => void`                               | `Not specified in destructure` | 22            |
| `onArchive`         | Required: `() => void`                               | `Not specified in destructure` | 23            |
| `onDelete`          | Required: `() => void`                               | `Not specified in destructure` | 24            |
| `onSearchText`      | Required: `(query: string) => void`                  | `Not specified in destructure` | 25            |
| `onManageLabels`    | Optional: `() => void`                               | `() => {}`                     | 26            |
| `showToast`         | Required: `(message: string) => void`                | `Not specified in destructure` | 27            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `mailView.component`

## CMP-F76ADAF6

### SecondaryViews

Source: `src/ui/blocks/layout/SecondaryViews.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [LoadingState](#cmp-ed980f02), [MessageDetailPane](#cmp-2c21e2d1), [ViewFallback](#cmp-13ebcebb).

| Property                      | Contract                                                                                                                                       | Default / initializer          | Evidence line |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------- |
| `currentView`                 | Required: `View`                                                                                                                               | `Not specified in destructure` | 104           |
| `context`                     | Required: `Context`                                                                                                                            | `Not specified in destructure` | 105           |
| `version`                     | Required: `string`                                                                                                                             | `Not specified in destructure` | 106           |
| `selectedThread`              | Required: `Email[]`                                                                                                                            | `Not specified in destructure` | 107           |
| `hasPrevMessage`              | Required: `boolean`                                                                                                                            | `Not specified in destructure` | 108           |
| `hasNextMessage`              | Required: `boolean`                                                                                                                            | `Not specified in destructure` | 109           |
| `selectedEmail`               | Required: `string`                                                                                                                             | `Not specified in destructure` | 110           |
| `analytics`                   | Required: `Analytics`                                                                                                                          | `Not specified in destructure` | 111           |
| `analyticsLoading`            | Required: `boolean`                                                                                                                            | `Not specified in destructure` | 112           |
| `keybindings`                 | Required: `Keybindings`                                                                                                                        | `Not specified in destructure` | 113           |
| `allAddresses`                | Required: `Address[]`                                                                                                                          | `Not specified in destructure` | 114           |
| `savedSearchFilters`          | Required: `SavedSearchFilter[]`                                                                                                                | `Not specified in destructure` | 115           |
| `organizeTabValue`            | Required: `OrganizeTab`                                                                                                                        | `Not specified in destructure` | 116           |
| `organizeTabSignal`           | Required: `number`                                                                                                                             | `Not specified in destructure` | 117           |
| `tagCreateSignal`             | Required: `number`                                                                                                                             | `Not specified in destructure` | 118           |
| `labelCreateSignal`           | Required: `number`                                                                                                                             | `Not specified in destructure` | 119           |
| `selectedProvider`            | Required: `string`                                                                                                                             | `Not specified in destructure` | 120           |
| `autoRenew`                   | Required: `boolean`                                                                                                                            | `Not specified in destructure` | 121           |
| `notificationsEnabled`        | Required: `boolean`                                                                                                                            | `Not specified in destructure` | 122           |
| `soundEnabled`                | Required: `boolean`                                                                                                                            | `Not specified in destructure` | 123           |
| `expiryWarningThreshold`      | Required: `number`                                                                                                                             | `Not specified in destructure` | 124           |
| `autoRefreshInterval`         | Required: `number`                                                                                                                             | `Not specified in destructure` | 125           |
| `emailPreviewMode`            | Required: `EmailPreviewMode`                                                                                                                   | `Not specified in destructure` | 126           |
| `providerInstances`           | Required: `ProviderInstance[]`                                                                                                                 | `Not specified in destructure` | 127           |
| `selectedProviderInstance`    | Required: `string \| null`                                                                                                                     | `Not specified in destructure` | 128           |
| `defaultDomain`               | Required: `string`                                                                                                                             | `Not specified in destructure` | 129           |
| `faviconCaching`              | Required: `FaviconCaching`                                                                                                                     | `Not specified in destructure` | 130           |
| `emailRetentionDays`          | Required: `number`                                                                                                                             | `Not specified in destructure` | 131           |
| `onBackToMailbox`             | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 132           |
| `onBackToSettings`            | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 133           |
| `onAboutBack`                 | Optional: `() => void`                                                                                                                         | `() => {}`                     | 134           |
| `onLoadAnalytics`             | Required: `() => void \| Promise<void>`                                                                                                        | `Not specified in destructure` | 135           |
| `onResetAnalytics`            | Required: `() => void \| Promise<void>`                                                                                                        | `Not specified in destructure` | 136           |
| `onSetKeybindings`            | Required: `(value: Keybindings) => void`                                                                                                       | `Not specified in destructure` | 137           |
| `onSaveSettings`              | Required: `() => void \| Promise<void>`                                                                                                        | `Not specified in destructure` | 138           |
| `onReloadAddresses`           | Required: `() => Promise<void>`                                                                                                                | `Not specified in destructure` | 139           |
| `onFiltersChange`             | Required: `() => Promise<void>`                                                                                                                | `Not specified in destructure` | 140           |
| `onOpenOrganizeAddress`       | Optional: `(address: Address) => Promise<void>`                                                                                                | `Not specified in destructure` | 141           |
| `onOpenOrganizeMessage`       | Optional: `(email: Email) => void`                                                                                                             | `Not specified in destructure` | 142           |
| `onOpenActivityEvent`         | Optional: `(     event: ActivityEvent,     target: 'inbox' \| 'message' \| 'login' \| 'settings'   ) => Promise<void>`                         | `Not specified in destructure` | 143           |
| `onApplyOrganizeFilter`       | Optional: `(filter: SavedSearchFilter) => Promise<void>`                                                                                       | `Not specified in destructure` | 144           |
| `showConfirm`                 | Required: `(     message: string,     onConfirm: () => void,     options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => void` | `Not specified in destructure` | 145           |
| `onTabChange`                 | Required: `(tab: OrganizeTab) => void`                                                                                                         | `Not specified in destructure` | 146           |
| `onProviderChange`            | Required: `(provider: string) => void \| Promise<void>`                                                                                        | `Not specified in destructure` | 147           |
| `onSetAutoRenew`              | Required: `(value: boolean) => void`                                                                                                           | `Not specified in destructure` | 148           |
| `onSetNotificationsEnabled`   | Required: `(value: boolean) => void`                                                                                                           | `Not specified in destructure` | 149           |
| `onSetSoundEnabled`           | Required: `(value: boolean) => void`                                                                                                           | `Not specified in destructure` | 150           |
| `onSetExpiryWarningThreshold` | Required: `(value: number) => void`                                                                                                            | `Not specified in destructure` | 151           |
| `onSetAutoRefreshInterval`    | Required: `(value: number) => void`                                                                                                            | `Not specified in destructure` | 152           |
| `onSetEmailPreviewMode`       | Required: `(value: EmailPreviewMode) => void`                                                                                                  | `Not specified in destructure` | 153           |
| `onSetProviderInstance`       | Required: `(value: string) => void`                                                                                                            | `Not specified in destructure` | 154           |
| `onAddCustomInstance`         | Required: `(name: string, url: string) => void`                                                                                                | `Not specified in destructure` | 155           |
| `onLoadProviderInstances`     | Required: `() => void \| Promise<void>`                                                                                                        | `Not specified in destructure` | 156           |
| `onSetDefaultDomain`          | Required: `(value: string) => void`                                                                                                            | `Not specified in destructure` | 157           |
| `onSetFaviconCaching`         | Required: `(value: FaviconCaching) => void`                                                                                                    | `Not specified in destructure` | 158           |
| `onSetEmailRetentionDays`     | Required: `(value: number) => void`                                                                                                            | `Not specified in destructure` | 159           |
| `onClearOldEmails`            | Required: `() => Promise<void>`                                                                                                                | `Not specified in destructure` | 160           |
| `onMailBack`                  | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 161           |
| `onPrevMessage`               | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 162           |
| `onNextMessage`               | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 163           |
| `onCreateRuleFromMessage`     | Required: `(from?: string) => void`                                                                                                            | `Not specified in destructure` | 164           |
| `onMarkUnread`                | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 165           |
| `onArchiveMessage`            | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 166           |
| `onDeleteMessage`             | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 167           |
| `onSearchText`                | Required: `(query: string) => void`                                                                                                            | `Not specified in destructure` | 168           |
| `onManageLabels`              | Optional: `() => void`                                                                                                                         | `() => {}`                     | 169           |
| `showToast`                   | Required: `(message: string) => void`                                                                                                          | `Not specified in destructure` | 170           |
| `onStartProductTour`          | Required: `() => void \| Promise<void>`                                                                                                        | `Not specified in destructure` | 171           |
| `onOpenKeyboardShortcuts`     | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 172           |
| `onOpenDiagnostics`           | Required: `() => void`                                                                                                                         | `Not specified in destructure` | 173           |
| `automationInitialSender`     | Required: `string`                                                                                                                             | `Not specified in destructure` | 174           |

Named property contract: `SecondaryViewsProps`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `currentView === 'analytics'`
- `activityView.component`
- `currentView === 'keybindings'`
- `keyboardShortcutsView.component`
- `currentView === 'organize' \|\| currentView === 'tagManagement' \|\| currentView === 'labelManagement' \|\| currentView === 'filtersManagement'`
- `organizeView.component`
- `currentView === 'mailProvider'`
- `mailProviderView.component`
- `currentView === 'storagePerformance'`
- `storagePerformanceView.component`
- `currentView === 'addressAccentColors'`
- `addressAccentColorsView.component`
- `currentView === 'constantsSettings'`
- `constantsSettingsView.component`
- `currentView === 'diagnostics'`
- `diagnosticsView.component`
- `currentView === 'mailView'`
- `currentView === 'automation'`
- `automationView.component`
- `currentView === 'playground'`
- `playgroundView.component`
- `currentView === 'about'`
- `aboutView.component`

## CMP-CB394BB1

### SettingsSplitView

Source: `src/ui/blocks/layout/SettingsSplitView.svelte`.

Static markup parents: [SettingsView](#cmp-250ab9d7).

Resolved child components: [Icon](#cmp-db89c013), [SplitViewShell](#cmp-7ff26214), [ViewFallback](#cmp-13ebcebb).

| Property                          | Contract                                        | Default / initializer          | Evidence line |
| --------------------------------- | ----------------------------------------------- | ------------------------------ | ------------- |
| `context`                         | Type from named/inherited contract or inference | `Not specified in destructure` | 10            |
| `initialSubpage`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 11            |
| `autoCopy`                        | Type from named/inherited contract or inference | `Not specified in destructure` | 12            |
| `autoRenew`                       | Type from named/inherited contract or inference | `Not specified in destructure` | 13            |
| `autoRenewScope`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 14            |
| `autoRenewWindowMinutes`          | Type from named/inherited contract or inference | `Not specified in destructure` | 15            |
| `selectedProvider`                | Type from named/inherited contract or inference | `Not specified in destructure` | 16            |
| `savingSettings`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 17            |
| `loading`                         | Type from named/inherited contract or inference | `Not specified in destructure` | 18            |
| `providerInstances`               | Type from named/inherited contract or inference | `Not specified in destructure` | 19            |
| `selectedProviderInstance`        | Type from named/inherited contract or inference | `Not specified in destructure` | 20            |
| `customColor`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 21            |
| `globalZoomEnabled`               | Type from named/inherited contract or inference | `Not specified in destructure` | 22            |
| `globalZoomScale`                 | Type from named/inherited contract or inference | `Not specified in destructure` | 23            |
| `pageZoomSettings`                | Type from named/inherited contract or inference | `Not specified in destructure` | 24            |
| `addressColorThemeEnabled`        | Type from named/inherited contract or inference | `Not specified in destructure` | 25            |
| `contrastLevel`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 26            |
| `showDeveloperSettings`           | Type from named/inherited contract or inference | `Not specified in destructure` | 27            |
| `enableLogging`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 28            |
| `emailRetentionDays`              | Type from named/inherited contract or inference | `Not specified in destructure` | 29            |
| `faviconCaching`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 30            |
| `identities`                      | Type from named/inherited contract or inference | `Not specified in destructure` | 31            |
| `selectedIdentityId`              | Type from named/inherited contract or inference | `Not specified in destructure` | 32            |
| `notificationsEnabled`            | Type from named/inherited contract or inference | `Not specified in destructure` | 33            |
| `soundEnabled`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 34            |
| `expiryWarningThreshold`          | Type from named/inherited contract or inference | `Not specified in destructure` | 35            |
| `keybindings`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 36            |
| `autoRefreshInterval`             | Type from named/inherited contract or inference | `Not specified in destructure` | 37            |
| `emailPreviewMode`                | Type from named/inherited contract or inference | `Not specified in destructure` | 38            |
| `defaultDomain`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 39            |
| `allAddresses`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 40            |
| `autofillBlocklist`               | Type from named/inherited contract or inference | `Not specified in destructure` | 41            |
| `splitSecondaryView`              | Type from named/inherited contract or inference | `Not specified in destructure` | 42            |
| `layoutSplit`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 43            |
| `layoutVerticalSplit`             | Type from named/inherited contract or inference | `Not specified in destructure` | 44            |
| `splitModeFlash`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 45            |
| `showSplitPane`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 46            |
| `splitPaneCollapsed`              | Type from named/inherited contract or inference | `Not specified in destructure` | 47            |
| `splitListWidthPx`                | Type from named/inherited contract or inference | `Not specified in destructure` | 48            |
| `onSubpageBack`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 49            |
| `onBack`                          | Type from named/inherited contract or inference | `Not specified in destructure` | 50            |
| `onSaveSettings`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 51            |
| `onHardReset`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 52            |
| `onExportData`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 53            |
| `onImportData`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 54            |
| `loadAddresses`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 55            |
| `onProviderChange`                | Type from named/inherited contract or inference | `Not specified in destructure` | 56            |
| `onAddCustomInstance`             | Type from named/inherited contract or inference | `Not specified in destructure` | 57            |
| `onLoadProviderInstances`         | Type from named/inherited contract or inference | `Not specified in destructure` | 58            |
| `onColorChange`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 59            |
| `onToggleGlobalZoom`              | Type from named/inherited contract or inference | `Not specified in destructure` | 60            |
| `onTogglePageZoom`                | Type from named/inherited contract or inference | `Not specified in destructure` | 61            |
| `onChangePageZoom`                | Type from named/inherited contract or inference | `Not specified in destructure` | 62            |
| `onToggleAddressColorTheme`       | Type from named/inherited contract or inference | `Not specified in destructure` | 63            |
| `onContrastLevelChange`           | Type from named/inherited contract or inference | `Not specified in destructure` | 64            |
| `onToggleDeveloperSettings`       | Type from named/inherited contract or inference | `Not specified in destructure` | 65            |
| `onToggleEnableLogging`           | Type from named/inherited contract or inference | `Not specified in destructure` | 66            |
| `onSetAutoCopy`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 67            |
| `onSetAutoRenew`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 68            |
| `onSetAutoRenewScope`             | Type from named/inherited contract or inference | `Not specified in destructure` | 69            |
| `onSaveAutoRenewScope`            | Type from named/inherited contract or inference | `Not specified in destructure` | 70            |
| `onApplyAutoRenewToAll`           | Type from named/inherited contract or inference | `Not specified in destructure` | 71            |
| `onSetAutoRenewWindowMinutes`     | Type from named/inherited contract or inference | `Not specified in destructure` | 72            |
| `onSetProviderInstance`           | Type from named/inherited contract or inference | `Not specified in destructure` | 73            |
| `onSetNotificationsEnabled`       | Type from named/inherited contract or inference | `Not specified in destructure` | 74            |
| `onSetSoundEnabled`               | Type from named/inherited contract or inference | `Not specified in destructure` | 75            |
| `onSetExpiryWarningThreshold`     | Type from named/inherited contract or inference | `Not specified in destructure` | 76            |
| `onSetKeybindings`                | Type from named/inherited contract or inference | `Not specified in destructure` | 77            |
| `onSetEmailRetentionDays`         | Type from named/inherited contract or inference | `Not specified in destructure` | 78            |
| `onClearOldEmails`                | Type from named/inherited contract or inference | `Not specified in destructure` | 79            |
| `onSetFaviconCaching`             | Type from named/inherited contract or inference | `Not specified in destructure` | 80            |
| `onSetAutoRefreshInterval`        | Type from named/inherited contract or inference | `Not specified in destructure` | 81            |
| `onSetEmailPreviewMode`           | Type from named/inherited contract or inference | `Not specified in destructure` | 82            |
| `onSetDefaultDomain`              | Type from named/inherited contract or inference | `Not specified in destructure` | 83            |
| `onSetSelectedIdentityId`         | Type from named/inherited contract or inference | `Not specified in destructure` | 84            |
| `onRemoveFromBlocklist`           | Type from named/inherited contract or inference | `Not specified in destructure` | 85            |
| `onAddToBlocklist`                | Type from named/inherited contract or inference | `Not specified in destructure` | 86            |
| `onToggleBlocklist`               | Type from named/inherited contract or inference | `Not specified in destructure` | 87            |
| `onNavigateToIdentities`          | Type from named/inherited contract or inference | `Not specified in destructure` | 88            |
| `onNavigateToKeybindings`         | Type from named/inherited contract or inference | `Not specified in destructure` | 89            |
| `onNavigateToTagManagement`       | Type from named/inherited contract or inference | `Not specified in destructure` | 90            |
| `onNavigateToFiltersManagement`   | Type from named/inherited contract or inference | `Not specified in destructure` | 91            |
| `onNavigateToMailProvider`        | Type from named/inherited contract or inference | `Not specified in destructure` | 92            |
| `onNavigateToStoragePerformance`  | Type from named/inherited contract or inference | `Not specified in destructure` | 93            |
| `onNavigateToAddressAccentColors` | Type from named/inherited contract or inference | `Not specified in destructure` | 94            |
| `onNavigateToLabelManagement`     | Type from named/inherited contract or inference | `Not specified in destructure` | 95            |
| `onNavigateToAddresses`           | Type from named/inherited contract or inference | `Not specified in destructure` | 96            |
| `onNavigateToAutomation`          | Type from named/inherited contract or inference | `Not specified in destructure` | 97            |
| `onNavigateToConstantsSettings`   | Type from named/inherited contract or inference | `Not specified in destructure` | 98            |
| `onNavigateToDiagnostics`         | Type from named/inherited contract or inference | `Not specified in destructure` | 99            |
| `onOpenPlayground`                | Type from named/inherited contract or inference | `Not specified in destructure` | 100           |
| `onCreateIdentity`                | Type from named/inherited contract or inference | `Not specified in destructure` | 101           |
| `onToggleSplitPane`               | Type from named/inherited contract or inference | `Not specified in destructure` | 102           |
| `onWidthChange`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 103           |
| `onExpandSplitPane`               | Type from named/inherited contract or inference | `Not specified in destructure` | 104           |
| `onCloseSecondary`                | Type from named/inherited contract or inference | `Not specified in destructure` | 105           |

Named property contract: `SettingsViewProps`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `settingsPage.component`
- `splitSecondaryView === 'keybindings'`
- `keyboardShortcutsView.component`
- `splitSecondaryView === 'mailProvider'`
- `mailProviderView.component`
- `splitSecondaryView === 'storagePerformance'`
- `storagePerformanceView.component`
- `splitSecondaryView === 'addressAccentColors'`
- `addressAccentColorsView.component`
- `splitSecondaryView === 'constantsSettings'`
- `constantsSettingsView.component`
- `splitSecondaryView === 'diagnostics'`
- `diagnosticsView.component`

Named render regions: `mainPane`, `detailPane`.

## CMP-250AB9D7

### SettingsView

Source: `src/ui/blocks/layout/SettingsView.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [SettingsSplitView](#cmp-cb394bb1), [ViewFallback](#cmp-13ebcebb).

| Property                          | Contract                                        | Default / initializer          | Evidence line |
| --------------------------------- | ----------------------------------------------- | ------------------------------ | ------------- |
| `context`                         | Type from named/inherited contract or inference | `Not specified in destructure` | 9             |
| `initialSubpage`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 10            |
| `autoCopy`                        | Type from named/inherited contract or inference | `Not specified in destructure` | 11            |
| `autoRenew`                       | Type from named/inherited contract or inference | `Not specified in destructure` | 12            |
| `autoRenewScope`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 13            |
| `autoRenewWindowMinutes`          | Type from named/inherited contract or inference | `Not specified in destructure` | 14            |
| `selectedProvider`                | Type from named/inherited contract or inference | `Not specified in destructure` | 15            |
| `savingSettings`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 16            |
| `loading`                         | Type from named/inherited contract or inference | `Not specified in destructure` | 17            |
| `providerInstances`               | Type from named/inherited contract or inference | `Not specified in destructure` | 18            |
| `selectedProviderInstance`        | Type from named/inherited contract or inference | `Not specified in destructure` | 19            |
| `customColor`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 20            |
| `globalZoomEnabled`               | Type from named/inherited contract or inference | `Not specified in destructure` | 21            |
| `globalZoomScale`                 | Type from named/inherited contract or inference | `Not specified in destructure` | 22            |
| `pageZoomSettings`                | Type from named/inherited contract or inference | `Not specified in destructure` | 23            |
| `addressColorThemeEnabled`        | Type from named/inherited contract or inference | `Not specified in destructure` | 24            |
| `contrastLevel`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 25            |
| `showDeveloperSettings`           | Type from named/inherited contract or inference | `Not specified in destructure` | 26            |
| `enableLogging`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 27            |
| `emailRetentionDays`              | Type from named/inherited contract or inference | `Not specified in destructure` | 28            |
| `faviconCaching`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 29            |
| `identities`                      | Type from named/inherited contract or inference | `Not specified in destructure` | 30            |
| `selectedIdentityId`              | Type from named/inherited contract or inference | `Not specified in destructure` | 31            |
| `notificationsEnabled`            | Type from named/inherited contract or inference | `Not specified in destructure` | 32            |
| `soundEnabled`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 33            |
| `expiryWarningThreshold`          | Type from named/inherited contract or inference | `Not specified in destructure` | 34            |
| `keybindings`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 35            |
| `autoRefreshInterval`             | Type from named/inherited contract or inference | `Not specified in destructure` | 36            |
| `emailPreviewMode`                | Type from named/inherited contract or inference | `Not specified in destructure` | 37            |
| `defaultDomain`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 38            |
| `allAddresses`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 39            |
| `autofillBlocklist`               | Type from named/inherited contract or inference | `Not specified in destructure` | 40            |
| `layoutSplit`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 42            |
| `layoutVerticalSplit`             | Type from named/inherited contract or inference | `Not specified in destructure` | 43            |
| `splitModeFlash`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 44            |
| `showSplitPane`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 45            |
| `splitPaneCollapsed`              | Type from named/inherited contract or inference | `Not specified in destructure` | 46            |
| `splitListWidthPx`                | Type from named/inherited contract or inference | `Not specified in destructure` | 47            |
| `splitSecondaryView`              | Type from named/inherited contract or inference | `Not specified in destructure` | 48            |
| `onSubpageBack`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 50            |
| `onBack`                          | Type from named/inherited contract or inference | `Not specified in destructure` | 51            |
| `onSaveSettings`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 52            |
| `onHardReset`                     | Type from named/inherited contract or inference | `Not specified in destructure` | 53            |
| `onExportData`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 54            |
| `onImportData`                    | Type from named/inherited contract or inference | `Not specified in destructure` | 55            |
| `loadAddresses`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 56            |
| `onProviderChange`                | Type from named/inherited contract or inference | `Not specified in destructure` | 57            |
| `onAddCustomInstance`             | Type from named/inherited contract or inference | `Not specified in destructure` | 58            |
| `onLoadProviderInstances`         | Type from named/inherited contract or inference | `Not specified in destructure` | 59            |
| `onColorChange`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 60            |
| `onToggleGlobalZoom`              | Type from named/inherited contract or inference | `Not specified in destructure` | 61            |
| `onTogglePageZoom`                | Type from named/inherited contract or inference | `Not specified in destructure` | 62            |
| `onChangePageZoom`                | Type from named/inherited contract or inference | `Not specified in destructure` | 63            |
| `onToggleAddressColorTheme`       | Type from named/inherited contract or inference | `Not specified in destructure` | 64            |
| `onContrastLevelChange`           | Type from named/inherited contract or inference | `Not specified in destructure` | 65            |
| `onToggleDeveloperSettings`       | Type from named/inherited contract or inference | `Not specified in destructure` | 66            |
| `onToggleEnableLogging`           | Type from named/inherited contract or inference | `Not specified in destructure` | 67            |
| `onSetAutoCopy`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 68            |
| `onSetAutoRenew`                  | Type from named/inherited contract or inference | `Not specified in destructure` | 69            |
| `onSetAutoRenewScope`             | Type from named/inherited contract or inference | `Not specified in destructure` | 70            |
| `onSaveAutoRenewScope`            | Type from named/inherited contract or inference | `Not specified in destructure` | 71            |
| `onApplyAutoRenewToAll`           | Type from named/inherited contract or inference | `Not specified in destructure` | 72            |
| `onSetAutoRenewWindowMinutes`     | Type from named/inherited contract or inference | `Not specified in destructure` | 73            |
| `onSetProviderInstance`           | Type from named/inherited contract or inference | `Not specified in destructure` | 74            |
| `onSetNotificationsEnabled`       | Type from named/inherited contract or inference | `Not specified in destructure` | 75            |
| `onSetSoundEnabled`               | Type from named/inherited contract or inference | `Not specified in destructure` | 76            |
| `onSetExpiryWarningThreshold`     | Type from named/inherited contract or inference | `Not specified in destructure` | 77            |
| `onSetKeybindings`                | Type from named/inherited contract or inference | `Not specified in destructure` | 78            |
| `onSetEmailRetentionDays`         | Type from named/inherited contract or inference | `Not specified in destructure` | 79            |
| `onClearOldEmails`                | Type from named/inherited contract or inference | `Not specified in destructure` | 80            |
| `onSetFaviconCaching`             | Type from named/inherited contract or inference | `Not specified in destructure` | 81            |
| `onSetAutoRefreshInterval`        | Type from named/inherited contract or inference | `Not specified in destructure` | 82            |
| `onSetEmailPreviewMode`           | Type from named/inherited contract or inference | `Not specified in destructure` | 83            |
| `onSetDefaultDomain`              | Type from named/inherited contract or inference | `Not specified in destructure` | 84            |
| `onSetSelectedIdentityId`         | Type from named/inherited contract or inference | `Not specified in destructure` | 85            |
| `onRemoveFromBlocklist`           | Type from named/inherited contract or inference | `Not specified in destructure` | 86            |
| `onAddToBlocklist`                | Type from named/inherited contract or inference | `Not specified in destructure` | 87            |
| `onToggleBlocklist`               | Type from named/inherited contract or inference | `Not specified in destructure` | 88            |
| `onNavigateToIdentities`          | Type from named/inherited contract or inference | `Not specified in destructure` | 90            |
| `onNavigateToKeybindings`         | Type from named/inherited contract or inference | `Not specified in destructure` | 91            |
| `onNavigateToTagManagement`       | Type from named/inherited contract or inference | `Not specified in destructure` | 92            |
| `onNavigateToFiltersManagement`   | Type from named/inherited contract or inference | `Not specified in destructure` | 93            |
| `onNavigateToMailProvider`        | Type from named/inherited contract or inference | `Not specified in destructure` | 94            |
| `onNavigateToStoragePerformance`  | Type from named/inherited contract or inference | `Not specified in destructure` | 95            |
| `onNavigateToAddressAccentColors` | Type from named/inherited contract or inference | `Not specified in destructure` | 96            |
| `onNavigateToLabelManagement`     | Type from named/inherited contract or inference | `Not specified in destructure` | 97            |
| `onNavigateToAddresses`           | Type from named/inherited contract or inference | `Not specified in destructure` | 98            |
| `onNavigateToAutomation`          | Type from named/inherited contract or inference | `Not specified in destructure` | 99            |
| `onNavigateToConstantsSettings`   | Type from named/inherited contract or inference | `Not specified in destructure` | 100           |
| `onNavigateToDiagnostics`         | Type from named/inherited contract or inference | `Not specified in destructure` | 101           |
| `onOpenPlayground`                | Type from named/inherited contract or inference | `Not specified in destructure` | 102           |
| `onCreateIdentity`                | Type from named/inherited contract or inference | `Not specified in destructure` | 103           |
| `onToggleSplitPane`               | Type from named/inherited contract or inference | `Not specified in destructure` | 105           |
| `onWidthChange`                   | Type from named/inherited contract or inference | `Not specified in destructure` | 106           |
| `onExpandSplitPane`               | Type from named/inherited contract or inference | `Not specified in destructure` | 107           |
| `onCloseSecondary`                | Type from named/inherited contract or inference | `Not specified in destructure` | 108           |

Named property contract: `SettingsViewProps`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `splitSecondaryView && showSplitPane`
- `settingsPage.component`

## CMP-5FAD9F5B

### SidebarAddressPicker

Source: `src/ui/blocks/layout/SidebarAddressPicker.svelte`.

Static markup parents: [SidebarNav](#cmp-c9a04620).

Resolved child components: [Badge](#cmp-7c77467f), [InputField](#cmp-81aec6ce), [ProviderPill](#cmp-a9b404e0).

| Property          | Contract                              | Default / initializer          | Evidence line |
| ----------------- | ------------------------------------- | ------------------------------ | ------------- |
| `allAddresses`    | Required: `Address[]`                 | `Not specified in destructure` | 20            |
| `selectedEmail`   | Required: `string`                    | `Not specified in destructure` | 20            |
| `unreadByAddress` | Required: `Record<string, number>`    | `Not specified in destructure` | 20            |
| `onPick`          | Required: `(address: string) => void` | `Not specified in destructure` | 20            |
| `onClose`         | Required: `() => void`                | `Not specified in destructure` | 20            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `unread > 0`
- `status === 'archived'`
- `status === 'expired'`

## CMP-C9A04620

### SidebarNav

Source: `src/ui/blocks/layout/SidebarNav.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [SidebarAddressPicker](#cmp-5fad9f5b), [ProviderCreateMenu](#cmp-79c43c8f), [AppLogo](#cmp-c1a65523), [Icon](#cmp-db89c013), [NavIconIndicator](#cmp-609fb2d6), [ThemeToggle](#cmp-288a8ab1).

| Property                      | Contract                                                        | Default / initializer                                                                                   | Evidence line |
| ----------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------- |
| `currentView`                 | Optional: `View`                                                | `'mailbox' as View`                                                                                     | 57            |
| `context`                     | Optional: `'popup' \| 'sidepanel' \| 'app'`                     | `'popup' as 'popup' \| 'sidepanel' \| 'app'`                                                            | 58            |
| `collapsed`                   | Optional: `boolean`                                             | `false`                                                                                                 | 59            |
| `position`                    | Optional: `SidebarPosition`                                     | `DEFAULT_SIDEBAR_POSITION`                                                                              | 60            |
| `onToggleCollapse`            | Optional: `() => void`                                          | `() => {}`                                                                                              | 61            |
| `themeMode`                   | Optional: `'light' \| 'auto' \| 'dark'`                         | `'auto' as 'light' \| 'auto' \| 'dark'`                                                                 | 62            |
| `onThemeChange`               | Optional: `(mode: 'light' \| 'auto' \| 'dark') => void`         | `(_m: 'light' \| 'auto' \| 'dark') => {}`                                                               | 63            |
| `contrastLevel`               | Optional: `ContrastLevel`                                       | `'standard' as ContrastLevel`                                                                           | 64            |
| `onContrastChange`            | Optional: `(level: ContrastLevel) => void`                      | `(_c: ContrastLevel) => {}`                                                                             | 65            |
| `onNavigate`                  | Optional: `(view: View) => void`                                | `(_v: View) => {}`                                                                                      | 66            |
| `onLogoClick`                 | Optional: `() => void`                                          | `() => {}`                                                                                              | 67            |
| `organizeTab`                 | Optional: `'tags' \| 'labels' \| 'filters'`                     | `'tags' as 'tags' \| 'labels' \| 'filters'`                                                             | 68            |
| `autofillTab`                 | Optional: `'profiles' \| 'credentials' \| 'sites'`              | `'profiles' as 'profiles' \| 'credentials' \| 'sites'`                                                  | 69            |
| `mgmtTab`                     | Optional: `string`                                              | `'active'`                                                                                              | 70            |
| `onOrganizeTab`               | Optional: `(t: 'tags' \| 'labels' \| 'filters') => void`        | `(_t: 'tags' \| 'labels' \| 'filters') => {}`                                                           | 71            |
| `onAutofillTab`               | Optional: `(t: 'profiles' \| 'credentials' \| 'sites') => void` | `(_t: 'profiles' \| 'credentials' \| 'sites') => {}`                                                    | 72            |
| `onMgmtTab`                   | Optional: `(t: string) => void`                                 | `(_t: string) => {}`                                                                                    | 73            |
| `totalUnread`                 | Optional: `number`                                              | `0`                                                                                                     | 74            |
| `showBack`                    | Optional: `boolean`                                             | `false`                                                                                                 | 75            |
| `onBack`                      | Optional: `() => void`                                          | `() => {}`                                                                                              | 76            |
| `density`                     | Optional: `UiDensity`                                           | `'expanded' as UiDensity`                                                                               | 77            |
| `onDensityChange`             | Optional: `(value: UiDensity) => void`                          | `(_d: UiDensity) => {}`                                                                                 | 78            |
| `loading`                     | Optional: `boolean`                                             | `false`                                                                                                 | 79            |
| `onFabClick`                  | Optional: `(kind: SidebarFabKind) => void`                      | `(_kind: SidebarFabKind) => {}`                                                                         | 80            |
| `onCreateAddressWithProvider` | Optional: `(providerId: string, instanceId?: string) => void`   | `(_p: string, _i?: string) => {}`                                                                       | 81            |
| `onOpenProviderSettings`      | Optional: `() => void`                                          | `() => {}`                                                                                              | 82            |
| `providerInstances`           | Optional: `ProviderInstance[]`                                  | `[] as ProviderInstance[]`                                                                              | 83            |
| `mailboxListTab`              | Optional: `string`                                              | `'inbox' as string`                                                                                     | 84            |
| `onMailboxListTab`            | Optional: `(tab: string) => void`                               | `(_tab: string) => {}`                                                                                  | 85            |
| `mailboxLabels`               | Optional: `string[]`                                            | `[] as string[]`                                                                                        | 86            |
| `mailboxLabelCounts`          | Optional: `Record<string, number>`                              | `{} as Record<string, number>`                                                                          | 87            |
| `activeMailboxLabel`          | Optional: `string \| null`                                      | `null as string \| null`                                                                                | 88            |
| `onMailboxLabel`              | Optional: `(label: string \| null) => void`                     | `(_label: string \| null) => {}`                                                                        | 89            |
| `onMailboxFolderDrop`         | Optional: `(tab: string) => void`                               | `(_tab: string) => {}`                                                                                  | 90            |
| `onMailboxLabelDrop`          | Optional: `(label: string) => void`                             | `(_label: string) => {}`                                                                                | 91            |
| `selectedEmail`               | Optional: `string`                                              | `''`                                                                                                    | 92            |
| `allAddresses`                | Optional: `Address[]`                                           | `[] as Address[]`                                                                                       | 93            |
| `unreadByAddress`             | Optional: `Record<string, number>`                              | `{} as Record<string, number>`                                                                          | 94            |
| `onSelectAddress`             | Optional: `(address: string) => void`                           | `(_addr: string) => {}`                                                                                 | 95            |
| `mailboxFolderCounts`         | Optional: `Record<string, number>`                              | `{ all: 0, inbox: 0, archived: 0, deleted: 0, storedLocally: 0 } as Record<     string,     number   >` | 96            |
| `liveCount`                   | Optional: `number`                                              | `0`                                                                                                     | 100           |
| `inactiveCount`               | Optional: `number`                                              | `0`                                                                                                     | 101           |
| `tagCount`                    | Optional: `number`                                              | `0`                                                                                                     | 102           |
| `labelCount`                  | Optional: `number`                                              | `0`                                                                                                     | 103           |
| `filterCount`                 | Optional: `number`                                              | `0`                                                                                                     | 104           |
| `profileCount`                | Optional: `number`                                              | `0`                                                                                                     | 105           |
| `credentialCount`             | Optional: `number`                                              | `0`                                                                                                     | 106           |
| `onExpandApp`                 | Optional: `() => void`                                          | `undefined as (() => void) \| undefined`                                                                | 107           |

DOM event attributes: `onclick`, `oncontextmenu`, `ondragover`, `ondrop`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `showBack`
- `!iconRail`
- `iconRail`
- `fabKind !== 'none'`
- `item.view === 'mailbox' && totalUnread > 0`
- `context !== 'app'`
- `fabKind !== 'none'`
- `item.view === 'mailbox' && totalUnread > 0`
- `nested.length > 0`
- `active && sectionOpen && item.view === 'mailbox' && selectedEmail`
- `addressPickerOpen`
- `nested.length > 0 && sectionOpen`
- `typeof child.count === 'number'`
- `child.subtitle`
- `context !== 'app'`

Copy keys: `address.activeSubtitle`, `address.inactiveSubtitle`, `nav.credentialsSubtitle`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-9987B809

### SplitPaneEmptyState

Source: `src/ui/blocks/layout/SplitPaneEmptyState.svelte`.

Static markup parents: [AddressesSplitView](#cmp-a363f279), [AutofillSplitView](#cmp-58fd5cab), [MailboxSplitView](#cmp-7eb0dc54).

Resolved child components: [Icon](#cmp-db89c013).

| Property  | Contract                   | Default / initializer          | Evidence line |
| --------- | -------------------------- | ------------------------------ | ------------- |
| `kind`    | Required: `EmptyStateKind` | `Not specified in destructure` | 8             |
| `overlay` | Optional: `boolean`        | `false`                        | 9             |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `current.tips.length > 0`

## CMP-7FF26214

### SplitViewShell

Source: `src/ui/blocks/layout/SplitViewShell.svelte`.

Static markup parents: [AddressesSplitView](#cmp-a363f279), [AutofillSplitView](#cmp-58fd5cab), [MailboxSplitView](#cmp-7eb0dc54), [SettingsSplitView](#cmp-cb394bb1).

Resolved child components: [Icon](#cmp-db89c013).

| Property                   | Contract                            | Default / initializer                                                      | Evidence line |
| -------------------------- | ----------------------------------- | -------------------------------------------------------------------------- | ------------- |
| `layoutSplit`              | Required: `boolean`                 | `Not specified in destructure`                                             | 13            |
| `layoutVerticalSplit`      | Required: `boolean`                 | `Not specified in destructure`                                             | 14            |
| `splitModeFlash`           | Optional: `boolean`                 | `false`                                                                    | 15            |
| `showSplitPane`            | Required: `boolean`                 | `Not specified in destructure`                                             | 16            |
| `splitPaneCollapsed`       | Required: `boolean`                 | `Not specified in destructure`                                             | 17            |
| `hideDetailWhileSelecting` | Optional: `boolean`                 | `false`                                                                    | 18            |
| `splitListWidthPx`         | Required: `number`                  | `Not specified in destructure`                                             | 19            |
| `listMinWidth`             | Optional: `number`                  | `360`                                                                      | 20            |
| `listMaxWidth`             | Optional: `number`                  | `640`                                                                      | 21            |
| `listMaxWidthPct`          | Optional: `number`                  | `55`                                                                       | 22            |
| `detailMinWidth`           | Optional: `number`                  | `360`                                                                      | 23            |
| `detailClass`              | Optional: `string`                  | `'relative flex-1 overflow-hidden flex flex-col rounded-xl bg-md-surface'` | 24            |
| `detailStyle`              | Optional: `string`                  | `Not specified in destructure`                                             | 25            |
| `detailId`                 | Optional: `string`                  | `Not specified in destructure`                                             | 26            |
| `detailRef`                | Optional: `HTMLElement \| null`     | `$bindable<HTMLElement \| null>(null)`                                     | 27            |
| `mainPaneRelative`         | Optional: `boolean`                 | `true`                                                                     | 28            |
| `main`                     | Required: `Snippet`                 | `Not specified in destructure`                                             | 29            |
| `detail`                   | Required: `Snippet`                 | `Not specified in destructure`                                             | 30            |
| `onToggleSplitPane`        | Required: `() => void`              | `Not specified in destructure`                                             | 31            |
| `onWidthChange`            | Required: `(width: number) => void` | `Not specified in destructure`                                             | 32            |
| `onExpandSplitPane`        | Required: `() => void`              | `Not specified in destructure`                                             | 33            |

DOM event attributes: `onclick`, `onkeydown`, `onpointerdown`.

Conditional rendering predicates (evaluate in owning component state):

- `renderSplitPane`
- `layoutSplit`
- `layoutVerticalSplit`
- `layoutVerticalSplit && hideDetailWhileSelecting && !splitPaneCollapsed`
- `(layoutSplit \|\| layoutVerticalSplit) && splitPaneCollapsed`

Copy keys: `errors.storageWriteFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-13EBCEBB

### ViewFallback

Source: `src/ui/blocks/layout/ViewFallback.svelte`.

Static markup parents: [AddressDetailPane](#cmp-f7e58a47), [AddressesListPane](#cmp-575b11e0), [AutofillSplitView](#cmp-58fd5cab), [MailboxSplitView](#cmp-7eb0dc54), [MessageDetailPane](#cmp-2c21e2d1), [SecondaryViews](#cmp-f76adaf6), [SettingsSplitView](#cmp-cb394bb1), [SettingsView](#cmp-250ab9d7).

Resolved child components: [LoadingState](#cmp-ed980f02).

| Property | Contract            | Default / initializer | Evidence line |
| -------- | ------------------- | --------------------- | ------------- |
| `failed` | Optional: `boolean` | `false`               | 5             |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `failed`

## CMP-4A792DE8

### FilterList

Source: `src/ui/blocks/mail/FilterList.svelte`.

Static markup parents: [MailboxView](#cmp-d922dba9).

Resolved child components: [ModalDialog](#cmp-27ddf4b4), [SearchBar](#cmp-1b1b1d03), [Icon](#cmp-db89c013), [Avatar](#cmp-6476320f).

| Property                  | Contract                                        | Default / initializer                                                                                                                                                                                                                                         | Evidence line |
| ------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `searchQuery`             | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 40            |
| `sortBy`                  | Type from named/inherited contract or inference | `'newest'`                                                                                                                                                                                                                                                    | 41            |
| `otpOnly`                 | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 42            |
| `unreadOnly`              | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 43            |
| `hasAttachment`           | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 44            |
| `senderDomain`            | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 45            |
| `senderEmail`             | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 46            |
| `recipient`               | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 47            |
| `subject`                 | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 48            |
| `notSenderDomain`         | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 49            |
| `notSenderEmail`          | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 50            |
| `notRecipient`            | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 51            |
| `notSubject`              | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 52            |
| `selectedSenders`         | Type from named/inherited contract or inference | `[] as string[]`                                                                                                                                                                                                                                              | 53            |
| `dateFrom`                | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 54            |
| `dateTo`                  | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 55            |
| `emails`                  | Type from named/inherited contract or inference | `[] as Email[]`                                                                                                                                                                                                                                               | 56            |
| `savedSearchFilters`      | Type from named/inherited contract or inference | `[] as SavedSearchFilter[]`                                                                                                                                                                                                                                   | 57            |
| `onSearchChange`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 58            |
| `onSortChange`            | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 59            |
| `onOtpOnlyChange`         | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 60            |
| `onUnreadOnlyChange`      | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 61            |
| `onHasAttachmentChange`   | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 62            |
| `onSenderDomainChange`    | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 63            |
| `onSelectedSendersChange` | Type from named/inherited contract or inference | `(_v: string[]) => {}`                                                                                                                                                                                                                                        | 64            |
| `onDateFromChange`        | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 65            |
| `onDateToChange`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 66            |
| `onClearFilters`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 67            |
| `onSaveFilter`            | Type from named/inherited contract or inference | `(     _name: string,     _searchQuery: string,     _hasOTP: boolean,     _hasAttachment: boolean,     _senderDomain: string,     _dateFrom: string,     _dateTo: string,     _selectedSenders: string[],     _sortBy: string,     _recipient: string,     …` | 68            |
| `onLoadFilter`            | Type from named/inherited contract or inference | `(_filter: SavedSearchFilter) => {}`                                                                                                                                                                                                                          | 82            |
| `onRenameFilter`          | Type from named/inherited contract or inference | `(_id: string, _name: string) => {}`                                                                                                                                                                                                                          | 83            |
| `onDeleteFilter`          | Type from named/inherited contract or inference | `(_id: string) => {}`                                                                                                                                                                                                                                         | 84            |
| `onRefreshMailbox`        | Type from named/inherited contract or inference | `async () => {}`                                                                                                                                                                                                                                              | 85            |
| `emailsLoading`           | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 87            |
| `onToggleNotifications`   | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 88            |
| `notificationsEnabled`    | Type from named/inherited contract or inference | `true`                                                                                                                                                                                                                                                        | 89            |
| `currentAddress`          | Type from named/inherited contract or inference | `'' as string`                                                                                                                                                                                                                                                | 91            |
| `onSearchFocus`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 92            |
| `onSearchBlur`            | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 93            |
| `onFilterClick`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 94            |
| `layoutMenu`              | Type from named/inherited contract or inference | `undefined as Snippet \| undefined`                                                                                                                                                                                                                           | 96            |
| `showFilterMenuExternal`  | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 98            |

Named property contract: `FilterQueryProps & {   /** Parent sets true while checkEmails / refresh is in flight */   emailsLoading?: boolean;   /** Current mailbox address - used for per-address notification snooze */   currentAddress?: string;   onSearchFocus?: () => void;   onSearchBlur?: () => void;   onFilterClick?: () => void;   /** Optional layout control rendered just before the refresh control */   layoutMenu?: Snippet<[]>;   /** When true, parent shows “filters applied” strip; chips stay available */   showFilterMenuExternal?: boolean; }`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onchange`, `onclick`, `onfocusin`, `onfocusout`, `onkeydown`, `onmouseenter`.

Conditional rendering predicates (evaluate in owning component state):

- `!searchFocused`
- `filterMenuOpen && !searchFocused`
- `savedSearchFilters.length > 0`
- `filterFlyout === 'from'`
- `isSelected`
- `filterFlyout === 'sort'`
- `sortBy === val`
- `filterFlyout === 'date'`
- `filterFlyout === 'saved'`
- `!searchFocused && layoutMenu`
- `!searchFocused`
- `searchFocused`
- `selectedSenders.length === 0 && !senderDomain && !senderEmail`
- `selectedSenders.length === 1`
- `selectedSenders.length > 1`
- `senderDomain`
- `senderEmail`
- `fromDropdownOpen`
- `selectedSenders.length > 0`
- `senderSuggestions.length > 0`
- `isSelected`
- `sortDropdownOpen`
- `dateDropdownOpen`
- `!showCustomRange`
- `datePreset === preset.value`
- `savedSearchFilters.length > 0`
- `savedFiltersDropdownOpen`
- `builtInPresetsOpen`
- `savedSearchFilters.length > 0`
- `sortBy !== 'newest' \|\| otpOnly \|\| unreadOnly \|\| hasAttachment \|\| dateFrom \|\| dateTo \|\| selectedSenders.length > 0 \|\| searchQuery`
- `!currentFilterSaved && (sortBy !== 'newest' \|\| otpOnly \|\| unreadOnly \|\| hasAttachment \|\| dateFrom \|\| dateTo \|\| selectedSenders.length > 0 \|\| searchQuery !== '')`
- `showSaveFilter`
- `manageFiltersOpen`
- `renamingFilterId === filter.id`
- `savedSearchFilters.length === 0`

Named render regions: `prefixContent`, `filterControl`, `footer`.

Copy keys: `filters.date`, `inbox.dateChipFrom`, `inbox.dateChipUntil`, `inbox.datePreset6Months`, `inbox.datePresetAny`, `inbox.datePresetMonth`, `inbox.datePresetWeek`, `inbox.datePresetYear`, `inbox.searchShortcut.fromDesc`, `inbox.searchShortcut.fromLabel`, `inbox.searchShortcut.hasAttachmentDesc`, `inbox.searchShortcut.hasAttachmentLabel`, `inbox.searchShortcut.isOtpDesc`, `inbox.searchShortcut.isOtpLabel`, `inbox.searchShortcut.isUnreadDesc`, `inbox.searchShortcut.isUnreadLabel`, `inbox.searchShortcut.notFromDesc`, `inbox.searchShortcut.notFromLabel`, `inbox.searchShortcut.notSubjectDesc`, `inbox.searchShortcut.notSubjectLabel`, `inbox.searchShortcut.notToDesc`, `inbox.searchShortcut.notToLabel`, `inbox.searchShortcut.subjectDesc`, `inbox.searchShortcut.subjectLabel`, `inbox.searchShortcut.toDesc`, `inbox.searchShortcut.toLabel`, `inbox.viewOptions.sortAscShort`, `inbox.viewOptions.sortByDate`, `inbox.viewOptions.sortBySenderEmail`, `inbox.viewOptions.sortBySenderName`, `inbox.viewOptions.sortBySubject`, `inbox.viewOptions.sortDescShort`, `inbox.viewOptions.sortNewestShort`, `inbox.viewOptions.sortOldestShort`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-AB4C7EB2

### ListSelectionBar

Source: `src/ui/blocks/mail/ListSelectionBar.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract                               | Default / initializer       | Evidence line |
| ----------- | -------------------------------------- | --------------------------- | ------------- |
| `onMeasure` | Optional: `(offsetPx: number) => void` | `(_offsetPx: number) => {}` | 38            |

DOM event attributes: `onclick`, `ondragenter`, `ondragover`, `ondrop`.

Conditional rendering predicates (evaluate in owning component state):

- `current`
- `current.state.actions.length > 0`

Copy keys: `inbox.emailActions.allSelected`, `inbox.emailActions.selectAll`, `inbox.emailActions.selectAllMatching`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-36153904

### MailboxStripDock

Source: `src/ui/blocks/mail/MailboxStripDock.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [IconButton](#cmp-9394f6d2).

| Property     | Contract                                 | Default / initializer          | Evidence line |
| ------------ | ---------------------------------------- | ------------------------------ | ------------- |
| `items`      | Required: `MailboxStripTab[]`            | `Not specified in destructure` | 24            |
| `active`     | Required: `MailboxStripId`               | `Not specified in destructure` | 24            |
| `collapsed`  | Required: `boolean`                      | `Not specified in destructure` | 24            |
| `onSelect`   | Required: `(id: MailboxStripId) => void` | `Not specified in destructure` | 24            |
| `onCollapse` | Required: `(collapsed: boolean) => void` | `Not specified in destructure` | 24            |
| `children`   | Required: `Snippet`                      | `Not specified in destructure` | 24            |

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `items.length > 1`
- `item.count`
- `item.attention`
- `active === item.id`

## CMP-65798984

### MessageTabs

Source: `src/ui/blocks/mail/MessageTabs.svelte`.

Static markup parents: [MailboxSplitView](#cmp-7eb0dc54).

Resolved child components: [Dropdown](#cmp-92db346b), [FaviconImage](#cmp-4d9bfe47), [IconButton](#cmp-9394f6d2).

| Property    | Contract                          | Default / initializer          | Evidence line |
| ----------- | --------------------------------- | ------------------------------ | ------------- |
| `tabs`      | Required: `OpenedMessageTab[]`    | `Not specified in destructure` | 13            |
| `activeKey` | Required: `string`                | `Not specified in destructure` | 14            |
| `idPrefix`  | Required: `string`                | `Not specified in destructure` | 15            |
| `onSelect`  | Required: `(key: string) => void` | `Not specified in destructure` | 16            |
| `onClose`   | Required: `(key: string) => void` | `Not specified in destructure` | 17            |

DOM event attributes: `onauxclick`, `onchange`, `onclick`, `onkeydown`.

Copy keys: `activity.noSubject`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-849F260D

### ResponsiveMailboxTags

Source: `src/ui/blocks/mail/ResponsiveMailboxTags.svelte`.

Static markup parents: [MailboxView](#cmp-d922dba9).

Resolved child components: [TagPill](#cmp-185ee600).

| Property       | Contract                             | Default / initializer          | Evidence line |
| -------------- | ------------------------------------ | ------------------------------ | ------------- |
| `account`      | Required: `Address`                  | `Not specified in destructure` | 15            |
| `tagColors`    | Required: `Record<string, string>`   | `Not specified in destructure` | 16            |
| `tagAddresses` | Required: `Record<string, string[]>` | `Not specified in destructure` | 17            |
| `onClick`      | Required: `() => void`               | `Not specified in destructure` | 18            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `tags.length === 0`
- `index < tags.length - 1`

## CMP-317D6235

### VerificationHistory

Source: `src/ui/blocks/mail/VerificationHistory.svelte`.

Static markup parents: [MailboxView](#cmp-d922dba9).

Resolved child components: [ButtonGroup](#cmp-44d2843d), [Icon](#cmp-db89c013), [FaviconImage](#cmp-4d9bfe47).

| Property         | Contract                                                           | Default / initializer          | Evidence line |
| ---------------- | ------------------------------------------------------------------ | ------------------------------ | ------------- |
| `items`          | Required: `VerificationItem[]`                                     | `Not specified in destructure` | 20            |
| `mode`           | Required: `'address' \| 'website'`                                 | `Not specified in destructure` | 21            |
| `currentAddress` | Required: `string`                                                 | `Not specified in destructure` | 22            |
| `now`            | Required: `number`                                                 | `Not specified in destructure` | 23            |
| `loading`        | Optional: `boolean`                                                | `false`                        | 24            |
| `error`          | Optional: `boolean`                                                | `false`                        | 25            |
| `saving`         | Optional: `boolean`                                                | `false`                        | 26            |
| `onMode`         | Required: `(mode: 'address' \| 'website') => void`                 | `Not specified in destructure` | 27            |
| `onOpenLink`     | Required: `(url: string, address?: string) => void`                | `Not specified in destructure` | 28            |
| `onOpenMessage`  | Required: `(email: Email) => void`                                 | `Not specified in destructure` | 29            |
| `onToast`        | Required: `(message: string, type?: 'error' \| 'success') => void` | `Not specified in destructure` | 30            |
| `onChoose`       | Optional: `(item: VerificationItem) => void`                       | `Not specified in destructure` | 31            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `items.length`
- `loading`
- `error`
- `!loading && groups.length === 0`
- `mode === 'website' && group.key`
- `!showHistory && !group.sections.some((section) => section.items.some(isCurrent))`
- `visibleItems.length`
- `mode === 'address' && section.key`
- `onChoose`
- `status === 'expired'`
- `status === 'earlier'`
- `item.kind === 'link'`

Copy keys: `inbox.copyFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-ACA27AB0

### VerificationSettings

Source: `src/ui/blocks/mail/VerificationSettings.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [SettingCard](#cmp-678db146), [InputField](#cmp-81aec6ce).

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: `onblur`, `onkeydown`.

Copy keys: `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-EAD40926

### CommandPalette

Source: `src/ui/blocks/overlays/CommandPalette.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [Icon](#cmp-db89c013), [IconButton](#cmp-9394f6d2).

| Property   | Contract                     | Default / initializer    | Evidence line |
| ---------- | ---------------------------- | ------------------------ | ------------- |
| `open`     | Optional: `boolean`          | `$bindable(false)`       | 23            |
| `commands` | Optional: `PaletteCommand[]` | `[] as PaletteCommand[]` | 24            |
| `onClose`  | Optional: `() => void`       | `() => {}`               | 25            |

DOM event attributes: `onclick`, `onkeydown`, `onmouseenter`.

Conditional rendering predicates (evaluate in owning component state):

- `open`
- `filtered.length === 0`
- `cmd.icon`
- `cmd.hint`

## CMP-C4A24F95

### KeyboardShortcutsCheatSheet

Source: `src/ui/blocks/overlays/KeyboardShortcutsCheatSheet.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [Icon](#cmp-db89c013).

| Property         | Contract                         | Default / initializer        | Evidence line |
| ---------------- | -------------------------------- | ---------------------------- | ------------- |
| `open`           | Optional: `boolean`              | `false`                      | 14            |
| `keybindings`    | Optional: `Partial<Keybindings>` | `{} as Partial<Keybindings>` | 15            |
| `onClose`        | Optional: `() => void`           | `() => {}`                   | 16            |
| `onOpenSettings` | Optional: `() => void`           | `() => {}`                   | 17            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `open`

## CMP-D603DE25

### Onboarding

Source: `src/ui/blocks/overlays/Onboarding.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [LanguageSwitcher](#cmp-cfccf75c), [ButtonGroup](#cmp-44d2843d), [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4), [Radio](#cmp-3abbbc90).

| Property             | Contract                                                                        | Default / initializer          | Evidence line |
| -------------------- | ------------------------------------------------------------------------------- | ------------------------------ | ------------- |
| `onCreateAddress`    | Required: `(provider: string, preparationId?: string) => void \| Promise<void>` | `Not specified in destructure` | 34            |
| `onStartProductTour` | Optional: `() => void`                                                          | `() => {}`                     | 35            |
| `onImportBackup`     | Optional: `() => void`                                                          | `() => {}`                     | 36            |
| `introBoundsEl`      | Optional: `HTMLElement \| null`                                                 | `null`                         | 37            |

DOM event attributes: `onchange`, `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `step === 1`
- `introActive`
- `providers.length > 0`
- `createError`

Named render regions: `supportIndicator`, `pageInformation`.

Copy keys: `address.unavailable`, `onboarding.noExpiry`, `onboarding.pingDnsFailed`, `onboarding.pingRequestFailed`, `onboarding.pingUnreadable`, `onboarding.pingValidationFailed`, `onboarding.pinging`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-FEFF3BD9

### ProductTour

Source: `src/ui/blocks/overlays/ProductTour.svelte`.

Static markup parents: [AppShell](#cmp-2b0910b4).

Resolved child components: [Btn](#cmp-52a3d2b4), [IconButton](#cmp-9394f6d2).

| Property      | Contract                                          | Default / initializer       | Evidence line |
| ------------- | ------------------------------------------------- | --------------------------- | ------------- |
| `open`        | Optional: `boolean`                               | `false`                     | 14            |
| `steps`       | Optional: `ProductTourStep[]`                     | `[] as ProductTourStep[]`   | 15            |
| `currentView` | Optional: `View`                                  | `'mailbox' as View`         | 16            |
| `onNavigate`  | Optional: `(view: View) => void \| Promise<void>` | `async (_view: View) => {}` | 17            |
| `onComplete`  | Optional: `() => void`                            | `() => {}`                  | 18            |
| `onSkip`      | Optional: `() => void`                            | `() => {}`                  | 19            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `open && step`
- `hole.visible`
- `!isFirst`

## CMP-0EDDC93F

### ShortcutDiscovery

Source: `src/ui/blocks/overlays/ShortcutDiscovery.svelte`.

Static markup parents: [AppLayout](#cmp-38fea4d7).

Resolved child components: None.

| Property            | Contract                | Default / initializer          | Evidence line |
| ------------------- | ----------------------- | ------------------------------ | ------------- |
| `currentView`       | Required: `View`        | `Not specified in destructure` | 8             |
| `keybindings`       | Required: `Keybindings` | `Not specified in destructure` | 9             |
| `hasMessages`       | Required: `boolean`     | `Not specified in destructure` | 10            |
| `hasEmail`          | Required: `boolean`     | `Not specified in destructure` | 11            |
| `hasOtp`            | Required: `boolean`     | `Not specified in destructure` | 12            |
| `hasSelectableRows` | Required: `boolean`     | `Not specified in destructure` | 13            |

DOM event attributes: None found.

## CMP-CFCCF75C

### LanguageSwitcher

Source: `src/ui/blocks/widgets/LanguageSwitcher.svelte`.

Static markup parents: [Onboarding](#cmp-d603de25), [SettingsView](#cmp-ff518d12).

Resolved child components: None.

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: None found.

Copy keys: `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-B0BECD4D

### ActiveFilterChips

Source: `src/ui/components/composites/ActiveFilterChips.svelte`.

Static markup parents: [AttachmentLibraryDialog](#cmp-5e2e507d), [RelatedMessagesDialog](#cmp-2d5ecc7c), [AddressesView](#cmp-756c04ad).

Resolved child components: [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

| Property   | Contract                                         | Default / initializer          | Evidence line |
| ---------- | ------------------------------------------------ | ------------------------------ | ------------- |
| `filters`  | Required: `Array<{ id: string; label: string }>` | `Not specified in destructure` | 9             |
| `onRemove` | Required: `(id: string) => void`                 | `Not specified in destructure` | 10            |
| `onClear`  | Required: `() => void`                           | `Not specified in destructure` | 11            |
| `onEmpty`  | Optional: `() => void`                           | `Not specified in destructure` | 12            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `filters.length`

## CMP-87A6BF93

### AppLoadingSkeleton

Source: `src/ui/components/composites/AppLoadingSkeleton.svelte`.

Static markup parents: [App](#cmp-56dae5f2), [Popup](#cmp-e6e27375), [Sidepanel](#cmp-7e5b06e0), [AttachmentLibraryDialog](#cmp-5e2e507d), [RelatedMessagesDialog](#cmp-2d5ecc7c), [AppShell](#cmp-2b0910b4).

Resolved child components: [Skeleton](#cmp-e858aedf).

| Property    | Contract           | Default / initializer          | Evidence line |
| ----------- | ------------------ | ------------------------------ | ------------- |
| `className` | Optional: `string` | `''`                           | 9             |
| `ariaLabel` | Optional: `string` | `Not specified in destructure` | 9             |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

## CMP-20F2A18E

### BottomSheet

Source: `src/ui/components/composites/BottomSheet.svelte`.

Static markup parents: [AddressSelectorDrawer](#cmp-908be1f8), [ModalDialog](#cmp-27ddf4b4).

Resolved child components: [IconButton](#cmp-9394f6d2).

| Property            | Contract                                   | Default / initializer          | Evidence line |
| ------------------- | ------------------------------------------ | ------------------------------ | ------------- |
| `open`              | Required: `boolean`                        | `Not specified in destructure` | 47            |
| `title`             | Optional: `string`                         | `Not specified in destructure` | 48            |
| `wrapTitle`         | Optional: `boolean`                        | `false`                        | 49            |
| `subtitle`          | Optional: `string`                         | `Not specified in destructure` | 50            |
| `compact`           | Optional: `boolean`                        | `false`                        | 51            |
| `showCloseButton`   | Optional: `boolean`                        | `true`                         | 52            |
| `dismissible`       | Optional: `boolean`                        | `true`                         | 53            |
| `maxWidth`          | Optional: `'sm' \| 'md' \| 'lg' \| 'full'` | `'md'`                         | 54            |
| `ariaLabel`         | Optional: `string`                         | `Not specified in destructure` | 55            |
| `onClose`           | Required: `() => void`                     | `Not specified in destructure` | 56            |
| `children`          | Optional: `Snippet`                        | `Not specified in destructure` | 57            |
| `bodyScroll`        | Optional: `boolean`                        | `true`                         | 58            |
| `footer`            | Optional: `Snippet`                        | `Not specified in destructure` | 59            |
| `headerActions`     | Optional: `Snippet`                        | `Not specified in destructure` | 60            |
| `dialogRef`         | Optional: `HTMLElement \| null`            | `$bindable(null)`              | 61            |
| `surfaceClass`      | Optional: `string`                         | `''`                           | 62            |
| `contentClass`      | Optional: `string`                         | `''`                           | 63            |
| `progress`          | Optional: `ProgressProps \| null`          | `Not specified in destructure` | 64            |
| `activityDialogKey` | Optional: `ActivityDialogKey`              | `'dialog:other'`               | 65            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `open`
- `title \|\| subtitle \|\| showCloseButton \|\| headerActions`
- `title \|\| headerActions \|\| (showCloseButton && dismissible)`
- `title`
- `headerActions`
- `showCloseButton && dismissible`
- `subtitle`
- `progress`
- `children`
- `footer`

## CMP-44D2843D

### ButtonGroup

Source: `src/ui/components/composites/ButtonGroup.svelte`.

Additional optional prop: `deferUntilVisible?: boolean`, default false and
locked for the mounted group's lifetime. It defers only initial fitting, not
rendering or interaction; Activity event rows opt in. See
[PERF-NAV-003](../04-engineering/Brave-Navigation-CPU.md#perf-nav-003--fit-offscreen-activity-actions-when-needed).

Static markup parents: [ActivityDashboardDialog](#cmp-5e59e21b), [ActivityExplorer](#cmp-185e7787), [AddressSelectorDrawer](#cmp-908be1f8), [AttachmentLibraryDialog](#cmp-5e2e507d), [ConfirmDialog](#cmp-fdcfe9ef), [VerificationHistory](#cmp-317d6235), [Onboarding](#cmp-d603de25), [AboutView](#cmp-8942fd70), [IdentitiesView](#cmp-09763b78), [SitesView](#cmp-3a78e89e), [MailboxView](#cmp-d922dba9).

Resolved child components: None.

| Property     | Contract                                        | Default / initializer          | Evidence line |
| ------------ | ----------------------------------------------- | ------------------------------ | ------------- |
| `children`   | Required: `Snippet`                             | `Not specified in destructure` | 18            |
| `tier`       | Optional: `ActionBtnTier`                       | `Not specified in destructure` | 18            |
| `stacked`    | Optional: `boolean`                             | `Not specified in destructure` | 18            |
| `class`      | Type from named/inherited contract or inference | `Not specified in destructure` | 18            |
| `style`      | Type from named/inherited contract or inference | `Not specified in destructure` | 18            |
| `attributes` | Type from named/inherited contract or inference | `Not specified in destructure` | 18            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

## CMP-E9FDB15F

### ColorPicker

Source: `src/ui/components/composites/ColorPicker.svelte`.

Static markup parents: [TagDialog](#cmp-2a02e3e8), [OrganizeView](#cmp-706a1152), [SettingsView](#cmp-ff518d12).

Resolved child components: [Icon](#cmp-db89c013), [IconButton](#cmp-9394f6d2), [InputField](#cmp-81aec6ce).

| Property       | Contract                          | Default / initializer                                                                                                                                                     | Evidence line |
| -------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `value`        | Optional: `string`                | `$bindable('')`                                                                                                                                                           | 18            |
| `ariaLabel`    | Optional: `string`                | `''`                                                                                                                                                                      | 19            |
| `presets`      | Optional: `string[]`              | `[     '#4c662b',     '#445e91',     '#7d5260',     '#006a6a',     '#8b5000',     '#ba1a1a',     '#6750a4',     '#006e1c',     '#984061',     '#006493',   ] as string[]` | 20            |
| `onChange`     | Optional: `(hex: string) => void` | `(_hex: string) => {}`                                                                                                                                                    | 32            |
| `allowClear`   | Optional: `boolean`               | `true`                                                                                                                                                                    | 33            |
| `presentation` | Optional: `'popover' \| 'field'`  | `'popover'`                                                                                                                                                               | 34            |
| `disabled`     | Optional: `boolean`               | `false`                                                                                                                                                                   | 35            |
| `triggerSize`  | Optional: `'compact' \| 'touch'`  | `'compact'`                                                                                                                                                               | 36            |
| `triggerIcon`  | Optional: `KnownIconName`         | `Not specified in destructure`                                                                                                                                            | 37            |

DOM event attributes: `onblur`, `onclick`, `oninput`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `presentation === 'field'`
- `triggerIcon`
- `allowClear && value`
- `open`
- `presets.length > 0`
- `value?.toLowerCase() === hex.toLowerCase()`

Copy keys: `preferences.chooseThemeColor`, `preferences.invalidHex`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-6DDB99D8

### CopyButton

Source: `src/ui/components/composites/CopyButton.svelte`.

Static markup parents: [TotpBadge](#cmp-bd178ac0), [AddressView](#cmp-8e08c261), [SavedLoginsView](#cmp-7f1ab946), [MailView](#cmp-fd4c8a2a).

Resolved child components: [Icon](#cmp-db89c013).

| Property       | Contract                                      | Default / initializer          | Evidence line |
| -------------- | --------------------------------------------- | ------------------------------ | ------------- |
| `text`         | Required: `string`                            | `''`                           | 9             |
| `purgeDelayMs` | Optional: `number`                            | `60000`                        | 10            |
| `sensitive`    | Optional: `boolean`                           | `false`                        | 11            |
| `label`        | Optional: `string`                            | `''`                           | 12            |
| `tooltip`      | Optional: `string`                            | `''`                           | 13            |
| `size`         | Optional: `'sm' \| 'md' \| 'lg'`              | `'md'`                         | 14            |
| `variant`      | Optional: `'ghost' \| 'surface' \| 'primary'` | `'ghost'`                      | 15            |
| `class`        | Optional: `string`                            | `''`                           | 16            |
| `onCopied`     | Optional: `() => void`                        | `Not specified in destructure` | 17            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `label`

Copy keys: `common.copied`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-E049FC89

### DragHint

Source: `src/ui/components/composites/DragHint.svelte`.

Static markup parents: [AddressesView](#cmp-756c04ad), [SavedLoginsView](#cmp-7f1ab946).

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract               | Default / initializer          | Evidence line |
| ----------- | ---------------------- | ------------------------------ | ------------- |
| `hintKey`   | Required: `string`     | `Not specified in destructure` | 10            |
| `text`      | Required: `string`     | `Not specified in destructure` | 11            |
| `visible`   | Optional: `boolean`    | `false`                        | 12            |
| `onDismiss` | Optional: `() => void` | `() => {}`                     | 13            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `shown && !dismissed`

## CMP-BA8BF0DD

### EmailBody

Source: `src/ui/components/composites/EmailBody.svelte`.

Static markup parents: [MailView](#cmp-fd4c8a2a).

Resolved child components: None.

| Property | Contract           | Default / initializer | Evidence line |
| -------- | ------------------ | --------------------- | ------------- |
| `html`   | Optional: `string` | `''`                  | 53            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

## CMP-CC5F8B2A

### EmptyState

Source: `src/ui/components/composites/EmptyState.svelte`.

Static markup parents: [AttachmentLibraryDialog](#cmp-5e2e507d), [RelatedMessagesDialog](#cmp-2d5ecc7c), [AppShell](#cmp-2b0910b4), [AutomationView](#cmp-e634bb6a), [OrganizeView](#cmp-706a1152), [AddressesView](#cmp-756c04ad), [AutofillView](#cmp-1b263ec0), [IdentitiesView](#cmp-09763b78), [SavedLoginsView](#cmp-7f1ab946), [SitesView](#cmp-3a78e89e), [MailView](#cmp-fd4c8a2a), [MailboxView](#cmp-d922dba9), [ConstantsSettingsView](#cmp-b493d8f7).

Resolved child components: [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

| Property        | Contract                                          | Default / initializer          | Evidence line |
| --------------- | ------------------------------------------------- | ------------------------------ | ------------- |
| `icon`          | Optional: `KnownIconName`                         | `'inbox'`                      | 8             |
| `iconName`      | Optional: `KnownIconName`                         | `Not specified in destructure` | 9             |
| `title`         | Optional: `string`                                | `''`                           | 10            |
| `description`   | Optional: `string`                                | `''`                           | 11            |
| `actionLabel`   | Optional: `string`                                | `''`                           | 12            |
| `onAction`      | Optional: `() => void`                            | `Not specified in destructure` | 13            |
| `actionVariant` | Optional: `'primary' \| 'secondary' \| 'outline'` | `'primary'`                    | 14            |
| `compact`       | Optional: `boolean`                               | `false`                        | 15            |
| `fillParent`    | Optional: `boolean`                               | `false`                        | 17            |
| `class`         | Optional: `string`                                | `''`                           | 18            |
| `children`      | Optional: `Snippet`                               | `Not specified in destructure` | 19            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `displayIcon`
- `description`
- `children`
- `actionLabel && onAction`

## CMP-CE421A39

### FloatingAction

Source: `src/ui/components/composites/FloatingAction.svelte`.

Static markup parents: [AboutView](#cmp-8942fd70), [ActivityView](#cmp-038b2119), [AutomationView](#cmp-e634bb6a), [OrganizeView](#cmp-706a1152), [SettingsView](#cmp-ff518d12), [AutofillView](#cmp-1b263ec0).

Resolved child components: None.

| Property   | Contract                   | Default / initializer                     | Evidence line |
| ---------- | -------------------------- | ----------------------------------------- | ------------- |
| `kind`     | Optional: `SidebarFabKind` | `'createAddress' as SidebarFabKind`       | 14            |
| `icon`     | Optional: `KnownIconName`  | `undefined as KnownIconName \| undefined` | 15            |
| `labelKey` | Optional: `string`         | `undefined as string \| undefined`        | 16            |
| `label`    | Optional: `string`         | `undefined as string \| undefined`        | 17            |
| `onclick`  | Optional: `() => void`     | `() => {}`                                | 18            |

DOM event attributes: `onclick`.

## CMP-3020F4E8

### LanguageMenu

Source: `src/ui/components/composites/LanguageMenu.svelte`.

Static markup parent: LanguageSwitcher, whose consumers include Settings, onboarding and SidebarNav.

Resolved child components: [Icon](#cmp-db89c013), CountryFlag. Current local artwork, portal placement and keyboard behavior are specified in [REQ-UI27-003](../02-interface/Mailbox-Rows-Sidebar-and-Search-States.md).

| Property            | Contract                                                                    | Default / initializer       | Evidence line |
| ------------------- | --------------------------------------------------------------------------- | --------------------------- | ------------- |
| `languages`         | Optional: `LanguageOption[]`                                                | `[] as LanguageOption[]`    | 34            |
| `currentLanguage`   | Optional: `string`                                                          | `'en'`                      | 35            |
| `onSelect`          | Optional: `(code: string) => void`                                          | `(_code: string) => {}`     | 36            |
| `onRequestLanguage` | Optional: `() => void`                                                      | `() => {}`                  | 37            |
| `align`             | Optional: `'start' \| 'end'`                                                | `'end' as 'start' \| 'end'` | 38            |
| `class`             | Optional: `string`                                                          | `''`                        | 39            |
| `compact`           | Optional: `boolean`                                                         | `false`                     | props         |
| `flagOnly`          | Optional: `boolean`; compact trigger hides language code                    | `false`                     | props         |
| `placement`         | Optional: `'auto' \| 'right'`; right opens beside trigger and flips at edge | `'auto'`                    | props         |
| `disabled`          | Optional: `boolean`; prevents trigger interaction                           | `false`                     | props         |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `isOpen`
- `currentLanguage === lang.code`

## CMP-2889ECDF

### MenuList

Source: `src/ui/components/composites/MenuList.svelte`.

Static markup parents: [AddressCard](#cmp-4651ec2a), [ThemeToggle](#cmp-288a8ab1), [AddressesView](#cmp-756c04ad).

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract                                        | Default / initializer           | Evidence line |
| ----------- | ----------------------------------------------- | ------------------------------- | ------------- |
| `items`     | Optional: `MenuListItem[]`                      | `[] as MenuListItem[]`          | 30            |
| `onSelect`  | Optional: `(id: string) => void`                | `(_id: string) => {}`           | 31            |
| `class`     | Optional: `string`                              | `''`                            | 32            |
| `role`      | Optional: `'menu' \| 'listbox'`                 | `'menu' as 'menu' \| 'listbox'` | 33            |
| `ariaLabel` | Optional: `string`                              | `''`                            | 34            |
| `children`  | Optional: `Snippet`                             | `Not specified in destructure`  | 35            |
| `floating`  | Optional: `AnchoredFlyoutOptions`               | `Not specified in destructure`  | 36            |
| `restProps` | Type from named/inherited contract or inference | `Not specified in destructure`  | 37            |
| ``          | Required: `unknown`                             | `See inherited/named contract`  | 47            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `children`
- `item.icon`
- `item.trailing`

## CMP-B1BFE1ED

### MessageSourcePreview

Source: `src/ui/components/composites/MessageSourcePreview.svelte`.

Static markup parents: [AttachmentLibraryDialog](#cmp-5e2e507d), [RelatedMessagesDialog](#cmp-2d5ecc7c).

Resolved child components: [Btn](#cmp-52a3d2b4).

| Property  | Contract               | Default / initializer          | Evidence line |
| --------- | ---------------------- | ------------------------------ | ------------- |
| `message` | Required: `Email`      | `Not specified in destructure` | 9             |
| `inbox`   | Required: `string`     | `Not specified in destructure` | 10            |
| `body`    | Required: `string`     | `Not specified in destructure` | 11            |
| `onBack`  | Required: `() => void` | `Not specified in destructure` | 12            |

DOM event attributes: `onclick`.

## CMP-27DDF4B4

### ModalDialog

Source: `src/ui/components/composites/ModalDialog.svelte`.

Static markup parents: [ActivityDashboardDialog](#cmp-5e59e21b), [ActivityExplorer](#cmp-185e7787), [AddressSelectorDrawer](#cmp-908be1f8), [AttachmentLibraryDialog](#cmp-5e2e507d), [ConfirmDialog](#cmp-fdcfe9ef), [CreateAddressDialog](#cmp-d7c2f2fd), [ExportWizardDialog](#cmp-9974868a), [ImportBackupDialog](#cmp-a19c87a7), [QrDialog](#cmp-2829ed37), [RelatedMessagesDialog](#cmp-2d5ecc7c), [TagDialog](#cmp-2a02e3e8), [AppLayout](#cmp-38fea4d7), [FilterList](#cmp-4a792de8), [WebDAVSettingsCard](#cmp-c3222ddf), [AboutView](#cmp-8942fd70), [AutomationView](#cmp-e634bb6a), [OrganizeView](#cmp-706a1152), [AddressesView](#cmp-756c04ad), [MailView](#cmp-fd4c8a2a), [MailboxView](#cmp-d922dba9), [MailProviderView](#cmp-ef534827).

Resolved child components: [BottomSheet](#cmp-20f2a18e), [IconButton](#cmp-9394f6d2).

| Property            | Contract                                                            | Default / initializer          | Evidence line |
| ------------------- | ------------------------------------------------------------------- | ------------------------------ | ------------- |
| `open`              | Required: `boolean`                                                 | `Not specified in destructure` | 48            |
| `title`             | Optional: `string`                                                  | `Not specified in destructure` | 49            |
| `wrapTitle`         | Optional: `boolean`                                                 | `true`                         | 50            |
| `subtitle`          | Optional: `string`                                                  | `Not specified in destructure` | 51            |
| `compact`           | Optional: `boolean`                                                 | `false`                        | 52            |
| `showCloseButton`   | Optional: `boolean`                                                 | `true`                         | 53            |
| `maxWidth`          | Optional: `'xs' \| 'sm' \| 'md' \| 'lg' \| 'xl' \| '2xl' \| 'full'` | `'md'`                         | 54            |
| `triggerElement`    | Optional: `HTMLElement \| null`                                     | `Not specified in destructure` | 55            |
| `ariaLabel`         | Optional: `string`                                                  | `Not specified in destructure` | 56            |
| `onClose`           | Required: `() => void`                                              | `Not specified in destructure` | 57            |
| `children`          | Optional: `Snippet`                                                 | `Not specified in destructure` | 58            |
| `bodyScroll`        | Optional: `boolean`                                                 | `true`                         | 59            |
| `footer`            | Optional: `Snippet`                                                 | `Not specified in destructure` | 60            |
| `headerActions`     | Optional: `Snippet`                                                 | `Not specified in destructure` | 61            |
| `dialogRef`         | Optional: `HTMLElement \| null`                                     | `$bindable(null)`              | 62            |
| `progress`          | Optional: `ProgressProps \| null`                                   | `Not specified in destructure` | 63            |
| `activityDialogKey` | Optional: `ActivityDialogKey`                                       | `'dialog:other'`               | 64            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `open`
- `useBottomSheet`
- `children`
- `title \|\| subtitle \|\| showCloseButton \|\| headerActions`
- `title \|\| showCloseButton \|\| headerActions`
- `title`
- `headerActions`
- `showCloseButton`
- `subtitle`
- `progress`
- `children`
- `footer`

## CMP-79C43C8F

### ProviderCreateMenu

Source: `src/ui/components/composites/ProviderCreateMenu.svelte`.

Static markup parents: [Footer](#cmp-8695f941), [SidebarNav](#cmp-c9a04620).

Resolved child components: [Icon](#cmp-db89c013), [FaviconImage](#cmp-4d9bfe47).

| Property                 | Contract                                                      | Default / initializer                               | Evidence line |
| ------------------------ | ------------------------------------------------------------- | --------------------------------------------------- | ------------- |
| `open`                   | Optional: `boolean`                                           | `false`                                             | 36            |
| `x`                      | Optional: `number`                                            | `0`                                                 | 37            |
| `y`                      | Optional: `number`                                            | `0`                                                 | 38            |
| `providerInstances`      | Optional: `ProviderInstance[]`                                | `[] as ProviderInstance[]`                          | 39            |
| `onClose`                | Optional: `() => void`                                        | `() => {}`                                          | 40            |
| `onPick`                 | Optional: `(providerId: string, instanceId?: string) => void` | `(_providerId: string, _instanceId?: string) => {}` | 41            |
| `onOpenProviderSettings` | Optional: `() => void`                                        | `undefined as (() => void) \| undefined`            | 42            |

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `open`
- `onOpenProviderSettings`
- `favDomain`
- `provider.id === defaultProviderId`
- `instDomain`

Copy keys: `nav.defaultProviderSet`, `nav.minOneInstance`, `ping.timeout`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-9B316F77

### ScrollSpy

Source: `src/ui/components/composites/ScrollSpy.svelte`.

Static markup parents: [ActivityView](#cmp-038b2119), [SettingsView](#cmp-ff518d12).

Resolved child components: [Icon](#cmp-db89c013).

| Property          | Contract                         | Default / initializer         | Evidence line |
| ----------------- | -------------------------------- | ----------------------------- | ------------- |
| `sections`        | Optional: `ScrollSpySection[]`   | `[] as ScrollSpySection[]`    | 22            |
| `activeId`        | Optional: `string`               | `$bindable('')`               | 23            |
| `scrollRoot`      | Optional: `HTMLElement \| null`  | `null as HTMLElement \| null` | 24            |
| `sectionAttr`     | Optional: `string`               | `'data-settings-section'`     | 26            |
| `sectionIdPrefix` | Optional: `string`               | `'settings-section-'`         | 28            |
| `ariaLabel`       | Optional: `string`               | `'Section navigation'`        | 29            |
| `onNavigate`      | Optional: `(id: string) => void` | `(_id: string) => {}`         | 30            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `section.icon`

## CMP-1B1B1D03

### SearchBar

Source: `src/ui/components/composites/SearchBar.svelte`.

Static markup parents: [AddressSelectorDrawer](#cmp-908be1f8), [FilterList](#cmp-4a792de8).

Resolved child components: [Icon](#cmp-db89c013).

| Property               | Contract                                           | Default / initializer                                                | Evidence line |
| ---------------------- | -------------------------------------------------- | -------------------------------------------------------------------- | ------------- |
| `scope`                | Optional: `string`                                 | `'default'`                                                          | 51            |
| `value`                | Optional: `string`                                 | `$bindable('')`                                                      | 52            |
| `placeholder`          | Optional: `string`                                 | `undefined as string \| undefined`                                   | 53            |
| `ariaLabel`            | Optional: `string`                                 | `undefined as string \| undefined`                                   | 54            |
| `settingsStyle`        | Optional: `boolean`                                | `true`                                                               | 55            |
| `class`                | Optional: `string`                                 | `''`                                                                 | 56            |
| `inputClass`           | Optional: `string`                                 | `''`                                                                 | 57            |
| `onChange`             | Optional: `(v: string) => void`                    | `(_v: string) => {}`                                                 | 58            |
| `onFocus`              | Optional: `() => void`                             | `() => {}`                                                           | 59            |
| `onBlur`               | Optional: `() => void`                             | `() => {}`                                                           | 60            |
| `onSubmit`             | Optional: `(v: string) => void`                    | `(_v: string) => {}`                                                 | 61            |
| `trailing`             | Optional: `Snippet`                                | `undefined as Snippet \| undefined`                                  | 62            |
| `filterControl`        | Optional: `Snippet`                                | `undefined as Snippet \| undefined`                                  | 63            |
| `shortcuts`            | Optional: `SearchShortcut[]`                       | `[] as SearchShortcut[]`                                             | 64            |
| `showSlashButton`      | Optional: `boolean`                                | `false`                                                              | 65            |
| `animatedPlaceholders` | Optional: `string[]`                               | `[] as string[]`                                                     | 66            |
| `showVoiceSearch`      | Optional: `boolean`                                | `true`                                                               | 67            |
| `prefixContent`        | Optional: `Snippet`                                | `undefined as Snippet \| undefined`                                  | 68            |
| `inputId`              | Optional: `string`                                 | `undefined as string \| undefined`                                   | 69            |
| `onkeydown`            | Optional: `(e: KeyboardEvent) => void`             | `undefined as ((e: KeyboardEvent) => void) \| undefined`             | 70            |
| `onInputRef`           | Optional: `(el: HTMLInputElement \| null) => void` | `undefined as ((el: HTMLInputElement \| null) => void) \| undefined` | 71            |
| `results`              | Optional: `SearchBarResult[]`                      | `[] as SearchBarResult[]`                                            | 72            |
| `emptyResultsLabel`    | Optional: `string`                                 | `''`                                                                 | 73            |
| `onResultSelect`       | Optional: `(r: SearchBarResult) => void`           | `(_r: SearchBarResult) => {}`                                        | 74            |
| `resultTrailing`       | Optional: `Snippet<[SearchBarResult]>`             | `undefined as Snippet<[SearchBarResult]> \| undefined`               | 75            |

DOM event attributes: `onblur`, `onclick`, `onend`, `onerror`, `onfocus`, `onfocusout`, `oninput`, `onkeydown`, `onresult`, `onstart`.

Conditional rendering predicates (evaluate in owning component state):

- `settingsStyle`
- `prefixContent`
- `value`
- `showSlashUi`
- `showMic`
- `trailing`
- `value`
- `open && history.length > 0 && !value && !shortcutsOpen`
- `resultsPanelVisible`
- `item.badge`
- `item.description`
- `resultTrailing`
- `results.length === 0 && emptyResultsLabel`
- `showSlashPanel`
- `excludeShortcuts.length > 0`
- `scope === 'inbox'`
- `filterControl`
- `!value && placeholderTargets.length > 0`
- `placeholderFrame.prefix`
- `reducedMotion`
- `i === animIdx`
- `placeholderFrame.suffix`

Named render regions: `rotatingPlaceholder`.

Copy keys: `common.search`, `diagnostics.voiceFail`, `searchPlaceholder.template`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-7847DFFF

### SearchFilterHeader

Source: `src/ui/components/composites/SearchFilterHeader.svelte`.

Static markup parents: [ActivityExplorer](#cmp-185e7787), [AttachmentLibraryDialog](#cmp-5e2e507d), [RelatedMessagesDialog](#cmp-2d5ecc7c), [AutomationView](#cmp-e634bb6a), [OrganizeView](#cmp-706a1152), [AddressesView](#cmp-756c04ad), [IdentitiesView](#cmp-09763b78), [SavedLoginsView](#cmp-7f1ab946), [SitesView](#cmp-3a78e89e), [ConstantsSettingsView](#cmp-b493d8f7).

Resolved child components: [Icon](#cmp-db89c013).

| Property               | Contract                                           | Default / initializer                                                | Evidence line |
| ---------------------- | -------------------------------------------------- | -------------------------------------------------------------------- | ------------- |
| `value`                | Required: `string`                                 | `$bindable('')`                                                      | 10            |
| `placeholder`          | Optional: `string`                                 | `undefined as string \| undefined`                                   | 11            |
| `ariaLabel`            | Optional: `string`                                 | `undefined as string \| undefined`                                   | 12            |
| `totalCount`           | Optional: `number`                                 | `undefined as number \| undefined`                                   | 13            |
| `filteredCount`        | Optional: `number`                                 | `undefined as number \| undefined`                                   | 14            |
| `showFilterButton`     | Optional: `boolean`                                | `false`                                                              | 15            |
| `filterActive`         | Optional: `boolean`                                | `false`                                                              | 16            |
| `onFilterClick`        | Optional: `() => void`                             | `undefined as (() => void) \| undefined`                             | 17            |
| `scope`                | Optional: `string`                                 | `'default'`                                                          | 18            |
| `class`                | Optional: `string`                                 | `''`                                                                 | 19            |
| `settingsStyle`        | Optional: `boolean`                                | `true`                                                               | 20            |
| `showSlashButton`      | Optional: `boolean`                                | `false`                                                              | 21            |
| `animatedPlaceholders` | Optional: `string[]`                               | `[] as string[]`                                                     | 22            |
| `shortcuts`            | Optional: `SearchShortcut[]`                       | `[] as SearchShortcut[]`                                             | 23            |
| `showVoiceSearch`      | Optional: `boolean`                                | `true`                                                               | 24            |
| `borderBottom`         | Optional: `boolean`                                | `true`                                                               | 25            |
| `paddingClass`         | Optional: `string`                                 | `'px-0 pt-3 pb-2'`                                                   | 26            |
| `extraActions`         | Optional: `Snippet`                                | `undefined as Snippet \| undefined`                                  | 27            |
| `filterControl`        | Optional: `Snippet`                                | `undefined as Snippet \| undefined`                                  | 28            |
| `trailing`             | Optional: `Snippet`                                | `undefined as Snippet \| undefined`                                  | 29            |
| `prefixContent`        | Optional: `Snippet`                                | `undefined as Snippet \| undefined`                                  | 30            |
| `onChange`             | Optional: `(v: string) => void`                    | `undefined as ((v: string) => void) \| undefined`                    | 31            |
| `onkeydown`            | Optional: `(e: KeyboardEvent) => void`             | `undefined as ((e: KeyboardEvent) => void) \| undefined`             | 32            |
| `onInputRef`           | Optional: `(el: HTMLInputElement \| null) => void` | `undefined as ((el: HTMLInputElement \| null) => void) \| undefined` | 33            |

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `customFilterControl`
- `showFilterButton`
- `extraActions`
- `typeof filteredCount === 'number' && typeof totalCount === 'number' && value.trim().length > 0`
- `value`

Named render regions: `filterControl`.

## CMP-678DB146

### SettingCard

Source: `src/ui/components/composites/SettingCard.svelte`.

Static markup parents: [VerificationSettings](#cmp-aca27ab0), [WebDAVSettingsCard](#cmp-c3222ddf), [SettingsView](#cmp-ff518d12), [PageZoomSettingsView](#cmp-935e39e7).

Resolved child components: [Icon](#cmp-db89c013).

| Property           | Contract                                        | Default / initializer                     | Evidence line |
| ------------------ | ----------------------------------------------- | ----------------------------------------- | ------------- |
| `variant`          | Type from named/inherited contract or inference | `'card'`                                  | 8             |
| `title`            | Type from named/inherited contract or inference | `''`                                      | 9             |
| `description`      | Type from named/inherited contract or inference | `''`                                      | 10            |
| `titleClass`       | Type from named/inherited contract or inference | `''`                                      | 11            |
| `descriptionClass` | Type from named/inherited contract or inference | `''`                                      | 12            |
| `icon`             | Type from named/inherited contract or inference | `undefined as KnownIconName \| undefined` | 13            |
| `action`           | Type from named/inherited contract or inference | `Not specified in destructure`            | 14            |
| `header`           | Type from named/inherited contract or inference | `Not specified in destructure`            | 15            |
| `children`         | Type from named/inherited contract or inference | `Not specified in destructure`            | 16            |
| `class`            | Type from named/inherited contract or inference | `''`                                      | 17            |
| `rest`             | Type from named/inherited contract or inference | `Not specified in destructure`            | 18            |

Named property contract: `{   /** 'card' - elevated MD3 card. 'row' - flat settings-row surface. */   variant?: 'card' \| 'row';   title?: string;   description?: string;   /** Override the variant's default title typography (e.g. group labels). */   titleClass?: string;   /** Override the variant's default description typography (e.g. label-sm hints). */   descriptionClass?: string;   icon?: KnownIconName;   /** Rendered right of the title/description block. */   action?: Snippet;   /** Fully custom header - replaces the title/description/action block. */   header?: Snippet;   /** Rendered below the header. */   children?: Snippet;   class?: string; } & Record<string, unknown>`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `header`
- `title \|\| icon \|\| action`
- `icon`
- `title`
- `description`
- `action`
- `children`

## CMP-A5CF8D61

### SubpageShell

Source: `src/ui/components/composites/SubpageShell.svelte`.

Static markup parents: [NavbarOrderSettingsView](#cmp-1f8d5cff), [ToolbarSettingsView](#cmp-9439e0b7).

Resolved child components: [Icon](#cmp-db89c013).

| Property     | Contract               | Default / initializer          | Evidence line |
| ------------ | ---------------------- | ------------------------------ | ------------- |
| `onBack`     | Optional: `() => void` | `() => {}`                     | 8             |
| `title`      | Required: `string`     | `Not specified in destructure` | 9             |
| `hint`       | Optional: `string`     | `Not specified in destructure` | 10            |
| `resetLabel` | Optional: `string`     | `Not specified in destructure` | 11            |
| `onReset`    | Optional: `() => void` | `undefined`                    | 12            |
| `children`   | Required: `Snippet`    | `Not specified in destructure` | 13            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `hint`
- `resetLabel && onReset`

## CMP-D53E42DB

### Tabs

Source: `src/ui/components/composites/Tabs.svelte`.

Static markup parents: [AddressSelectorDrawer](#cmp-908be1f8), [AutomationView](#cmp-e634bb6a), [OrganizeView](#cmp-706a1152), [AddressesView](#cmp-756c04ad), [AutofillView](#cmp-1b263ec0).

Resolved child components: [Icon](#cmp-db89c013).

| Property        | Contract                                       | Default / initializer                  | Evidence line |
| --------------- | ---------------------------------------------- | -------------------------------------- | ------------- |
| `tabs`          | Optional: `TabItem[]`                          | `[] as TabItem[]`                      | 33            |
| `activeTab`     | Optional: `string`                             | `$bindable('')`                        | 34            |
| `idPrefix`      | Optional: `string`                             | `generatedIdPrefix`                    | 36            |
| `variant`       | Optional: `'underline' \| 'pill'`              | `'underline' as 'underline' \| 'pill'` | 38            |
| `ariaLabel`     | Optional: `string`                             | `''`                                   | 39            |
| `fullWidth`     | Optional: `boolean`                            | `false`                                | 41            |
| `dropTargetId`  | Optional: `string \| null`                     | `null as string \| null`               | 43            |
| `showInSidebar` | Optional: `boolean`                            | `false`                                | 45            |
| `onchange`      | Optional: `(id: string) => void`               | `(_id: string) => {}`                  | 46            |
| `ondragenter`   | Optional: `(id: string, e: DragEvent) => void` | `(_id: string, _e: DragEvent) => {}`   | 48            |
| `ondragleave`   | Optional: `(id: string, e: DragEvent) => void` | `(_id: string, _e: DragEvent) => {}`   | 50            |
| `ondrop`        | Optional: `(id: string, e: DragEvent) => void` | `(_id: string, _e: DragEvent) => {}`   | 52            |
| `ondragover`    | Optional: `(id: string, e: DragEvent) => void` | `(_id: string, _e: DragEvent) => {}`   | 54            |

DOM event attributes: `onchange`, `onclick`, `ondragenter`, `ondragleave`, `ondragover`, `ondrop`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `variant === 'pill'`
- `tab.icon`
- `tab.subheading`
- `showBadge(tab)`
- `tab.icon`
- `showBadge(tab)`
- `tab.subheading`
- `activeTab !== tab.id`

## CMP-BD178AC0

### TotpBadge

Source: `src/ui/components/composites/TotpBadge.svelte`.

Static markup parents: [SavedLoginsView](#cmp-7f1ab946).

Resolved child components: [CopyButton](#cmp-6ddb99d8).

| Property    | Contract            | Default / initializer | Evidence line |
| ----------- | ------------------- | --------------------- | ------------- |
| `secret`    | Optional: `string`  | `''`                  | 8             |
| `staticOtp` | Optional: `string`  | `''`                  | 9             |
| `compact`   | Optional: `boolean` | `false`               | 10            |
| `class`     | Optional: `string`  | `''`                  | 11            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `!compact`

## CMP-C3222DDF

### WebDAVSettingsCard

Source: `src/ui/components/composites/WebDAVSettingsCard.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [ModalDialog](#cmp-27ddf4b4), [SettingCard](#cmp-678db146), [Icon](#cmp-db89c013).

| Property        | Contract                        | Default / initializer | Evidence line |
| --------------- | ------------------------------- | --------------------- | ------------- |
| `loadAddresses` | Optional: `() => Promise<void>` | `async () => {}`      | 43            |

DOM event attributes: `onclick`, `oninput`.

Conditional rendering predicates (evaluate in owning component state):

- `enabled`
- `lastSyncAt`
- `webdavAutoBackup`
- `lastSyncAt`

Named render regions: `action`, `footer`.

Copy keys: `errors.permissionDenied`, `webdav.actionFailed`, `webdav.downloadFailed`, `webdav.downloadSuccess`, `webdav.testFailed`, `webdav.testSuccess`, `webdav.uploadFailed`, `webdav.uploadSuccess`, `webdav.urlRequired`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-C1A65523

### AppLogo

Source: `src/ui/components/icons/AppLogo.svelte`.

Static markup parents: [Header](#cmp-40648cba), [SidebarNav](#cmp-c9a04620).

Resolved child components: None.

| Property    | Contract            | Default / initializer          | Evidence line |
| ----------- | ------------------- | ------------------------------ | ------------- |
| `compact`   | Optional: `boolean` | `false`                        | 3             |
| `showTitle` | Optional: `boolean` | `false`                        | 5             |
| `iconSize`  | Optional: `number`  | `Not specified in destructure` | 7             |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `showText`
- `showSubtitle`

## CMP-DB89C013

### Icon

Source: `src/ui/components/icons/Icon.svelte`.

Static markup parents: [ActivityExplorer](#cmp-185e7787), [AddressCard](#cmp-4651ec2a), [AddressSelectorBar](#cmp-ac48c7b4), [AddressSelectorDrawer](#cmp-908be1f8), [AttachmentLibraryDialog](#cmp-5e2e507d), [ExportBackupDialog](#cmp-ee72662b), [ExportWizardDialog](#cmp-9974868a), [ImportBackupDialog](#cmp-a19c87a7), [MasterPasswordModal](#cmp-d95ad75d), [QrDialog](#cmp-2829ed37), [TagDialog](#cmp-2a02e3e8), [OfflineBanner](#cmp-9d8d0820), [Toast](#cmp-1149f829), [AppShell](#cmp-2b0910b4), [ErrorBoundary](#cmp-7158a6b3), [FloatingFooter](#cmp-cf5d3bdb), [Footer](#cmp-8695f941), [Header](#cmp-40648cba), [SettingsSplitView](#cmp-cb394bb1), [SidebarNav](#cmp-c9a04620), [SplitPaneEmptyState](#cmp-9987b809), [SplitViewShell](#cmp-7ff26214), [FilterList](#cmp-4a792de8), [ListSelectionBar](#cmp-ab4c7eb2), [VerificationHistory](#cmp-317d6235), [CommandPalette](#cmp-ead40926), [KeyboardShortcutsCheatSheet](#cmp-c4a24f95), [Onboarding](#cmp-d603de25), [ActiveFilterChips](#cmp-b0becd4d), [ColorPicker](#cmp-e9fdb15f), [CopyButton](#cmp-6ddb99d8), [DragHint](#cmp-e049fc89), [EmptyState](#cmp-cc5f8b2a), [LanguageMenu](#cmp-3020f4e8), [MenuList](#cmp-2889ecdf), [ProviderCreateMenu](#cmp-79c43c8f), [ScrollSpy](#cmp-9b316f77), [SearchBar](#cmp-1b1b1d03), [SearchFilterHeader](#cmp-7847dfff), [SettingCard](#cmp-678db146), [SubpageShell](#cmp-a5cf8d61), [Tabs](#cmp-d53e42db), [WebDAVSettingsCard](#cmp-c3222ddf), [AutoRenewToggle](#cmp-433ebfc2), [Badge](#cmp-7c77467f), [Btn](#cmp-52a3d2b4), [Checkbox](#cmp-2626574e), [Dropdown](#cmp-92db346b), [IconButton](#cmp-9394f6d2), [Radio](#cmp-3abbbc90), [TagPill](#cmp-185ee600), [ThemeToggle](#cmp-288a8ab1), [Toggle](#cmp-fb76e1e9), [AboutView](#cmp-8942fd70), [ActivityView](#cmp-038b2119), [AutomationView](#cmp-e634bb6a), [OrganizeView](#cmp-706a1152), [PlaygroundView](#cmp-46cda9cc), [SettingsView](#cmp-ff518d12), [AddressView](#cmp-8e08c261), [AddressesView](#cmp-756c04ad), [IdentitiesView](#cmp-09763b78), [LoginHealthScorecard](#cmp-9fe1009c), [SavedLoginsView](#cmp-7f1ab946), [SitesView](#cmp-3a78e89e), [MailView](#cmp-fd4c8a2a), [MailboxView](#cmp-d922dba9), [AddressAccentColorsView](#cmp-d160938e), [ConstantsSettingsView](#cmp-b493d8f7), [DiagnosticsView](#cmp-f2acc649), [HtmlRenderingSettingsView](#cmp-05937c2d), [KeyboardShortcutsView](#cmp-d9a97d28), [MailProviderView](#cmp-ef534827), [NavbarOrderSettingsView](#cmp-1f8d5cff), [PageZoomSettingsView](#cmp-935e39e7), [StoragePerformanceView](#cmp-0cdb8744), [ToolbarSettingsView](#cmp-9439e0b7).

Resolved child components: None.

| Property | Contract             | Default / initializer          | Evidence line |
| -------- | -------------------- | ------------------------------ | ------------- |
| `name`   | Required: `IconName` | `''`                           | 23            |
| `class`  | Optional: `string`   | `''`                           | 24            |
| `filled` | Optional: `boolean`  | `false`                        | 30            |
| `rotate` | Optional: `number`   | `0 as number`                  | 35            |
| ``       | Required: `unknown`  | `See inherited/named contract` | 41            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `traced`
- `ICON_PROBE && name`

## CMP-433EBFC2

### AutoRenewToggle

Source: `src/ui/components/primitives/AutoRenewToggle.svelte`.

Static markup parents: [AddressView](#cmp-8e08c261), [MailboxView](#cmp-d922dba9).

Resolved child components: [Icon](#cmp-db89c013).

| Property        | Contract               | Default / initializer          | Evidence line |
| --------------- | ---------------------- | ------------------------------ | ------------- |
| `autoRenew`     | Required: `boolean`    | `Not specified in destructure` | 12            |
| `onToggle`      | Optional: `() => void` | `Not specified in destructure` | 12            |
| `label`         | Optional: `string`     | `Not specified in destructure` | 12            |
| `showStateText` | Optional: `boolean`    | `true`                         | 12            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `showStateText`
- `showStateText`

Copy keys: `address.autoRenew`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-6476320F

### Avatar

Source: `src/ui/components/primitives/Avatar.svelte`.

Static markup parents: [AddressCard](#cmp-4651ec2a), [FilterList](#cmp-4a792de8), [FaviconImage](#cmp-4d9bfe47), [AboutView](#cmp-8942fd70), [AddressView](#cmp-8e08c261), [AddressesView](#cmp-756c04ad), [MailboxView](#cmp-d922dba9).

Resolved child components: None.

| Property | Contract                         | Default / initializer | Evidence line |
| -------- | -------------------------------- | --------------------- | ------------- |
| `size`   | Optional: `AvatarTier`           | `DEFAULT_AVATAR_TIER` | 7             |
| `letter` | Optional: `string`               | `'?'`                 | 8             |
| `email`  | Optional: `string`               | `''`                  | 9             |
| `color`  | Optional: `string`               | `''`                  | 11            |
| `shape`  | Optional: `'circle' \| 'square'` | `'circle'`            | 12            |
| `class`  | Optional: `string`               | `''`                  | 13            |

DOM event attributes: None found.

## CMP-7C77467F

### Badge

Source: `src/ui/components/primitives/Badge.svelte`.

Static markup parents: [AddressCard](#cmp-4651ec2a), [AddressSelectorBar](#cmp-ac48c7b4), [AttachmentLibraryDialog](#cmp-5e2e507d), [RelatedMessagesDialog](#cmp-2d5ecc7c), [SidebarAddressPicker](#cmp-5fad9f5b), [AboutView](#cmp-8942fd70), [OrganizeView](#cmp-706a1152), [AddressView](#cmp-8e08c261), [AddressesView](#cmp-756c04ad), [IdentitiesView](#cmp-09763b78), [SavedLoginsView](#cmp-7f1ab946), [MailView](#cmp-fd4c8a2a), [ConstantsSettingsView](#cmp-b493d8f7), [KeyboardShortcutsView](#cmp-d9a97d28).

Resolved child components: [Icon](#cmp-db89c013).

| Property      | Contract                  | Default / initializer                     | Evidence line |
| ------------- | ------------------------- | ----------------------------------------- | ------------- |
| `variant`     | Optional: `BadgeVariant`  | `'neutral'`                               | 18            |
| `size`        | Optional: `'sm' \| 'md'`  | `'md'`                                    | 19            |
| `customColor` | Optional: `string`        | `''`                                      | 20            |
| `label`       | Optional: `string`        | `''`                                      | 21            |
| `icon`        | Optional: `KnownIconName` | `undefined as KnownIconName \| undefined` | 22            |
| `onRemove`    | Optional: `() => void`    | `Not specified in destructure`            | 23            |
| `class`       | Optional: `string`        | `''`                                      | 24            |
| `children`    | Optional: `Snippet`       | `Not specified in destructure`            | 25            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `icon && variant !== 'tag'`
- `label`
- `variant === 'tag'`
- `children`
- `onRemove`

## CMP-52A3D2B4

### Btn

Source: `src/ui/components/primitives/Btn.svelte`.

Static markup parents: [ActivityDashboardDialog](#cmp-5e59e21b), [ActivityExplorer](#cmp-185e7787), [AddressSelectorDrawer](#cmp-908be1f8), [AttachmentLibraryDialog](#cmp-5e2e507d), [ConfirmDialog](#cmp-fdcfe9ef), [ExportWizardDialog](#cmp-9974868a), [ImportBackupDialog](#cmp-a19c87a7), [RelatedMessagesDialog](#cmp-2d5ecc7c), [AppLayout](#cmp-38fea4d7), [ErrorBoundary](#cmp-7158a6b3), [Onboarding](#cmp-d603de25), [ProductTour](#cmp-feff3bd9), [ActiveFilterChips](#cmp-b0becd4d), [EmptyState](#cmp-cc5f8b2a), [MessageSourcePreview](#cmp-b1bfe1ed), [AboutView](#cmp-8942fd70), [AddressView](#cmp-8e08c261), [SitesView](#cmp-3a78e89e), [MailView](#cmp-fd4c8a2a), [DiagnosticsView](#cmp-f2acc649).

Resolved child components: [Icon](#cmp-db89c013).

| Property      | Contract                                                                                                                                                                                                                                                    | Default / initializer          | Evidence line |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ | ------------- |
| `variant`     | Optional: `\| 'primary'     \| 'secondary'     \| 'outline'     \| 'ghost'     \| 'danger'     \| 'dangerOutline'     \| 'warning'     \| 'warningOutline'     \| 'tertiary'     \| 'primaryOutline'     \| 'tonal'     \| 'warningTonal'     \| 'surface'` | `Not specified in destructure` | 83            |
| `as`          | Optional: `'button' \| 'div'`                                                                                                                                                                                                                               | `Not specified in destructure` | 84            |
| `label`       | Optional: `string`                                                                                                                                                                                                                                          | `Not specified in destructure` | 85            |
| `icon`        | Optional: `KnownIconName`                                                                                                                                                                                                                                   | `Not specified in destructure` | 86            |
| `dropActive`  | Optional: `boolean`                                                                                                                                                                                                                                         | `Not specified in destructure` | 87            |
| `dropTone`    | Optional: `'warning' \| 'danger' \| 'primary' \| 'tertiary'`                                                                                                                                                                                                | `Not specified in destructure` | 88            |
| `size`        | Optional: `'sm' \| 'md' \| 'lg'`                                                                                                                                                                                                                            | `Not specified in destructure` | 89            |
| `disabled`    | Optional: `boolean`                                                                                                                                                                                                                                         | `Not specified in destructure` | 90            |
| `busy`        | Optional: `boolean`                                                                                                                                                                                                                                         | `Not specified in destructure` | 91            |
| `loading`     | Optional: `boolean`                                                                                                                                                                                                                                         | `Not specified in destructure` | 92            |
| `type`        | Optional: `'button' \| 'submit' \| 'reset'`                                                                                                                                                                                                                 | `Not specified in destructure` | 93            |
| `class`       | Optional: `string`                                                                                                                                                                                                                                          | `Not specified in destructure` | 94            |
| `onclick`     | Optional: `(e: MouseEvent) => void`                                                                                                                                                                                                                         | `Not specified in destructure` | 95            |
| `onClick`     | Optional: `(e: MouseEvent) => void`                                                                                                                                                                                                                         | `Not specified in destructure` | 96            |
| `children`    | Optional: `Snippet`                                                                                                                                                                                                                                         | `Not specified in destructure` | 97            |
| `restProps`   | Type from named/inherited contract or inference                                                                                                                                                                                                             | `Not specified in destructure` | 98            |
| `ondragover`  | Optional: `(e: DragEvent) => void`                                                                                                                                                                                                                          | `See inherited/named contract` | 56            |
| `ondragenter` | Optional: `(e: DragEvent) => void`                                                                                                                                                                                                                          | `See inherited/named contract` | 57            |
| `ondragleave` | Optional: `(e: DragEvent) => void`                                                                                                                                                                                                                          | `See inherited/named contract` | 58            |
| `ondrop`      | Optional: `(e: DragEvent) => void`                                                                                                                                                                                                                          | `See inherited/named contract` | 59            |
| ``            | Required: `unknown`                                                                                                                                                                                                                                         | `See inherited/named contract` | 74            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `icon`
- `label !== undefined`
- `children`

## CMP-2626574E

### Checkbox

Source: `src/ui/components/primitives/Checkbox.svelte`.

Static markup parents: [ActivityDashboardDialog](#cmp-5e59e21b), [ActivityExplorer](#cmp-185e7787).

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract                                                             | Default / initializer          | Evidence line |
| ----------- | -------------------------------------------------------------------- | ------------------------------ | ------------- |
| `checked`   | Optional: `boolean`                                                  | `$bindable(false)`             | 28            |
| `disabled`  | Optional: `boolean`                                                  | `false`                        | 29            |
| `size`      | Optional: `'sm' \| 'md' \| 'touch'`                                  | `'md'`                         | 30            |
| `id`        | Optional: `string`                                                   | `Not specified in destructure` | 31            |
| `class`     | Optional: `string`                                                   | `''`                           | 32            |
| `ariaLabel` | Optional: `string`                                                   | `Not specified in destructure` | 33            |
| `onchange`  | Optional: `(e: Event & { currentTarget: HTMLInputElement }) => void` | `Not specified in destructure` | 34            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onchange`.

Conditional rendering predicates (evaluate in owning component state):

- `checked`

## CMP-92DB346B

### Dropdown

Source: `src/ui/components/primitives/Dropdown.svelte`.

Static markup parents: [ActivityExplorer](#cmp-185e7787), [AttachmentLibraryDialog](#cmp-5e2e507d), [CreateAddressDialog](#cmp-d7c2f2fd), [RelatedMessagesDialog](#cmp-2d5ecc7c), [MessageTabs](#cmp-65798984), [AddressesView](#cmp-756c04ad), [MailboxView](#cmp-d922dba9).

Resolved child components: [Icon](#cmp-db89c013).

| Property       | Contract                                                        | Default / initializer          | Evidence line |
| -------------- | --------------------------------------------------------------- | ------------------------------ | ------------- |
| `value`        | Optional: `string \| number`                                    | `$bindable('')`                | 71            |
| `options`      | Optional: `DropdownOption[]`                                    | `[] as DropdownOption[]`       | 72            |
| `label`        | Optional: `string`                                              | `''`                           | 73            |
| `placeholder`  | Optional: `string`                                              | `''`                           | 74            |
| `triggerLabel` | Optional: `string`                                              | `Not specified in destructure` | 75            |
| `disabled`     | Optional: `boolean`                                             | `false`                        | 76            |
| `size`         | Optional: `'xs' \| 'sm' \| 'button'`                            | `'sm'`                         | 77            |
| `variant`      | Optional: `'filled' \| 'outlined' \| 'secondary' \| 'elevated'` | `'filled'`                     | 78            |
| `leading`      | Optional: `Snippet`                                             | `Not specified in destructure` | 79            |
| `error`        | Optional: `string`                                              | `''`                           | 80            |
| `id`           | Optional: `string`                                              | `Not specified in destructure` | 81            |
| `ariaLabel`    | Optional: `string`                                              | `Not specified in destructure` | 82            |
| `class`        | Optional: `string`                                              | `''`                           | 83            |
| `maxHeight`    | Optional: `string`                                              | `'min(15rem, 60vh)'`           | 84            |
| `zIndex`       | Optional: `number`                                              | `PORTAL_Z.navMenu`             | 85            |
| `onchange`     | Optional: `(value: string \| number) => void`                   | `Not specified in destructure` | 86            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `onkeydown`, `onmousemove`, `onpointerdown`.

Conditional rendering predicates (evaluate in owning component state):

- `label`
- `leading`
- `triggerLabel !== ''`
- `error`
- `open`
- `option.hint`
- `option.value === value`

## CMP-4D9BFE47

### FaviconImage

Source: `src/ui/components/primitives/FaviconImage.svelte`.

Static markup parents: [MessageTabs](#cmp-65798984), [VerificationHistory](#cmp-317d6235), [ProviderCreateMenu](#cmp-79c43c8f), [ProviderPill](#cmp-a9b404e0), [AddressView](#cmp-8e08c261), [AddressesView](#cmp-756c04ad), [SavedLoginsView](#cmp-7f1ab946), [MailView](#cmp-fd4c8a2a), [MailboxView](#cmp-d922dba9).

Resolved child components: [Avatar](#cmp-6476320f).

| Property         | Contract               | Default / initializer          | Evidence line |
| ---------------- | ---------------------- | ------------------------------ | ------------- |
| `email`          | Optional: `string`     | `''`                           | 24            |
| `domain`         | Optional: `string`     | `''`                           | 25            |
| `size`           | Optional: `AvatarTier` | `DEFAULT_AVATAR_TIER`          | 26            |
| `class`          | Optional: `string`     | `''`                           | 27            |
| `fallbackLetter` | Optional: `string`     | `'?'`                          | 28            |
| `fallbackColor`  | Optional: `string`     | `''`                           | 30            |
| `enabled`        | Optional: `boolean`    | `true`                         | 32            |
| `onLoad`         | Optional: `() => void` | `Not specified in destructure` | 33            |
| `onError`        | Optional: `() => void` | `Not specified in destructure` | 34            |

DOM event attributes: `onerror`, `onload`.

Conditional rendering predicates (evaluate in owning component state):

- `!hasVisibleFavicon`
- `enabled && cachedUrl && !cachedFailed`

## CMP-9394F6D2

### IconButton

Source: `src/ui/components/primitives/IconButton.svelte`.

Static markup parents: [ActivityDashboardDialog](#cmp-5e59e21b), [ActivityExplorer](#cmp-185e7787), [ExportBackupDialog](#cmp-ee72662b), [MasterPasswordModal](#cmp-d95ad75d), [MailboxStripDock](#cmp-36153904), [MessageTabs](#cmp-65798984), [CommandPalette](#cmp-ead40926), [ProductTour](#cmp-feff3bd9), [BottomSheet](#cmp-20f2a18e), [ColorPicker](#cmp-e9fdb15f), [ModalDialog](#cmp-27ddf4b4), [InputField](#cmp-81aec6ce), [ActivityView](#cmp-038b2119), [AddressView](#cmp-8e08c261), [MailView](#cmp-fd4c8a2a).

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract                                                                | Default / initializer          | Evidence line |
| ----------- | ----------------------------------------------------------------------- | ------------------------------ | ------------- |
| `icon`      | Required: `KnownIconName`                                               | `Not specified in destructure` | 29            |
| `ariaLabel` | Required: `string`                                                      | `Not specified in destructure` | 30            |
| `title`     | Optional: `string`                                                      | `Not specified in destructure` | 31            |
| `size`      | Optional: `'sm' \| 'md' \| 'lg'`                                        | `Not specified in destructure` | 32            |
| `variant`   | Optional: `'standard' \| 'filled' \| 'tonal' \| 'outlined' \| 'danger'` | `Not specified in destructure` | 33            |
| `disabled`  | Optional: `boolean`                                                     | `Not specified in destructure` | 34            |
| `type`      | Optional: `'button' \| 'submit' \| 'reset'`                             | `Not specified in destructure` | 35            |
| `class`     | Optional: `string`                                                      | `Not specified in destructure` | 36            |
| `iconClass` | Optional: `string`                                                      | `Not specified in destructure` | 37            |
| `filled`    | Optional: `boolean`                                                     | `Not specified in destructure` | 38            |
| `onclick`   | Optional: `(event: MouseEvent) => void`                                 | `Not specified in destructure` | 39            |
| `onClick`   | Optional: `(event: MouseEvent) => void`                                 | `Not specified in destructure` | 40            |
| `restProps` | Type from named/inherited contract or inference                         | `Not specified in destructure` | 41            |
| ``          | Required: `unknown`                                                     | `See inherited/named contract` | 25            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

## CMP-81AEC6CE

### InputField

Source: `src/ui/components/primitives/InputField.svelte`.

Static markup parents: [ActivityExplorer](#cmp-185e7787), [MasterPasswordModal](#cmp-d95ad75d), [SidebarAddressPicker](#cmp-5fad9f5b), [VerificationSettings](#cmp-aca27ab0), [ColorPicker](#cmp-e9fdb15f).

Resolved child components: [IconButton](#cmp-9394f6d2).

| Property       | Contract                                                                                        | Default / initializer               | Evidence line |
| -------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------- | ------------- |
| `id`           | Optional: `string`                                                                              | `Not specified in destructure`      | 49            |
| `variant`      | Optional: `'compact' \| 'outlined'`                                                             | `'compact'`                         | 50            |
| `label`        | Optional: `string`                                                                              | `Not specified in destructure`      | 51            |
| `type`         | Optional: `'text' \| 'password' \| 'email' \| 'search' \| 'url' \| 'number' \| 'tel' \| 'date'` | `'text'`                            | 52            |
| `value`        | Optional: `string \| number`                                                                    | `$bindable('' as string \| number)` | 53            |
| `placeholder`  | Optional: `string`                                                                              | `''`                                | 54            |
| `disabled`     | Optional: `boolean`                                                                             | `false`                             | 55            |
| `size`         | Optional: `'xs' \| 'sm'`                                                                        | `'sm'`                              | 56            |
| `showToggle`   | Optional: `boolean`                                                                             | `false`                             | 57            |
| `error`        | Optional: `string`                                                                              | `''`                                | 58            |
| `autocomplete` | Optional: `string`                                                                              | `Not specified in destructure`      | 59            |
| `min`          | Optional: `number \| string`                                                                    | `Not specified in destructure`      | 60            |
| `max`          | Optional: `number \| string`                                                                    | `Not specified in destructure`      | 61            |
| `step`         | Optional: `number \| string`                                                                    | `Not specified in destructure`      | 62            |
| `maxlength`    | Optional: `number`                                                                              | `Not specified in destructure`      | 63            |
| `class`        | Optional: `string`                                                                              | `''`                                | 64            |
| `oninput`      | Optional: `(e: Event & { currentTarget: HTMLInputElement }) => void`                            | `Not specified in destructure`      | 65            |
| `onkeydown`    | Optional: `(e: KeyboardEvent) => void`                                                          | `Not specified in destructure`      | 66            |
| `onpaste`      | Optional: `(e: ClipboardEvent) => void`                                                         | `Not specified in destructure`      | 67            |
| `onblur`       | Optional: `(e: FocusEvent & { currentTarget: HTMLInputElement }) => void`                       | `Not specified in destructure`      | 68            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `label && variant !== 'outlined'`
- `label && variant === 'outlined'`
- `showToggle && type === 'password'`
- `error`

## CMP-609FB2D6

### NavIconIndicator

Source: `src/ui/components/primitives/NavIconIndicator.svelte`.

Static markup parents: [Footer](#cmp-8695f941), [SidebarNav](#cmp-c9a04620).

Resolved child components: None.

| Property     | Contract                   | Default / initializer          | Evidence line |
| ------------ | -------------------------- | ------------------------------ | ------------- |
| `countText`  | Optional: `string \| null` | `null`                         | 6             |
| `iconSizePx` | Required: `number`         | `Not specified in destructure` | 6             |

DOM event attributes: None found.

## CMP-BCA7D91D

### ProgressBar

Source: `src/ui/components/primitives/ProgressBar.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: None.

| Property        | Contract                                        | Default / initializer          | Evidence line |
| --------------- | ----------------------------------------------- | ------------------------------ | ------------- |
| `value`         | Optional: `number`                              | `0`                            | 31            |
| `indeterminate` | Optional: `boolean`                             | `false`                        | 32            |
| `label`         | Optional: `string`                              | `Not specified in destructure` | 33            |
| `showValue`     | Optional: `boolean`                             | `false`                        | 34            |
| `size`          | Optional: `'sm' \| 'md'`                        | `'md'`                         | 35            |
| `tone`          | Optional: `ProgressTone`                        | `'primary'`                    | 36            |
| `class`         | Type from named/inherited contract or inference | `''`                           | 37            |

Named property contract: `ProgressProps & { class?: string }`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `label \|\| (showValue && isDeterminate)`
- `label`
- `showValue && isDeterminate`
- `indeterminate`

## CMP-A9B404E0

### ProviderPill

Source: `src/ui/components/primitives/ProviderPill.svelte`.

Static markup parents: [AddressCard](#cmp-4651ec2a), [SidebarAddressPicker](#cmp-5fad9f5b), [AddressView](#cmp-8e08c261), [AddressesView](#cmp-756c04ad).

Resolved child components: [FaviconImage](#cmp-4d9bfe47).

| Property      | Contract                       | Default / initializer | Evidence line |
| ------------- | ------------------------------ | --------------------- | ------------- |
| `provider`    | Optional: `string`             | `''`                  | 8             |
| `instanceUrl` | Optional: `string`             | `''`                  | 9             |
| `variant`     | Optional: `'pill' \| 'inline'` | `'pill'`              | 10            |

DOM event attributes: None found.

Conditional rendering predicates (evaluate in owning component state):

- `instanceLabel`

## CMP-3ABBBC90

### Radio

Source: `src/ui/components/primitives/Radio.svelte`.

Static markup parents: [Onboarding](#cmp-d603de25).

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract                                                             | Default / initializer          | Evidence line |
| ----------- | -------------------------------------------------------------------- | ------------------------------ | ------------- |
| `checked`   | Optional: `boolean`                                                  | `$bindable(false)`             | 27            |
| `disabled`  | Optional: `boolean`                                                  | `false`                        | 28            |
| `name`      | Optional: `string`                                                   | `Not specified in destructure` | 29            |
| `value`     | Optional: `string`                                                   | `Not specified in destructure` | 30            |
| `size`      | Optional: `'sm' \| 'md'`                                             | `'md'`                         | 31            |
| `id`        | Optional: `string`                                                   | `Not specified in destructure` | 32            |
| `class`     | Optional: `string`                                                   | `''`                           | 33            |
| `ariaLabel` | Optional: `string`                                                   | `Not specified in destructure` | 34            |
| `onchange`  | Optional: `(e: Event & { currentTarget: HTMLInputElement }) => void` | `Not specified in destructure` | 35            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onchange`.

## CMP-E858AEDF

### Skeleton

Source: `src/ui/components/primitives/Skeleton.svelte`.

Static markup parents: [ActivityExplorer](#cmp-185e7787), [AppLoadingSkeleton](#cmp-87a6bf93), [ActivityView](#cmp-038b2119), [OrganizeView](#cmp-706a1152), [SettingsView](#cmp-ff518d12), [AddressesView](#cmp-756c04ad), [MailboxView](#cmp-d922dba9), [HtmlRenderingSettingsView](#cmp-05937c2d).

Resolved child components: None.

| Property  | Contract                                                       | Default / initializer          | Evidence line |
| --------- | -------------------------------------------------------------- | ------------------------------ | ------------- |
| `class`   | Optional: `string`                                             | `''`                           | 3             |
| `width`   | Optional: `string`                                             | `'100%'`                       | 4             |
| `height`  | Optional: `string`                                             | `'1rem'`                       | 5             |
| `radius`  | Optional: `string`                                             | `Not specified in destructure` | 6             |
| `variant` | Optional: `'default' \| 'text' \| 'circular' \| 'rectangular'` | `'default'`                    | 7             |

DOM event attributes: None found.

## CMP-185EE600

### TagPill

Source: `src/ui/components/primitives/TagPill.svelte`.

Static markup parents: [AddressCard](#cmp-4651ec2a), [TagDialog](#cmp-2a02e3e8), [ResponsiveMailboxTags](#cmp-849f260d), [OrganizeView](#cmp-706a1152), [AddressView](#cmp-8e08c261).

Resolved child components: [Icon](#cmp-db89c013).

| Property         | Contract                     | Default / initializer | Evidence line |
| ---------------- | ---------------------------- | --------------------- | ------------- |
| `tag`            | Optional: `string \| null`   | `null`                | 8             |
| `tagColor`       | Optional: `string \| null`   | `null`                | 9             |
| `onClick`        | Optional: `() => void`       | `() => {}`            | 10            |
| `showIcon`       | Optional: `boolean`          | `true`                | 11            |
| `usage`          | Optional: `TagUsage \| null` | `null`                | 18            |
| `showUsageCount` | Optional: `boolean`          | `true`                | 20            |
| `moreTags`       | Optional: `string[]`         | `[]`                  | 22            |
| `removable`      | Optional: `boolean`          | `false`               | 24            |
| `addable`        | Optional: `boolean`          | `false`               | 26            |
| `preview`        | Optional: `boolean`          | `false`               | 33            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `addable`
- `tag && showIcon`
- `usage && showUsageCount`
- `moreTags.length > 0`
- `removable`
- `preview`

Named render regions: `pillBody`.

## CMP-288A8AB1

### ThemeToggle

Source: `src/ui/components/primitives/ThemeToggle.svelte`.

Static markup parents: [Header](#cmp-40648cba), [SidebarNav](#cmp-c9a04620).

Resolved child components: [MenuList](#cmp-2889ecdf), [Icon](#cmp-db89c013).

| Property           | Contract                                                | Default / initializer                        | Evidence line |
| ------------------ | ------------------------------------------------------- | -------------------------------------------- | ------------- |
| `themeMode`        | Optional: `'light' \| 'auto' \| 'dark'`                 | `'system'`                                   | 19            |
| `onThemeChange`    | Optional: `(mode: 'light' \| 'auto' \| 'dark') => void` | `(_m: 'light' \| 'auto' \| 'dark') => {}`    | 20            |
| `contrastLevel`    | Optional: `ContrastLevel`                               | `'standard' as ContrastLevel`                | 21            |
| `onContrastChange` | Optional: `(level: ContrastLevel) => void`              | `(_c: ContrastLevel) => {}`                  | 22            |
| `menuPlacement`    | Optional: `'bottom' \| 'top'`                           | `'bottom' as 'bottom' \| 'top'`              | 23            |
| `orientation`      | Optional: `'horizontal' \| 'vertical'`                  | `'horizontal' as 'horizontal' \| 'vertical'` | 24            |

DOM event attributes: `onclick`, `oncontextmenu`, `onpointercancel`, `onpointerdown`, `onpointerleave`, `onpointerup`.

Conditional rendering predicates (evaluate in owning component state):

- `menuOpen`
- `contrastLevel === opt.id`

## CMP-FB76E1E9

### Toggle

Source: `src/ui/components/primitives/Toggle.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [Icon](#cmp-db89c013).

| Property    | Contract                            | Default / initializer              | Evidence line |
| ----------- | ----------------------------------- | ---------------------------------- | ------------- |
| `checked`   | Optional: `boolean`                 | `false`                            | 10            |
| `disabled`  | Optional: `boolean`                 | `false`                            | 11            |
| `ariaLabel` | Optional: `string`                  | `undefined as string \| undefined` | 12            |
| `id`        | Optional: `string`                  | `undefined as string \| undefined` | 13            |
| `onChange`  | Optional: `(next: boolean) => void` | `(_next: boolean) => {}`           | 14            |
| `size`      | Optional: `'sm' \| 'md'`            | `'md' as 'sm' \| 'md'`             | 15            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `checked`

## CMP-8942FD70

### AboutView

Source: `src/ui/views/AboutView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ButtonGroup](#cmp-44d2843d), [FloatingAction](#cmp-ce421a39), [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013), [Avatar](#cmp-6476320f), [Badge](#cmp-7c77467f), [Btn](#cmp-52a3d2b4).

| Property                  | Contract               | Default / initializer          | Evidence line |
| ------------------------- | ---------------------- | ------------------------------ | ------------- |
| `version`                 | Required: `string`     | `Not specified in destructure` | 30            |
| `onBack`                  | Optional: `() => void` | `() => {}`                     | 31            |
| `onStartProductTour`      | Optional: `() => void` | `Not specified in destructure` | 32            |
| `onOpenKeyboardShortcuts` | Optional: `() => void` | `Not specified in destructure` | 33            |
| `onOpenDiagnostics`       | Optional: `() => void` | `Not specified in destructure` | 34            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`, `onerror`.

Conditional rendering predicates (evaluate in owning component state):

- `installationType !== null`
- `store.href`
- `onOpenKeyboardShortcuts`
- `isFaqOpen(id)`
- `c.avatar_url && !brokenAvatars.has(c.login)`

Named render regions: `externalLink`.

Copy keys: `about.installTypeAdmin`, `about.installTypeDevelopment`, `about.installTypeNormal`, `about.installTypeOther`, `about.installTypeSideload`, `about.storeChrome`, `about.storeEdge`, `about.storeFirefox`, `about.storeSafari`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-038B2119

### ActivityView

Source: `src/ui/views/ActivityView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ActivityDashboardDialog](#cmp-5e59e21b), [ActivityExplorer](#cmp-185e7787), [ConfirmDialog](#cmp-fdcfe9ef), [FloatingAction](#cmp-ce421a39), [ScrollSpy](#cmp-9b316f77), [Icon](#cmp-db89c013), [IconButton](#cmp-9394f6d2), [Skeleton](#cmp-e858aedf).

| Property              | Contract                                                                                                               | Default / initializer                                                                                                           | Evidence line |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `context`             | Optional: `'popup' \| 'sidepanel' \| 'app'`                                                                            | `'popup'`                                                                                                                       | 57            |
| `onBack`              | Optional: `() => void`                                                                                                 | `() => {}`                                                                                                                      | 58            |
| `analytics`           | Optional: `Analytics`                                                                                                  | `{     createdAt: undefined,     accountsCreated: 0,     emailsReceived: 0,     otpsDetected: 0,     notificationsSent: 0,   }` | 59            |
| `loading`             | Optional: `boolean`                                                                                                    | `false`                                                                                                                         | 66            |
| `onLoadAnalytics`     | Optional: `() => void`                                                                                                 | `() => {}`                                                                                                                      | 67            |
| `onResetAnalytics`    | Optional: `() => void`                                                                                                 | `() => {}`                                                                                                                      | 68            |
| `onOpenActivityEvent` | Optional: `(     event: ActivityEvent,     target: 'inbox' \| 'message' \| 'login' \| 'settings'   ) => Promise<void>` | `Not specified in destructure`                                                                                                  | 69            |

DOM event attributes: `onclick`, `onkeydown`, `onmouseenter`, `onmouseleave`.

Conditional rendering predicates (evaluate in owning component state):

- `loading`
- `loadError`
- `card.id === 'timeSaved'`
- `card.id === 'expiry'`
- `card.id === 'timeline'`
- `card.id === 'breakdown'`
- `card.id === 'sites'`
- `card.id === 'latency'`
- `card.id === 'hours'`
- `expiryOutlook.total === 0`
- `expiryOutlook.active > 0`
- `expiryOutlook.expiringSoon > 0`
- `expiryOutlook.expired > 0`
- `(activeTimelineHover ?? pinnedTimelineIdx) !== null`
- `addressH > 0`
- `emailH > 0`
- `otpH > 0`
- `day.total === 0`
- `activeDonutHover !== null`
- `latencyData.areaPath`
- `latencyData.linePath`
- `perfRows.emailFetch !== null \|\| perfRows.uiRender !== null \|\| Object.keys(perfRows.providerLatency).length > 0`
- `Object.keys(perfRows.providerLatency).length > 0`
- `storageTrend`
- `storageTrend.state === 'up'`
- `storageTrend.state === 'down'`
- `topAddressesByMail.length > 0`
- `topAddressesByMail.length > 5`
- `analytics.createdAt`

Named render regions: `timeSavedCard`, `expiryCard`, `timelineCard`, `breakdownCard`, `sitesCard`, `latencyCard`, `hoursCard`.

Copy keys: `activity.chartAutofilled`, `activity.chartCreated`, `activity.chartNoData`, `activity.chartReceived`, `activity.exportFailed`, `activity.notifications`, `common.copied`, `inbox.copyFailed`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-E634BB6A

### AutomationView

Source: `src/ui/views/AutomationView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ConfirmDialog](#cmp-fdcfe9ef), [EmptyState](#cmp-cc5f8b2a), [FloatingAction](#cmp-ce421a39), [ModalDialog](#cmp-27ddf4b4), [SearchFilterHeader](#cmp-7847dfff), [Tabs](#cmp-d53e42db), [Icon](#cmp-db89c013).

| Property           | Contract           | Default / initializer | Evidence line |
| ------------------ | ------------------ | --------------------- | ------------- |
| `initialRecipient` | Optional: `string` | `''`                  | 58            |
| `initialSender`    | Optional: `string` | `''`                  | 58            |

DOM event attributes: `onchange`, `onclick`, `onfocus`, `oninput`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `activeTabId === 'mailbox'`
- `mailboxRules.length === 0`
- `mailboxRulesCollapsed`
- `!mailboxRulesCollapsed`
- `filteredMailboxRules.length === 0`
- `mailboxRuleStats[rule.id]?.count`
- `mailboxRuleStats[rule.id]?.failedActions`
- `mailboxRuleStats[rule.id]?.lastSucceeded?.length`
- `rule.recipientAllowlist?.length`
- `rule.senderAllowlist?.length`
- `rule.recipientAllowlist?.length`
- `rule.label`
- `rule.recipientAllowlist?.length \|\| rule.senderAllowlist?.length`
- `rule.autoArchiveDays`
- `rule.recipientAllowlist?.length \|\| rule.senderAllowlist?.length \|\| rule.label`
- `rule.silenceNotifications`
- `rule.recipientAllowlist?.length \|\| rule.senderAllowlist?.length \|\| rule.label \|\| rule.autoArchiveDays`
- `rule.autoCopyOtp`
- `rule.recipientAllowlist?.length \|\| rule.senderAllowlist?.length \|\| rule.label \|\| rule.autoArchiveDays \|\| rule.silenceNotifications`
- `rule.forwardTo`
- `rule.recipientAllowlist?.length \|\| rule.senderAllowlist?.length \|\| rule.label \|\| rule.autoArchiveDays \|\| rule.silenceNotifications \|\| rule.autoCopyOtp`
- `siteRules.length === 0`
- `siteRulesCollapsed`
- `!siteRulesCollapsed`
- `filteredSiteRules.length === 0`
- `rule.identityId`
- `rule.providerId`
- `rule.autoArchiveDays`
- `newRuleLabel.trim()`
- `ruleFormError`
- `ruleFormError`
- `rulePreviewText`
- `row.subject`
- `row.conflict`

Named render regions: `children`, `children`, `rulePreviewControls`.

Copy keys: `automation.allowlistErrorMissingDomain`, `automation.allowlistErrorMissingTld`, `automation.allowlistErrorMultipleAt`, `automation.allowlistErrorPrefix`, `automation.allowlistErrorSpaceAt`, `automation.ruleClearedAll`, `automation.ruleFieldAnywhere`, `automation.ruleFieldBody`, `automation.ruleFieldRecipient`, `automation.ruleFieldSender`, `automation.ruleFieldSenderOrRecipient`, `automation.ruleFieldSubject`, `automation.ruleInvalidDays`, `automation.ruleInvalidDomain`, `automation.ruleInvalidForward`, `automation.ruleInvalidMatch`, `automation.ruleLimit`, `automation.ruleMissingReference`, `automation.ruleNoAction`, `automation.rulePreviewNoMatch`, `automation.rulePreviewWinner`, `automation.ruleSucceededArchive`, `automation.ruleSucceededCopy`, `automation.ruleSucceededForward`, `automation.ruleSucceededLabel`, `automation.ruleSucceededSilence`, `intelligence.ruleClearedAll`, `intelligence.ruleDeleted`, `intelligence.ruleSaveFailed`, `notifications.noSubject`, `toasts.operationFailed`, `toasts.undoSuperseded`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-706A1152

### OrganizeView

Source: `src/ui/views/OrganizeView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ConfirmDialog](#cmp-fdcfe9ef), [ColorPicker](#cmp-e9fdb15f), [EmptyState](#cmp-cc5f8b2a), [FloatingAction](#cmp-ce421a39), [ModalDialog](#cmp-27ddf4b4), [SearchFilterHeader](#cmp-7847dfff), [Tabs](#cmp-d53e42db), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f), [Skeleton](#cmp-e858aedf), [TagPill](#cmp-185ee600).

| Property             | Contract                                                                                                                                       | Default / initializer                                                                                                                 | Evidence line |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `initialTab`         | Optional: `OrganizeTab`                                                                                                                        | `'tags' as OrganizeTab`                                                                                                               | 74            |
| `allAddresses`       | Optional: `Address[]`                                                                                                                          | `[] as Address[]`                                                                                                                     | 75            |
| `savedSearchFilters` | Optional: `SavedSearchFilter[]`                                                                                                                | `[] as SavedSearchFilter[]`                                                                                                           | 76            |
| `onReloadAddresses`  | Optional: `() => Promise<void>`                                                                                                                | `async () => {}`                                                                                                                      | 77            |
| `onFiltersChange`    | Optional: `() => Promise<void>`                                                                                                                | `async () => {}`                                                                                                                      | 78            |
| `showConfirm`        | Optional: `(     message: string,     onConfirm: () => void,     options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => void` | `(     _message: string,     _onConfirm: () => void,     _options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => {}` | 79            |
| `tagCreateSignal`    | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 84            |
| `labelCreateSignal`  | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 85            |
| `tabSignal`          | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 86            |
| `tabSignalValue`     | Optional: `OrganizeTab`                                                                                                                        | `'tags' as OrganizeTab`                                                                                                               | 87            |
| `onTabChange`        | Optional: `(tab: OrganizeTab) => void`                                                                                                         | `(_tab: OrganizeTab) => {}`                                                                                                           | 88            |
| `onOpenAddress`      | Optional: `(address: Address) => Promise<void>`                                                                                                | `async (_address: Address) => {}`                                                                                                     | 89            |
| `onOpenMessage`      | Optional: `(email: Email) => void`                                                                                                             | `(_email: Email) => {}`                                                                                                               | 90            |
| `onApplyFilter`      | Optional: `(filter: SavedSearchFilter) => Promise<void>`                                                                                       | `async (_filter: SavedSearchFilter) => {}`                                                                                            | 91            |

DOM event attributes: `onchange`, `onclick`, `oninput`, `onkeydown`, `onpaste`.

Conditional rendering predicates (evaluate in owning component state):

- `activeTab === 'tags'`
- `tagGroups.length === 0`
- `filteredTagGroups.length === 0`
- `group.createdAt \|\| group.spellings.length > 1 \|\| group.otherColors.length > 0`
- `group.createdAt`
- `group.spellings.length > 1`
- `group.otherColors.length > 0`
- `editingTag`
- `allAddresses.length === 0`
- `postCreateAssign`
- `activeTab === 'labels'`
- `labelsLoading`
- `labelLoadFailed`
- `labels.length === 0`
- `filteredLabels.length === 0`
- `creatingLabel`
- `renamingLabel`
- `savedSearchFilters.length === 0`
- `filteredSavedFilters.length === 0`
- `filterEditingId`
- `filterRenamingId`
- `usageTarget`
- `usageTarget.kind === 'tag'`
- `labelsLoading`
- `labelLoadFailed`

Named render regions: `headerActions`, `footer`, `footer`, `footer`, `footer`, `footer`, `footer`.

Copy keys: `identities.discardChangesPrompt`, `labelManagement.duplicateName`, `nav.labelManagement`, `nav.savedSearches`, `nav.tagManagement`, `organize.filtersHint`, `organize.labelsHint`, `organize.searchFilters`, `organize.searchLabels`, `organize.searchTags`, `organize.tagsHint`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-46CDA9CC

### PlaygroundView

Source: `src/ui/views/PlaygroundView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [Icon](#cmp-db89c013).

| Property | Contract               | Default / initializer | Evidence line |
| -------- | ---------------------- | --------------------- | ------------- |
| `onBack` | Optional: `() => void` | `() => {}`            | 9             |

DOM event attributes: `onclick`.

## CMP-FF518D12

### SettingsView

Source: `src/ui/views/SettingsView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [ConfirmDialog](#cmp-fdcfe9ef), [MasterPasswordModal](#cmp-d95ad75d), [ToastContainer](#cmp-9f89753f), [ErrorBoundary](#cmp-7158a6b3), [VerificationSettings](#cmp-aca27ab0), [LanguageSwitcher](#cmp-cfccf75c), [ColorPicker](#cmp-e9fdb15f), [FloatingAction](#cmp-ce421a39), [ScrollSpy](#cmp-9b316f77), [SettingCard](#cmp-678db146), [WebDAVSettingsCard](#cmp-c3222ddf), [Icon](#cmp-db89c013), [ProgressBar](#cmp-bca7d91d), [Skeleton](#cmp-e858aedf), [AddressesView](#cmp-756c04ad), [IdentitiesView](#cmp-09763b78), [ConstantsSettingsView](#cmp-b493d8f7), [HtmlRenderingSettingsView](#cmp-05937c2d), [KeyboardShortcutsView](#cmp-d9a97d28), [MailProviderView](#cmp-ef534827), [NavbarOrderSettingsView](#cmp-1f8d5cff), [PageZoomSettingsView](#cmp-935e39e7), [StoragePerformanceView](#cmp-0cdb8744), [ToolbarSettingsView](#cmp-9439e0b7).

| Property                          | Contract                                                                                                    | Default / initializer                                           | Evidence line |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------- |
| `context`                         | Optional: `'popup' \| 'sidepanel' \| 'app'`                                                                 | `'popup'`                                                       | 904           |
| `onBack`                          | Optional: `() => void`                                                                                      | `() => {}`                                                      | 905           |
| `autoCopy`                        | Optional: `boolean`                                                                                         | `false`                                                         | 907           |
| `autoRenew`                       | Optional: `boolean`                                                                                         | `true`                                                          | 908           |
| `autoRenewScope`                  | Optional: `AutoRenewScope`                                                                                  | `'ask' as AutoRenewScope`                                       | 909           |
| `autoRenewWindowMinutes`          | Optional: `number`                                                                                          | `DEFAULT_PRE_EXPIRY_WINDOW_MINUTES`                             | 910           |
| `selectedProvider`                | Optional: `string`                                                                                          | `''`                                                            | 911           |
| `savingSettings`                  | Optional: `boolean`                                                                                         | `false`                                                         | 912           |
| `loading`                         | Optional: `boolean`                                                                                         | `false`                                                         | 913           |
| `onSaveSettings`                  | Optional: `() => void`                                                                                      | `() => {}`                                                      | 914           |
| `onSetAutoCopy`                   | Optional: `(value: boolean) => void`                                                                        | `undefined`                                                     | 916           |
| `onSetAutoRenew`                  | Optional: `(value: boolean) => void`                                                                        | `undefined`                                                     | 917           |
| `onSetAutoRenewScope`             | Optional: `(value: AutoRenewScope) => void`                                                                 | `undefined`                                                     | 918           |
| `onSaveAutoRenewScope`            | Optional: `() => void`                                                                                      | `undefined`                                                     | 919           |
| `onApplyAutoRenewToAll`           | Optional: `(value: boolean) => Promise<number>`                                                             | `undefined`                                                     | 920           |
| `onSetAutoRenewWindowMinutes`     | Optional: `(value: number) => void`                                                                         | `undefined`                                                     | 921           |
| `onHardReset`                     | Optional: `() => void`                                                                                      | `() => {}`                                                      | 922           |
| `providerInstances`               | Optional: `ProviderInstance[]`                                                                              | `[]`                                                            | 923           |
| `selectedProviderInstance`        | Optional: `string \| null`                                                                                  | `null`                                                          | 924           |
| `onSetProviderInstance`           | Optional: `(instanceId: string) => void`                                                                    | `() => {}`                                                      | 925           |
| `onExportData`                    | Optional: `() => void`                                                                                      | `() => {}`                                                      | 926           |
| `onExportCategory`                | Optional: `(     category: 'settings' \| 'identities' \| 'savedLogins' \| 'addresses' \| 'all'   ) => void` | `undefined`                                                     | 927           |
| `onImportData`                    | Optional: `() => void`                                                                                      | `() => {}`                                                      | 928           |
| `loadAddresses`                   | Optional: `() => Promise<void>`                                                                             | `async () => {}`                                                | 929           |
| `onProviderChange`                | Optional: `(provider: string) => void`                                                                      | `() => {}`                                                      | 930           |
| `onAddCustomInstance`             | Optional: `(name: string, url: string) => void`                                                             | `() => {}`                                                      | 931           |
| `onLoadProviderInstances`         | Optional: `() => void \| Promise<void>`                                                                     | `() => {}`                                                      | 932           |
| `customColor`                     | Optional: `string`                                                                                          | `''`                                                            | 933           |
| `globalZoomEnabled`               | Optional: `boolean`                                                                                         | `false`                                                         | 934           |
| `globalZoomScale`                 | Optional: `number`                                                                                          | `1`                                                             | 935           |
| `pageZoomSettings`                | Optional: `PageZoomSettings`                                                                                | `{}`                                                            | 936           |
| `onTogglePageZoom`                | Optional: `(view: View, enabled: boolean) => void`                                                          | `() => {}`                                                      | 937           |
| `onChangePageZoom`                | Optional: `(view: View, direction: PageZoomDirection) => void`                                              | `() => {}`                                                      | 938           |
| `onToggleGlobalZoom`              | Optional: `(enabled: boolean) => void`                                                                      | `() => {}`                                                      | 939           |
| `onColorChange`                   | Optional: `(color: string) => void`                                                                         | `() => {}`                                                      | 940           |
| `addressColorThemeEnabled`        | Optional: `boolean`                                                                                         | `false`                                                         | 941           |
| `onToggleAddressColorTheme`       | Optional: `() => void`                                                                                      | `() => {}`                                                      | 942           |
| `showDeveloperSettings`           | Optional: `boolean`                                                                                         | `false`                                                         | 943           |
| `enableLogging`                   | Optional: `boolean`                                                                                         | `false`                                                         | 944           |
| `onToggleDeveloperSettings`       | Optional: `() => void`                                                                                      | `() => {}`                                                      | 945           |
| `onOpenPlayground`                | Optional: `() => void`                                                                                      | `() => {}`                                                      | 946           |
| `onToggleEnableLogging`           | Optional: `() => void`                                                                                      | `() => {}`                                                      | 947           |
| `onNavigateToConstantsSettings`   | Optional: `() => void`                                                                                      | `() => {}`                                                      | 948           |
| `contrastLevel`                   | Optional: `'standard' \| 'medium' \| 'high'`                                                                | `'standard'`                                                    | 949           |
| `onContrastLevelChange`           | Optional: `(level: 'standard' \| 'medium' \| 'high') => void`                                               | `() => {}`                                                      | 950           |
| `emailRetentionDays`              | Optional: `number`                                                                                          | `30`                                                            | 951           |
| `onSetEmailRetentionDays`         | Optional: `(value: number) => void`                                                                         | `undefined`                                                     | 952           |
| `faviconCaching`                  | Optional: `'direct' \| 'local'`                                                                             | `'direct'`                                                      | 953           |
| `onSetFaviconCaching`             | Optional: `(value: 'direct' \| 'local') => void`                                                            | `undefined`                                                     | 954           |
| `identities`                      | Optional: `Identity[]`                                                                                      | `[]`                                                            | 955           |
| `selectedIdentityId`              | Optional: `string \| null`                                                                                  | `null`                                                          | 956           |
| `onSetSelectedIdentityId`         | Optional: `(id: string \| null) => void`                                                                    | `undefined`                                                     | 957           |
| `onNavigateToIdentities`          | Optional: `() => void`                                                                                      | `() => {}`                                                      | 958           |
| `onCreateIdentity`                | Optional: `() => void`                                                                                      | `() => {}`                                                      | 959           |
| `notificationsEnabled`            | Optional: `boolean`                                                                                         | `false`                                                         | 960           |
| `soundEnabled`                    | Optional: `boolean`                                                                                         | `false`                                                         | 961           |
| `expiryWarningThreshold`          | Optional: `number`                                                                                          | `60 * 60 * 1000`                                                | 962           |
| `onSetNotificationsEnabled`       | Optional: `(value: boolean) => void`                                                                        | `undefined`                                                     | 963           |
| `onSetSoundEnabled`               | Optional: `(value: boolean) => void`                                                                        | `undefined`                                                     | 964           |
| `onSetExpiryWarningThreshold`     | Optional: `(value: number) => void`                                                                         | `undefined`                                                     | 965           |
| `keybindings`                     | Optional: `Keybindings`                                                                                     | `DEFAULT_KEYBINDINGS`                                           | 966           |
| `onSetKeybindings`                | Optional: `(value: Keybindings) => void`                                                                    | `undefined`                                                     | 967           |
| `onNavigateToKeybindings`         | Optional: `() => void`                                                                                      | `() => {}`                                                      | 968           |
| `onNavigateToTagManagement`       | Optional: `() => void`                                                                                      | `() => {}`                                                      | 969           |
| `onNavigateToFiltersManagement`   | Optional: `() => void`                                                                                      | `() => {}`                                                      | 970           |
| `onNavigateToMailProvider`        | Optional: `() => void`                                                                                      | `() => {}`                                                      | 971           |
| `onNavigateToStoragePerformance`  | Optional: `() => void`                                                                                      | `() => {}`                                                      | 972           |
| `onNavigateToAddressAccentColors` | Optional: `() => void`                                                                                      | `() => {}`                                                      | 973           |
| `onNavigateToLabelManagement`     | Optional: `() => void`                                                                                      | `() => {}`                                                      | 974           |
| `onNavigateToAddresses`           | Optional: `() => void`                                                                                      | `() => {}`                                                      | 975           |
| `onNavigateToAutomation`          | Optional: `() => void`                                                                                      | `() => {}`                                                      | 976           |
| `onNavigateToDiagnostics`         | Optional: `() => void`                                                                                      | `() => {}`                                                      | 977           |
| `autoRefreshInterval`             | Optional: `number`                                                                                          | `30000`                                                         | 978           |
| `onSetAutoRefreshInterval`        | Optional: `(value: number) => void`                                                                         | `undefined`                                                     | 979           |
| `emailPreviewMode`                | Optional: `EmailPreviewMode`                                                                                | `'tooltip' as EmailPreviewMode`                                 | 980           |
| `onSetEmailPreviewMode`           | Optional: `(value: EmailPreviewMode) => void`                                                               | `undefined as ((value: EmailPreviewMode) => void) \| undefined` | 981           |
| `defaultDomain`                   | Optional: `string`                                                                                          | `''`                                                            | 982           |
| `onSetDefaultDomain`              | Optional: `(value: string) => void`                                                                         | `undefined`                                                     | 983           |
| `allAddresses`                    | Optional: `Address[]`                                                                                       | `[] as Address[]`                                               | 984           |
| `autofillBlocklist`               | Optional: `string[]`                                                                                        | `[] as string[]`                                                | 985           |
| `onRemoveFromBlocklist`           | Optional: `(domain: string) => void`                                                                        | `undefined`                                                     | 986           |
| `onAddToBlocklist`                | Optional: `(domain: string) => void \| Promise<void>`                                                       | `undefined`                                                     | 987           |
| `onToggleBlocklist`               | Optional: `(domain: string) => void \| Promise<void>`                                                       | `undefined`                                                     | 988           |
| `initialSubpage`                  | Optional: `string \| null`                                                                                  | `null as string \| null`                                        | 989           |
| `onSubpageBack`                   | Optional: `() => void`                                                                                      | `undefined as (() => void) \| undefined`                        | 990           |

DOM event attributes: `onchange`, `onclick`, `oninput`, `onkeydown`, `onsubmit`.

Conditional rendering predicates (evaluate in owning component state):

- `loading`
- `activeSettingsSubpage === 'toolbarButtons'`
- `activeSettingsSubpage === 'htmlRendering'`
- `activeSettingsSubpage === 'navbarOrder'`
- `activeSettingsSubpage === 'pageZoom'`
- `orig && orig.control && orig.control.kind === 'toggle'`
- `clipboardPrivacy.autoPurgeEnabled`
- `clipboardPurgeStuck > 0`
- `clipboardClearOutcome === 'cleared'`
- `clipboardClearOutcome === 'unverified'`
- `clipboardClearOutcome === 'unavailable'`
- `selectedDesignTheme === 'material'`
- `autoRenewScope !== 'all'`
- `otpDetectionProvider === 'algorithm'`
- `otpDetectionProvider === 'ai'`
- `aiTestState === 'ok'`
- `aiTestState === 'fail'`
- `aiRescanState === 'running'`
- `notificationsBlocked && testNotifyResult`
- `notifIntel.quietHoursEnabled`
- `blockSuggestions.length > 0`
- `onAddToBlocklist`
- `currentTabDomain`
- `currentTabDomain && !isBlockedByList(currentTabDomain, autofillBlocklist)`
- `currentTabDomain && isBlockedByList(currentTabDomain, autofillBlocklist)`
- `autofillBlocklist.length === 0`
- `onRemoveFromBlocklist`
- `biometricSupported`
- `vaultMode !== 'standard'`
- `customKeybindingCount > 0`
- `showDeveloperSettings`
- `demoMode`
- `lastBackupAt`
- `onExportCategory`
- `settingsSearchQuery \|\| activeSettingsSubpage`
- `!activeSettingsSubpage`

Named render regions: `children`, `resultTrailing`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `action`, `header`, `header`.

Copy keys: `common.settings`, `common.switchToLanguage`, `diagnostics.testNotificationBlocked`, `diagnostics.testNotificationBody`, `diagnostics.testNotificationFail`, `diagnostics.testNotificationOk`, `diagnostics.testNotificationSettingsManual`, `diagnostics.testNotificationTitle`, `mailProvider.autoRenewAskApply`, `mailProvider.autoRenewAskBody`, `mailProvider.autoRenewAskNewOnly`, `mailProvider.autoRenewAskTitle`, `preferences.aiClearCacheDone`, `preferences.aiClearCacheEmpty`, `preferences.aiClearCacheFailed`, `preferences.aiHostPermissionDenied`, `preferences.aiNotConfigured`, `preferences.aiRescanDone`, `preferences.aiRescanFailed`, `preferences.aiTestFailed`, `preferences.aiTestSuccess`, `preferences.biometricSetupFailed`, `preferences.biometricVaultEnabled`, `preferences.language`, `preferences.masterPasswordChangeCanceled`, `preferences.masterPasswordFailed`, `preferences.masterPasswordRotated`, `preferences.masterPasswordSwitched`, `preferences.masterPasswordVaultEnabled`, `preferences.masterPasswordVerified`, `preferences.vaultSetStandard`, `toasts.operationFailed`, `toasts.settingsSaveFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-8E08C261

### AddressView

Source: `src/ui/views/addresses/AddressView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [CopyButton](#cmp-6ddb99d8), [Icon](#cmp-db89c013), [AutoRenewToggle](#cmp-433ebfc2), [Avatar](#cmp-6476320f), [Badge](#cmp-7c77467f), [Btn](#cmp-52a3d2b4), [FaviconImage](#cmp-4d9bfe47), [IconButton](#cmp-9394f6d2), [ProviderPill](#cmp-a9b404e0), [TagPill](#cmp-185ee600).

| Property                 | Contract                                                | Default / initializer                                                                                                        | Evidence line |
| ------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `currentEmailDetail`     | Optional: `Address \| null`                             | `null`                                                                                                                       | 46            |
| `emails`                 | Optional: `Email[]`                                     | `[]`                                                                                                                         | 47            |
| `savedLogins`            | Optional: `CredentialsHistoryItem[]`                    | `[]`                                                                                                                         | 48            |
| `loading`                | Optional: `boolean`                                     | `false`                                                                                                                      | 49            |
| `onOpenMessageDetail`    | Optional: `(thread: Email[]) => void`                   | `() => {}`                                                                                                                   | 50            |
| `onRefreshMessages`      | Optional: `() => void`                                  | `() => {}`                                                                                                                   | 51            |
| `onExportEmail`          | Optional: `() => void`                                  | `() => {}`                                                                                                                   | 52            |
| `onNavigateToMailbox`    | Optional: `() => void`                                  | `() => {}`                                                                                                                   | 53            |
| `onArchiveAddress`       | Optional: `(account: Address) => void`                  | `() => {}`                                                                                                                   | 54            |
| `onUnarchiveAddress`     | Optional: `(account: Address) => void`                  | `() => {}`                                                                                                                   | 55            |
| `onRemoveAddress`        | Optional: `(address: string) => void`                   | `() => {}`                                                                                                                   | 56            |
| `onToggleAutoExtend`     | Optional: `(account: Address) => void`                  | `() => {}`                                                                                                                   | 57            |
| `onExtendAddress`        | Optional: `(account: Address) => void \| Promise<void>` | `() => {}`                                                                                                                   | 58            |
| `onMarkAllRead`          | Optional: `() => void`                                  | `() => {}`                                                                                                                   | 59            |
| `onMarkAllUnread`        | Optional: `() => void`                                  | `() => {}`                                                                                                                   | 60            |
| `onOpenTagDialog`        | Optional: `() => void`                                  | `() => {}`                                                                                                                   | 61            |
| `onOpenQrDialog`         | Optional: `(email: string) => void`                     | `(_email: string) => {}`                                                                                                     | 62            |
| `onOpenSavedLogins`      | Optional: `(email: string, domain?: string) => void`    | `(_email: string, _domain?: string) => {}`                                                                                   | 63            |
| `onOpenSite`             | Optional: `(domain: string) => void`                    | `(_domain: string) => {}`                                                                                                    | 64            |
| `onOpenIdentities`       | Optional: `(email: string) => void`                     | `(_email: string) => {}`                                                                                                     | 65            |
| `onAddressDomainChanged` | Optional: `(address: string) => void`                   | `(_address: string) => {}`                                                                                                   | 66            |
| `showToast`              | Optional: `ToastFn`                                     | `(     _msg: string \| { message: string },     _type?: string,     _undo?: (() => void \| Promise<void>) \| null   ) => {}` | 67            |
| `showToolbarLabels`      | Optional: `boolean`                                     | `false`                                                                                                                      | 73            |
| `tagUsage`               | Optional: `Record<string, string[]>`                    | `{} as Record<string, string[]>`                                                                                             | 78            |
| `tagColors`              | Optional: `Record<string, string>`                      | `{} as Record<string, string>`                                                                                               | 84            |
| `onBack`                 | Optional: `() => void`                                  | `See inherited/named contract`                                                                                               | 86            |

DOM event attributes: `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `currentEmailDetail`
- `supportsDomainChange`
- `domainDropdownOpen`
- `addressAccentColor`
- `active`
- `expiryBanner`
- `expiryBanner.showRenew && supportsAutoRenew`
- `isArchivedDetail`
- `isAddressDeleted(currentEmailDetail)`
- `currentEmailDetail.instanceUrl`
- `supportsAutoRenew && !isAddressDeleted(currentEmailDetail)`
- `supportsAutoRenew`
- `defaultIdentityUsesThis`
- `domainAvatarStack.senders.length > 0`
- `domainAvatarStack.remainder > 0`
- `usageSites.length > 0 \|\| autofillDomains.length > 0`
- `usageExpanded`
- `usageSites.length > 0`
- `site.loginCount > 0`
- `site.inSiteMemory`
- `recentEmails.length > 0`
- `!loading`
- `showToolbarLabels`
- `showToolbarLabels`
- `currentEmailDetail`
- `showToolbarLabels`
- `showToolbarLabels`
- `showToolbarLabels`
- `showToolbarLabels`

Copy keys: `activity.autoExtend`, `address.autoRenew`, `address.expiredHint`, `address.expiresIn`, `addressView.domainChangeFailed`, `addressView.domainChanged`, `addressView.renewalFailed`, `addressView.renewalFailedRetryIn`, `toasts.undoSuperseded`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-756C04AD

### AddressesView

Source: `src/ui/views/addresses/AddressesView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [ActiveFilterChips](#cmp-b0becd4d), [DragHint](#cmp-e049fc89), [EmptyState](#cmp-cc5f8b2a), [MenuList](#cmp-2889ecdf), [ModalDialog](#cmp-27ddf4b4), [SearchFilterHeader](#cmp-7847dfff), [Tabs](#cmp-d53e42db), [Icon](#cmp-db89c013), [Avatar](#cmp-6476320f), [Badge](#cmp-7c77467f), [Dropdown](#cmp-92db346b), [FaviconImage](#cmp-4d9bfe47), [ProviderPill](#cmp-a9b404e0), [Skeleton](#cmp-e858aedf).

| Property                 | Contract                                                   | Default / initializer                          | Evidence line |
| ------------------------ | ---------------------------------------------------------- | ---------------------------------------------- | ------------- |
| `onBack`                 | Optional: `() => void`                                     | `() => {}`                                     | 185           |
| `mgmtTab`                | Optional: `string`                                         | `'active'`                                     | 186           |
| `mgmtSearch`             | Optional: `string`                                         | `''`                                           | 187           |
| `selectedAddresses`      | Optional: `Set<string>`                                    | `new Set()`                                    | 188           |
| `mgmtAddresses`          | Optional: `Address[]`                                      | `[]`                                           | 189           |
| `allAddresses`           | Optional: `Address[]`                                      | `[] as Address[]`                              | 190           |
| `allSelected`            | Optional: `boolean`                                        | `false`                                        | 191           |
| `loadingAddresses`       | Optional: `boolean`                                        | `false`                                        | 192           |
| `storedEmails`           | Optional: `Record<string, Email[]>`                        | `{} as Record<string, Email[]>`                | 193           |
| `preExpiryWindowMinutes` | Optional: `number`                                         | `undefined as number \| undefined`             | 195           |
| `onTabChange`            | Optional: `(tab: string) => void`                          | `() => {}`                                     | 196           |
| `onSearchChange`         | Optional: `(value: string) => void`                        | `() => {}`                                     | 197           |
| `onToggleSelectAll`      | Optional: `() => void`                                     | `() => {}`                                     | 198           |
| `onToggleSelect`         | Optional: `(id: string) => void`                           | `() => {}`                                     | 199           |
| `onArchiveSelected`      | Optional: `() => void`                                     | `() => {}`                                     | 200           |
| `onUnarchiveSelected`    | Optional: `() => void`                                     | `() => {}`                                     | 201           |
| `onDeleteSelected`       | Optional: `() => void`                                     | `() => {}`                                     | 202           |
| `onExportSelected`       | Optional: `() => void`                                     | `() => {}`                                     | 203           |
| `onMarkSelectedRead`     | Optional: `() => void`                                     | `() => {}`                                     | 204           |
| `onMarkSelectedUnread`   | Optional: `() => void`                                     | `() => {}`                                     | 205           |
| `onTagSelected`          | Optional: `() => void`                                     | `() => {}`                                     | 206           |
| `onOpenAddressView`      | Optional: `(account: Address) => void`                     | `() => {}`                                     | 207           |
| `onArchiveAddress`       | Optional: `(account: Address) => void`                     | `() => {}`                                     | 208           |
| `onUnarchiveAddress`     | Optional: `(account: Address) => void`                     | `() => {}`                                     | 209           |
| `onDeleteAddresses`      | Optional: `(accounts: Address[]) => void`                  | `(_accounts: Address[]) => {}`                 | 210           |
| `onArchiveAddresses`     | Optional: `(accounts: Address[]) => void`                  | `(_accounts: Address[]) => {}`                 | 211           |
| `onUnarchiveAddresses`   | Optional: `(accounts: Address[]) => void`                  | `(_accounts: Address[]) => {}`                 | 212           |
| `onRenewAddresses`       | Optional: `(accounts: Address[]) => void`                  | `(_accounts: Address[]) => {}`                 | 213           |
| `onExportAddressEmails`  | Optional: `(account: Address) => void`                     | `() => {}`                                     | 214           |
| `onGenerateNewAddress`   | Optional: `() => void`                                     | `() => {}`                                     | 215           |
| `onEditAddress`          | Optional: `(account: Address) => void`                     | `() => {}`                                     | 216           |
| `onExtendAddress`        | Optional: `(account: Address) => void`                     | `() => {}`                                     | 217           |
| `onToggleAutoExtend`     | Optional: `(account: Address) => void`                     | `(_account: Address) => {}`                    | 218           |
| `onTagAddress`           | Optional: `(account: Address) => void`                     | `(_account: Address) => {}`                    | 219           |
| `onMarkAddressAllRead`   | Optional: `(account: Address) => void`                     | `(_account: Address) => {}`                    | 220           |
| `onMarkAddressAllUnread` | Optional: `(account: Address) => void`                     | `(_account: Address) => {}`                    | 221           |
| `onReorderAddresses`     | Optional: `(sourceId: string, targetId: string) => void`   | `(_sourceId: string, _targetId: string) => {}` | 222           |
| `onScrollDirection`      | Optional: `(dir: 'up' \| 'down', atTop?: boolean) => void` | `(_dir: 'up' \| 'down', _atTop = false) => {}` | 223           |
| `highlightAddress`       | Optional: `string \| null`                                 | `null as string \| null`                       | 224           |

DOM event attributes: `onchange`, `onclick`, `oncontextmenu`, `ondragend`, `ondragleave`, `ondragover`, `ondragstart`, `ondrop`, `one`, `onkeydown`, `onpointerdown`, `onpointerleave`, `onpointerup`, `onscroll`.

Conditional rendering predicates (evaluate in owning component state):

- `hasActiveExtraFilters`
- `filterMenuOpen`
- `filterDateRange === opt.id`
- `filterProvider === opt.id`
- `availableInstances.length > 0`
- `filterInstance === opt.id`
- `filterAutoRenew`
- `filterHasTags`
- `loadingAddresses && displayedAddresses.length === 0`
- `account === displayedAddresses[0] && !dragHintDismissed && !selectionMode && listOrder === 'custom'`
- `expiryText && expiryCap`
- `senders.length === 0`
- `unread > 0`
- `remainder > 0`
- `(expiryCap && !retryCap && effectiveMinutes == null) \|\| pill === 'expired'`
- `expiryCap`
- `retryCap \|\| effectiveMinutes != null`
- `retryCap`
- `effectiveMinutes != null`
- `account.tags?.length \|\| account.tag \|\| pill !== 'live'`
- `usage`
- `pill !== 'live'`
- `rowMenuOpenId === account.id`
- `pill === 'archived' && canUnarchive(account)`
- `pill !== 'deleted'`
- `supportsRenew(account)`
- `marqueeActive && marqueeRect`
- `crossTabPrompt`
- `crossTabPrompt.direction === 'toInactive'`
- `crossTabPrompt`
- `prompt.direction === 'toInactive'`
- `anyArchived(prompt.accounts)`
- `anyRenewable(prompt.accounts)`
- `!anyArchived(prompt.accounts) && !anyRenewable(prompt.accounts)`

Named render regions: `filterControl`, `footer`.

Copy keys: `address.filterAutoRenew`, `address.filterHasTags`, `address.filterLast30`, `address.filterLast7`, `address.filterLast90`, `address.filterProvider`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-1B263EC0

### AutofillView

Source: `src/ui/views/autofill/AutofillView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [EmptyState](#cmp-cc5f8b2a), [FloatingAction](#cmp-ce421a39), [Tabs](#cmp-d53e42db), [IdentitiesView](#cmp-09763b78), [SavedLoginsView](#cmp-7f1ab946), [SitesView](#cmp-3a78e89e).

| Property                     | Contract                                                                                                                                       | Default / initializer                                                                                                                 | Evidence line |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `context`                    | Optional: `'popup' \| 'sidepanel' \| 'app'`                                                                                                    | `'popup' as 'popup' \| 'sidepanel' \| 'app'`                                                                                          | 27            |
| `initialTab`                 | Optional: `AutofillTab`                                                                                                                        | `'profiles' as AutofillTab`                                                                                                           | 28            |
| `tabSignal`                  | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 29            |
| `tabSignalValue`             | Optional: `AutofillTab`                                                                                                                        | `'profiles' as AutofillTab`                                                                                                           | 30            |
| `paletteWebsiteFilter`       | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 31            |
| `paletteWebsiteFilterSignal` | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 32            |
| `initialSiteDomain`          | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 33            |
| `savedLogins`                | Optional: `CredentialsHistoryItem[]`                                                                                                           | `[] as CredentialsHistoryItem[]`                                                                                                      | 34            |
| `identities`                 | Optional: `Identity[]`                                                                                                                         | `[] as Identity[]`                                                                                                                    | 35            |
| `allAddresses`               | Optional: `Address[]`                                                                                                                          | `[] as Address[]`                                                                                                                     | 36            |
| `mailboxAddresses`           | Optional: `string[]`                                                                                                                           | `[] as string[]`                                                                                                                      | 37            |
| `activeMailboxAddress`       | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 38            |
| `loginInfoEmailFilter`       | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 39            |
| `identitiesEmailFilter`      | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 40            |
| `focusSearchSignal`          | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 41            |
| `createSignal`               | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 42            |
| `editIdSignal`               | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 43            |
| `vaultLockSignal`            | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 44            |
| `layoutSplit`                | Optional: `boolean`                                                                                                                            | `false`                                                                                                                               | 46            |
| `splitHostId`                | Optional: `string`                                                                                                                             | `'autofill-split-host'`                                                                                                               | 47            |
| `splitHostRef`               | Optional: `HTMLElement \| null`                                                                                                                | `null`                                                                                                                                | 48            |
| `onDeleteLogin`              | Optional: `(id: string) => void`                                                                                                               | `(_id: string) => {}`                                                                                                                 | 49            |
| `onReorderLogin`             | Optional: `(sourceId: string, targetId: string) => void`                                                                                       | `(_sourceId: string, _targetId: string) => {}`                                                                                        | 50            |
| `onOpenInbox`                | Optional: `(address: string) => Promise<void>`                                                                                                 | `async (_address: string) => {}`                                                                                                      | 51            |
| `showToast`                  | Optional: `(message: string) => void`                                                                                                          | `(_message: string) => {}`                                                                                                            | 52            |
| `showConfirm`                | Optional: `(     message: string,     onConfirm: () => void,     options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => void` | `(     _message: string,     _onConfirm: () => void,     _options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => {}` | 53            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `!autofillFeatureEnabled`
- `activeTab === 'profiles'`
- `activeTab === 'credentials'`

Copy keys: `nav.credentials`, `nav.credentialsSubtitle`, `nav.profiles`, `nav.sites`, `preferences.autofillFeatureEnabled`, `toasts.settingsSaveFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-09763B78

### IdentitiesView

Source: `src/ui/views/autofill/IdentitiesView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12), [AutofillView](#cmp-1b263ec0).

Resolved child components: [ButtonGroup](#cmp-44d2843d), [EmptyState](#cmp-cc5f8b2a), [SearchFilterHeader](#cmp-7847dfff), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f).

| Property               | Contract                                                                                                                                       | Default / initializer                                                                                                                 | Evidence line |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `context`              | Optional: `'popup' \| 'sidepanel' \| 'app'`                                                                                                    | `'popup'`                                                                                                                             | 224           |
| `onBack`               | Optional: `() => void`                                                                                                                         | `() => {}`                                                                                                                            | 225           |
| `savedLogins`          | Optional: `CredentialsHistoryItem[]`                                                                                                           | `[] as CredentialsHistoryItem[]`                                                                                                      | 226           |
| `mailboxAddresses`     | Optional: `string[]`                                                                                                                           | `[] as string[]`                                                                                                                      | 227           |
| `activeMailboxAddress` | Optional: `string`                                                                                                                             | `'' as string`                                                                                                                        | 228           |
| `onOpenSavedLogins`    | Optional: `(identityId: string) => void`                                                                                                       | `Not specified in destructure`                                                                                                        | 229           |
| `showConfirm`          | Optional: `(     message: string,     onConfirm: () => void,     options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => void` | `(     _message: string,     _onConfirm: () => void,     _options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => {}` | 230           |
| `initialEmailFilter`   | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 236           |
| `createSignal`         | Optional: `number`                                                                                                                             | `0`                                                                                                                                   | 238           |
| `editIdSignal`         | Optional: `string`                                                                                                                             | `''`                                                                                                                                  | 240           |
| `useSplitEditor`       | Optional: `boolean`                                                                                                                            | `false`                                                                                                                               | 245           |
| `splitHostId`          | Optional: `string`                                                                                                                             | `'autofill-split-host'`                                                                                                               | 246           |
| `splitHostRef`         | Optional: `HTMLElement \| null`                                                                                                                | `null as HTMLElement \| null`                                                                                                         | 247           |

DOM event attributes: `onchange`, `onclick`, `oncontextmenu`, `ondragend`, `ondragleave`, `ondragover`, `ondragstart`, `ondrop`, `onerror`, `oninput`, `onkeydown`, `onload`, `onpointerdown`, `onpointerleave`, `onpointerup`, `onscroll`, `onsubmit`.

Conditional rendering predicates (evaluate in owning component state):

- `showIdentityFilters`
- `hasActiveIdentityFilters`
- `identities.length === 0`
- `filteredIdentities.length === 0 && identities.length > 0`
- `prefIssue`
- `identity.profilePicture`
- `selectedIdentityId === identity.id && !selectionMode`
- `isRandomActivePreferredEmail(identity.preferredEmail)`
- `identity.preferredEmail`
- `selectedIdentityId === identity.id && !selectionMode`
- `!selectionMode`
- `prefIssue && !selectionMode`
- `prefIssue === 'expired'`
- `prefIssue === 'archived'`
- `prefIssue === 'deleted'`
- `!selectionState.active`
- `editingIdentity`
- `!useSplitEditor`
- `editingIdentity.updatedAt`
- `editingIdentity.updateHistory?.length`
- `newIdentityProfilePicture`
- `newIdentityProfilePicture`
- `userAgentPresetMode === 'custom' \|\| newIdentityUserAgent`
- `newDomainOverrideInput.domain`
- `validationError`
- `showCreateDialog`
- `!useSplitEditor`
- `preferredEmailIssue(newIdentityPreferredEmail)`
- `emailOptions.length === 0`
- `!newIdentityUseRandomPassword`
- `dobHelperMode === 'date'`
- `newIdentityDob`
- `newIdentityProfilePicture`
- `newIdentityProfilePicture`
- `userAgentPresetMode === 'custom' \|\| newIdentityUserAgent`
- `validationError`

Named render regions: `filterControl`, `leading`.

Copy keys: `common.copyOf`, `common.delete`, `contentAutofill.vaultLocked`, `identities.delete`, `identities.deleteConfirm`, `identities.deleteFailed`, `identities.deleteSelectedConfirm`, `identities.deleteSelectedUsedConfirm`, `identities.deleteUsedConfirm`, `identities.discardChangesPrompt`, `identities.duplicateName`, `identities.profilePictureInvalid`, `identities.profilePictureTooLarge`, `identities.saveFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-9FE1009C

### LoginHealthScorecard

Source: `src/ui/views/autofill/LoginHealthScorecard.svelte`.

Static markup parents: [SavedLoginsView](#cmp-7f1ab946).

Resolved child components: [Icon](#cmp-db89c013).

| Property       | Contract                                        | Default / initializer                   | Evidence line |
| -------------- | ----------------------------------------------- | --------------------------------------- | ------------- |
| `summary`      | Type from named/inherited contract or inference | `undefined as unknown as HealthSummary` | 35            |
| `activeKind`   | Type from named/inherited contract or inference | `null as HealthIssueKind \| null`       | 36            |
| `onToggleKind` | Type from named/inherited contract or inference | `(_kind: HealthIssueKind) => {}`        | 37            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `hasIssues`
- `expanded`

## CMP-7F1AB946

### SavedLoginsView

Source: `src/ui/views/autofill/SavedLoginsView.svelte`.

Static markup parents: [AutofillView](#cmp-1b263ec0).

Resolved child components: [ConfirmDialog](#cmp-fdcfe9ef), [RelatedMessagesDialog](#cmp-2d5ecc7c), [CopyButton](#cmp-6ddb99d8), [DragHint](#cmp-e049fc89), [EmptyState](#cmp-cc5f8b2a), [SearchFilterHeader](#cmp-7847dfff), [TotpBadge](#cmp-bd178ac0), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f), [FaviconImage](#cmp-4d9bfe47), [LoginHealthScorecard](#cmp-9fe1009c).

| Property               | Contract                                                                                                           | Default / initializer                          | Evidence line |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | ------------- |
| `context`              | Optional: `'popup' \| 'sidepanel' \| 'app'`                                                                        | `'popup'`                                      | 66            |
| `onBack`               | Optional: `() => void`                                                                                             | `() => {}`                                     | 67            |
| `savedLogins`          | Optional: `CredentialsHistoryItem[]`                                                                               | `[]`                                           | 68            |
| `allAddresses`         | Optional: `Address[]`                                                                                              | `[] as Address[]`                              | 69            |
| `onDelete`             | Optional: `(id: string) => void`                                                                                   | `() => {}`                                     | 70            |
| `showToast`            | Optional: `(message: string) => void`                                                                              | `(_msg: string) => {}`                         | 71            |
| `identities`           | Optional: `Identity[]`                                                                                             | `[] as Identity[]`                             | 72            |
| `onReorder`            | Optional: `(     sourceId: string,     targetId: string,     contextLogins?: CredentialsHistoryItem[]   ) => void` | `(_sourceId: string, _targetId: string) => {}` | 73            |
| `initialEmailFilter`   | Optional: `string`                                                                                                 | `''`                                           | 75            |
| `filterIdentityId`     | Optional: `string \| null`                                                                                         | `$bindable<string \| null>(null)`              | 76            |
| `initialWebsiteFilter` | Optional: `string`                                                                                                 | `''`                                           | 77            |
| `websiteFilterSignal`  | Optional: `number`                                                                                                 | `0`                                            | 78            |
| `focusSearchSignal`    | Optional: `number`                                                                                                 | `0`                                            | 80            |
| `vaultLockSignal`      | Optional: `number`                                                                                                 | `0`                                            | 82            |

DOM event attributes: `onchange`, `onclick`, `ondragend`, `ondragleave`, `ondragover`, `ondragstart`, `ondrop`, `onscroll`, `onsubmit`.

Conditional rendering predicates (evaluate in owning component state):

- `isLocked`
- `vaultMode === 'password'`
- `unlockError`
- `vaultMode === 'password'`
- `loginsByDomain.length > 1`
- `filterIdentityId \|\| filterEmail \|\| healthIssueKind`
- `filterDropdownOpen`
- `!filterIdentityId`
- `filterIdentityId === identity.id`
- `!filterEmail`
- `filterEmail === addr`
- `filterIdentityId`
- `filteredLogins.length !== savedLogins.length`
- `healthIssueKind`
- `filterIdentityId \|\| filterEmail \|\| searchQuery \|\| healthIssueKind`
- `savedLogins.length === 0`
- `filteredLogins.length === 0`
- `groupIdx === 0 && loginIdx === 0 && !dragHintDismissed`
- `login.timestamp`
- `signupStatus === 'verified'`
- `signupStatus === 'failed'`
- `signupStatus === 'undetected'`
- `signupStatus === 'submitted'`
- `login.emailVerificationStatus === 'confirmed'`
- `login.emailVerificationStatus === 'pending'`
- `login.identityId`
- `identity`
- `issues.length > 0`
- `isExpanded`
- `login.email`
- `login.filledFields && login.filledFields.length`
- `login.name`
- `login.email`
- `login.phone`
- `login.password`
- `login.passwordNeedsReentry`
- `login.totpSecret \|\| login.otp`
- `true`
- `countryVal`
- `genderVal`
- `dobVal`
- `pinVal`
- `login.policyUrls?.length`
- `relatedLogin && !isLocked`

Named render regions: `filterControl`.

Copy keys: `savedLoginInfo.biometricVerificationFailed`, `savedLoginInfo.incorrectPassword`, `savedLoginInfo.noSavedLogin`, `savedLoginInfo.vaultLockedOut`, `savedLoginInfo.vaultUnlocked`, `toasts.dataExportedSuccessfully`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-3A78E89E

### SitesView

Source: `src/ui/views/autofill/SitesView.svelte`.

Static markup parents: [AutofillView](#cmp-1b263ec0).

Resolved child components: [ButtonGroup](#cmp-44d2843d), [EmptyState](#cmp-cc5f8b2a), [SearchFilterHeader](#cmp-7847dfff), [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

| Property            | Contract                                       | Default / initializer            | Evidence line |
| ------------------- | ---------------------------------------------- | -------------------------------- | ------------- |
| `savedLogins`       | Optional: `CredentialsHistoryItem[]`           | `[] as CredentialsHistoryItem[]` | 37            |
| `identities`        | Optional: `Identity[]`                         | `[] as Identity[]`               | 38            |
| `allAddresses`      | Optional: `Address[]`                          | `[] as Address[]`                | 39            |
| `onOpenCredentials` | Optional: `(domain: string) => void`           | `(_domain: string) => {}`        | 40            |
| `onOpenInbox`       | Optional: `(address: string) => Promise<void>` | `async (_address: string) => {}` | 41            |
| `focusSearchSignal` | Optional: `number`                             | `0`                              | 42            |
| `initialDomain`     | Optional: `string`                             | `''`                             | 43            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `loadError`
- `siteRows.length === 0 && !searchQuery.trim()`
- `siteRows.length === 0`
- `selectedDomain === site.domain`
- `emailRejections[site.domain]`
- `site.emails.length`
- `address && address.accountStatus !== 'deleted'`
- `site.identities.length`
- `site.rules.length`
- `site.webmcp`
- `site.hasMemory`
- `site.logins.length`

Copy keys: `common.copied`, `inbox.copyFailed`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-FD4C8A2A

### MailView

Source: `src/ui/views/mailbox/MailView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [CopyButton](#cmp-6ddb99d8), [EmailBody](#cmp-ba8bf0dd), [EmptyState](#cmp-cc5f8b2a), [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f), [Btn](#cmp-52a3d2b4), [FaviconImage](#cmp-4d9bfe47), [IconButton](#cmp-9394f6d2).

| Property            | Contract                                                                              | Default / initializer   | Evidence line |
| ------------------- | ------------------------------------------------------------------------------------- | ----------------------- | ------------- |
| `onBack`            | Optional: `() => void`                                                                | `() => {}`              | 59            |
| `selectedThread`    | Optional: `Email[]`                                                                   | `[]`                    | 60            |
| `onMarkUnread`      | Optional: `() => void`                                                                | `() => {}`              | 61            |
| `onArchive`         | Optional: `() => void`                                                                | `() => {}`              | 62            |
| `onDelete`          | Optional: `() => void`                                                                | `() => {}`              | 63            |
| `hasPrev`           | Optional: `boolean`                                                                   | `false`                 | 64            |
| `hasNext`           | Optional: `boolean`                                                                   | `false`                 | 65            |
| `onPrev`            | Optional: `() => void`                                                                | `() => {}`              | 66            |
| `onNext`            | Optional: `() => void`                                                                | `() => {}`              | 67            |
| `onCreateRule`      | Optional: `(from?: string) => void`                                                   | `(_from = '') => {}`    | 68            |
| `mailboxAddress`    | Optional: `string`                                                                    | `''`                    | 69            |
| `messageScrollKey`  | Optional: `string`                                                                    | `''`                    | 70            |
| `scrollTop`         | Optional: `number`                                                                    | `0`                     | 71            |
| `onScrollTopChange` | Optional: `(key: string, scrollTop: number) => void`                                  | `() => {}`              | 72            |
| `showToolbarLabels` | Optional: `boolean`                                                                   | `false`                 | 74            |
| `context`           | Optional: `'popup' \| 'sidepanel' \| 'app'`                                           | `'app'`                 | 75            |
| `showToast`         | Optional: `(msg: string, type?: 'error' \| 'success' \| 'warning' \| 'info') => void` | `(_msg: string) => {}`  | 76            |
| `onSearchText`      | Optional: `(text: string) => void`                                                    | `(_text: string) => {}` | 77            |
| `onManageLabels`    | Optional: `() => void`                                                                | `() => {}`              | 78            |

DOM event attributes: `onclick`, `oncontextmenu`, `ondblclick`, `oninput`, `onkeydown`, `onscroll`, `ontouchend`.

Conditional rendering predicates (evaluate in owning component state):

- `currentMessage`
- `currentMessage.isOtp && currentMessage.otp`
- `currentMessageLinkDomains.length > 0`
- `currentMessageLinkDomains.length > 3`
- `bestMagicLink`
- `currentMessage.local_only \|\| (currentMessage.messageExpiresAt && currentMessage.messageExpiresAt <= Date.now())`
- `isThread`
- `selectedThread.length > 0`
- `isThread`
- `idx > 0 && (msg.local_only \|\| (msg.messageExpiresAt && msg.messageExpiresAt <= Date.now()))`
- `isThread`
- `shouldShowLoadImagesChip(msg)`
- `Array.isArray(msg.attachments) && msg.attachments.length > 0`
- `safeDownloadHref(att.downloadUrl)`
- `linksById[msg.id] && linksById[msg.id].length > 0`
- `isThread`
- `msgLabels.length`
- `(currentMessage?.isOtp && currentMessage.otp) \|\| bestMagicLink`
- `verificationExpanded`
- `currentMessage?.isOtp && currentMessage.otp`
- `currentMessage.from`
- `bestMagicLink`
- `showToolbarLabels`
- `showToolbarLabels`
- `showToolbarLabels`
- `showToolbarLabels`
- `showToolbarLabels`
- `showToolbarLabels`
- `showToolbarLabels`
- `linksDialogMessage && linksDialogLinks.length > 0`
- `labelDialogOpen`
- `allEmailLabels.length > 0`
- `dialogNewLabels.length > 0`
- `downloadDialogOpen`
- `selectionPopupPos && selectedText`

Named render regions: `headerActions`, `headerActions`, `footer`.

Copy keys: `common.unknown`, `inbox.emailActions.forwardDateLabel`, `inbox.emailActions.forwardFromLabel`, `inbox.emailActions.forwardHeader`, `inbox.emailActions.forwardNoContent`, `inbox.emailActions.forwardSubjectLabel`, `inbox.emailActions.forwardSubjectPrefix`, `inbox.socialMediaLinks`, `inbox.websiteLinks`, `notifications.noSubject`, `notifications.unknownSender`, `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-D922DBA9

### MailboxView

Source: `src/ui/views/mailbox/MailboxView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [AddressSelectorBar](#cmp-ac48c7b4), [AttachmentLibraryDialog](#cmp-5e2e507d), [TagDialog](#cmp-2a02e3e8), [FilterList](#cmp-4a792de8), [ResponsiveMailboxTags](#cmp-849f260d), [VerificationHistory](#cmp-317d6235), [ButtonGroup](#cmp-44d2843d), [EmptyState](#cmp-cc5f8b2a), [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013), [AutoRenewToggle](#cmp-433ebfc2), [Avatar](#cmp-6476320f), [Dropdown](#cmp-92db346b), [FaviconImage](#cmp-4d9bfe47), [Skeleton](#cmp-e858aedf).

| Property                   | Contract                                        | Default / initializer                                                                                                                                                                                                                                         | Evidence line |
| -------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `context`                  | Type from named/inherited contract or inference | `'popup'`                                                                                                                                                                                                                                                     | 517           |
| `selectedEmail`            | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 518           |
| `displayedEmail`           | Type from named/inherited contract or inference | `$bindable('')`                                                                                                                                                                                                                                               | 519           |
| `accounts`                 | Type from named/inherited contract or inference | `[]`                                                                                                                                                                                                                                                          | 520           |
| `allAddresses`             | Type from named/inherited contract or inference | `[]`                                                                                                                                                                                                                                                          | 521           |
| `loading`                  | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 522           |
| `searchQuery`              | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 523           |
| `sortBy`                   | Type from named/inherited contract or inference | `'newest'`                                                                                                                                                                                                                                                    | 524           |
| `otpOnly`                  | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 525           |
| `unreadOnly`               | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 526           |
| `hasAttachment`            | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 527           |
| `senderDomain`             | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 528           |
| `senderEmail`              | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 529           |
| `recipient`                | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 530           |
| `subject`                  | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 531           |
| `notSenderDomain`          | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 532           |
| `notSenderEmail`           | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 533           |
| `notRecipient`             | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 534           |
| `notSubject`               | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 535           |
| `selectedSenders`          | Type from named/inherited contract or inference | `[] as string[]`                                                                                                                                                                                                                                              | 536           |
| `dateFrom`                 | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 537           |
| `dateTo`                   | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 538           |
| `notificationsEnabled`     | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 539           |
| `activeThreadMessageId`    | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 540           |
| `activeThreadInbox`        | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 541           |
| `filteredEmails`           | Type from named/inherited contract or inference | `[]`                                                                                                                                                                                                                                                          | 542           |
| `emails`                   | Type from named/inherited contract or inference | `[]`                                                                                                                                                                                                                                                          | 543           |
| `emailListTab`             | Type from named/inherited contract or inference | `$bindable('inbox' as EmailListTab)`                                                                                                                                                                                                                          | 545           |
| `activeLabelFilter`        | Type from named/inherited contract or inference | `$bindable(null as string \| null)`                                                                                                                                                                                                                           | 546           |
| `hideListTabsUnlessSearch` | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 548           |
| `allStoredEmails`          | Type from named/inherited contract or inference | `{} as Record<string, Email[]>`                                                                                                                                                                                                                               | 550           |
| `latestOtp`                | Type from named/inherited contract or inference | `'------'`                                                                                                                                                                                                                                                    | 551           |
| `latestOtpSender`          | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 552           |
| `latestOtpSenderName`      | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 553           |
| `otpContext`               | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 554           |
| `formDetected`             | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 555           |
| `providerFailoverHint`     | Type from named/inherited contract or inference | `null as null \| {     show: boolean;     otherProvidersOk: boolean;     nextRetryAt: number;     failCount: number;   }`                                                                                                                                     | 556           |
| `savedSearchFilters`       | Type from named/inherited contract or inference | `[]`                                                                                                                                                                                                                                                          | 562           |
| `savedLogins`              | Type from named/inherited contract or inference | `[] as import('@/utils/types.js').CredentialsHistoryItem[]`                                                                                                                                                                                                   | 563           |
| `onSelectAddress`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 564           |
| `onCopyEmail`              | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 565           |
| `onOpenQrDialog`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 566           |
| `onCreateAddress`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 567           |
| `onAutofillForm`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 568           |
| `onCreateIdentity`         | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 569           |
| `onRefreshMailbox`         | Type from named/inherited contract or inference | `async () => {}`                                                                                                                                                                                                                                              | 570           |
| `onToggleNotifications`    | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 571           |
| `onRefillSavedLogin`       | Type from named/inherited contract or inference | `(_login: import('@/utils/types.js').CredentialsHistoryItem) => {}`                                                                                                                                                                                           | 572           |
| `onSaveFilterQuick`        | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 573           |
| `onOpenMagicLink`          | Type from named/inherited contract or inference | `(_url: string) => {}`                                                                                                                                                                                                                                        | 574           |
| `onArchiveAddress`         | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 575           |
| `onUnarchiveAddress`       | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 576           |
| `onRemoveAddress`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 577           |
| `onRestoreAddress`         | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 578           |
| `onReloadAddresses`        | Type from named/inherited contract or inference | `async () => {}`                                                                                                                                                                                                                                              | 579           |
| `onEditAddress`            | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 580           |
| `onToggleAutoExtend`       | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 581           |
| `onExtendAddress`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 582           |
| `onOpenMessageDetail`      | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 583           |
| `onClearFilters`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 584           |
| `onCopyOtpFromMessage`     | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 585           |
| `onOpenArchivedEmails`     | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 586           |
| `onOpenExpiredEmails`      | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 587           |
| `onSearchChange`           | Type from named/inherited contract or inference | `(_v: string) => {}`                                                                                                                                                                                                                                          | 588           |
| `onSortChange`             | Type from named/inherited contract or inference | `(_v: string) => {}`                                                                                                                                                                                                                                          | 589           |
| `onOtpOnlyChange`          | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 590           |
| `onUnreadOnlyChange`       | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 591           |
| `onHasAttachmentChange`    | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 592           |
| `onSenderDomainChange`     | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 593           |
| `onSelectedSendersChange`  | Type from named/inherited contract or inference | `(_v: string[]) => {}`                                                                                                                                                                                                                                        | 594           |
| `onDateFromChange`         | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 595           |
| `onDateToChange`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 596           |
| `onSaveFilter`             | Type from named/inherited contract or inference | `(     _name: string,     _searchQuery: string,     _hasOTP: boolean,     _hasAttachment: boolean,     _senderDomain: string,     _dateFrom: string,     _dateTo: string,     _selectedSenders: string[],     _sortBy: string,     _recipient: string,     …` | 597           |
| `onLoadFilter`             | Type from named/inherited contract or inference | `(_filter: SavedSearchFilter) => {}`                                                                                                                                                                                                                          | 611           |
| `onRenameFilter`           | Type from named/inherited contract or inference | `(_id: string, _name: string) => {}`                                                                                                                                                                                                                          | 612           |
| `onDeleteFilter`           | Type from named/inherited contract or inference | `(_id: string) => {}`                                                                                                                                                                                                                                         | 613           |
| `onNavigateToManage`       | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 614           |
| `onManageTags`             | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 615           |
| `onManageLabels`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 616           |
| `onArchiveEmails`          | Type from named/inherited contract or inference | `(_emails: Email[]) => {}`                                                                                                                                                                                                                                    | 617           |
| `onDeleteEmails`           | Type from named/inherited contract or inference | `(_emails: Email[]) => {}`                                                                                                                                                                                                                                    | 618           |
| `onRestoreEmails`          | Type from named/inherited contract or inference | `(_emails: Email[]) => {}`                                                                                                                                                                                                                                    | 619           |
| `autoRenew`                | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 620           |
| `onToggleAutoRenew`        | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 621           |
| `defaultDomain`            | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 622           |
| `dropdownOpen`             | Type from named/inherited contract or inference | `undefined`                                                                                                                                                                                                                                                   | 623           |
| `openSection`              | Type from named/inherited contract or inference | `undefined`                                                                                                                                                                                                                                                   | 624           |
| `onDropdownOpenChange`     | Type from named/inherited contract or inference | `(_open: boolean) => {}`                                                                                                                                                                                                                                      | 625           |
| `showToast`                | Type from named/inherited contract or inference | `(     _message: string \| { message: string },     _type?: string,     _undo?: (() => void \| Promise<void>) \| null   ) => {}`                                                                                                                              | 626           |
| `showConfirm`              | Type from named/inherited contract or inference | `(     _message: string,     _onConfirm: () => void,     _options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => {}`                                                                                                                         | 631           |
| `emailPreviewMode`         | Type from named/inherited contract or inference | `'tooltip' as EmailPreviewMode`                                                                                                                                                                                                                               | 636           |
| `highlightedEmailId`       | Type from named/inherited contract or inference | `''`                                                                                                                                                                                                                                                          | 637           |
| `gesturesEnabled`          | Type from named/inherited contract or inference | `true`                                                                                                                                                                                                                                                        | 638           |
| `scrollChromeHidden`       | Type from named/inherited contract or inference | `false`                                                                                                                                                                                                                                                       | 639           |
| `onScrollDirection`        | Type from named/inherited contract or inference | `(_dir: 'up' \| 'down', _atTop = false) => {}`                                                                                                                                                                                                                | 640           |
| `loadMoreEmails`           | Type from named/inherited contract or inference | `() => {}`                                                                                                                                                                                                                                                    | 641           |
| `onCreateRuleFromEmail`    | Type from named/inherited contract or inference | `(_from = '') => {}`                                                                                                                                                                                                                                          | 642           |

Named property contract: `FilterQueryProps & {   context?: 'popup' \| 'sidepanel' \| 'app';   selectedEmail?: string;   displayedEmail?: string;   dropdownOpen?: boolean;   accounts?: Address[];   allAddresses?: Address[];   loading?: boolean;   activeThreadMessageId?: string;   activeThreadInbox?: string;   filteredEmails?: Email[];   emailListTab?: EmailListTab;   activeLabelFilter?: string \| null;   hideListTabsUnlessSearch?: boolean;   allStoredEmails?: Record<string, Email[]>;   latestOtp?: string;   latestOtpSender?: string;   latestOtpSenderName?: string;   otpContext?: string;   formDetected?: boolean;   providerFailoverHint?: null \| {     show: boolean;     otherProvidersOk: boolean;     nextRetryAt: number;     failCount: number;   };   savedLogins?: import('@/utils/types.js').CredentialsHistoryItem[];   onSelectAddress?: (email: string) => void \| Promise<void>;   onCopyEmail?: () => void;   onOpenQrDialog?: () => void;   onCreateAddress?: (provider?: string, instanceId?: string) => void;   onAutofillForm?: () => void;   onCreateIdentity?: () => void;   onRefreshMailbox?: (addressId?: string) => Promise<void>;   onRefillSavedLogin?: (login: import('@/utils/types.js').CredentialsHistoryItem) => void;   onSaveFilterQuick?: () => void;   onOpenMagicLink?: (url: string, address?: string) => void;   onArchiveAddress?: (account: Address) => void;   onUnarchiveAddress?: (account: Address) => void;   onRemoveAddress?: (address: string) => void;   onRestoreAddress?: (address: string) => void;   onReloadAddresses?: (skipEmailSelection?: boolean) => Promise<void>;   onEditAddress?: (account: Address) => void;   onToggleAutoExtend?: (account: Address) => void \| Promise<void>;   onExtendAddress?: (account: Address) => void \| Promise<void>;   onOpenMessageDetail?: (thread: Email[]) => void;   onSearchText?: (query: string) => void;   onCopyOtpFromMessage?: (otp: string) => void;   onOpenArchivedEmails?: () => void;   onOpenExpiredEmails?: () => void;   showToast?: ToastFn;   showConfirm?: (     message: string,     onConfirm: () => void,     options?: import('@/utils/ui/shared-ui.js').ConfirmDialogOptions   ) => void;   onNavigateToManage?: () => void \| Promise<void>;   onManageTags?: () => void;   onManageLabels?: () => void;   onArchiveEmails?: (emails: Email[]) => void \| Promise<void>;   onDeleteEmails?: (emails: Email[]) => void \| Promise<void>;   onRestoreEmails?: (emails: Email[]) => void \| Promise<void>;   autoRenew?: boolean;   onToggleAutoRenew?: () => void;   defaultDomain?: string;   openSection?: 'active' \| 'archived' \| 'expired' \| null;   onDropdownOpenChange?: (open: boolean) => void;   emailPreviewMode?: EmailPreviewMode;   highlightedEmailId?: string;   gesturesEnabled?: boolean;   /** Shared bottom chrome state; strips hide while the list is actively scrolling. */   scrollChromeHidden?: boolean;   onScrollDirection?: (dir: 'up' \| 'down', atTop?: boolean) => void;   loadMoreEmails?: () => void;   /** Right-click “Create rule from this email” - receives the email's sender. */   onCreateRuleFromEmail?: (from?: string) => void; }`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onchange`, `onclick`, `oncontextmenu`, `ondragover`, `ondragstart`, `ondrop`, `oninput`, `onkeydown`, `onmousedown`, `onmouseenter`, `onmouseleave`, `onmousemove`, `onmouseup`, `onpointerdown`, `onscroll`, `ontouchend`, `ontouchmove`, `ontouchstart`.

Conditional rendering predicates (evaluate in owning component state):

- `!searchBarFocused && !selectionActive && (!actionRowCollapsed \|\| accountSelectorHovered \|\| actionRowHovered)`
- `currentAddress`
- `currentAddress.accountStatus === 'archived'`
- `currentAddress.accountStatus === 'deleted'`
- `currentAddress && !searchBarFocused && !selectionActive && (!actionRowCollapsed \|\| accountSelectorHovered \|\| actionRowHovered)`
- `supportsAutoRenew && currentAddress.accountStatus !== 'deleted'`
- `!searchBarFocused && !selectionActive && (!actionRowCollapsed \|\| accountSelectorHovered \|\| actionRowHovered)`
- `hideHintDialogOpen`
- `viewDropdownOpen`
- `viewShowSubOpen`
- `pageSize === n`
- `viewSortSubOpen`
- `!hideListTabsUnlessSearch \|\| !!(searchQuery && searchQuery.trim())`
- `true`
- `tabCounts.storedLocally > 0`
- `overflowLabels.length > 0`
- `labelOverflowOpen`
- `activeLabelFilter`
- `crossMailboxSearchActive`
- `group.isCurrent`
- `!group.collapsed`
- `group.emails.length === 0`
- `group.emails.length > visibleCount`
- `pullDistance > 0 \|\| pullRefreshing`
- `ready && !pullRefreshing`
- `showExpiredMailboxHealth \|\| currentAddress?.mailboxRefreshFailure`
- `showExpiredMailboxHealth`
- `refreshFailure?.kind === 'network'`
- `refreshFailure?.kind === 'provider'`
- `!showExpiredMailboxHealth`
- `loading && displayedEmails.length === 0`
- `displayedEmails.length === 0`
- `noResultsRecovery`
- `isVirtualized && virtualWindow.paddingBefore > 0`
- `row.kind === 'offlineGap'`
- `threadGrouping`
- `thread && thread.emails.length > 1`
- `expandedThreadIds.has(thread.id)`
- `swipingEmail === mail && swipeDirection`
- `isRestoreTab`
- `isDeleteSwipe`
- `mail.from`
- `showFavicons`
- `true`
- `bodyPreview \|\| showLocalPill`
- `bodyPreview`
- `showLocalPill`
- `hasBadgeRow`
- `showOtpPill`
- `showAttachmentPill`
- `showMagicPill`
- `overflowLabels.length > 0`
- `rowLabelMenuId === mail.id`
- `isVirtualized && virtualWindow.paddingAfter > 0`
- `!isVirtualized && renderLimit < displayedEmails.length`
- `!isVirtualized && displayedEmailCount < tabFilteredEmails.length`
- `marqueeActive && marqueeRect`
- `hasCollapsibleStrips`
- `frontStrip === 'suggestion' && lifecycleDockVisible`
- `!mergeHighValueIntoRenewal`
- `hint.kind === 'renew_high_value'`
- `hint.kind === 'archive_idle'`
- `hint.kind === 'create_fresh_for_risk'`
- `frontStrip === 'filter' && hasActiveListFilters && showFilterAppliedStrip`
- `!filterQuickSaved`
- `frontStrip === 'savedLogin' && matchingSavedLogin && showSavedLoginStrip && currentDomain`
- `frontStrip === 'autofill' && formDetected && showAutofillStrip && !preferHideAutofillStrip`
- `currentDomain`
- `frontStrip === 'siteAccess' && currentDomain`
- `frontStrip === 'verification' && hasVerificationContent && !preferHideVerificationStrip`
- `selectedVerification`
- `selectedVerification`
- `selectedVerification.kind === 'otp'`
- `selectedVerification`
- `selectedVerification.expiresAt <= stripClockTick`
- `selectedVerification.status === 'earlier'`
- `verificationExpanded`
- `frontStrip === 'renewal' && renewalDockVisible`
- `!renewalStripCollapsed`
- `providerFailoverHint?.show && currentAddress?.autoExtend`
- `lifecycleHints[0]?.kind === 'renew_high_value' && lifecycleHints[0]?.addressId === currentAddress?.id`
- `isRenewing`
- `providerFailoverHint?.show && currentAddress?.autoExtend`
- `providerFailoverHint?.show && providerFailoverHint.otherProvidersOk`
- `hoveredEmail && emailPreviewMode === 'tooltip'`
- `hoveredEmail.isOtp`
- `hoverPreview !== null`
- `emailLabelDialogOpen`
- `allEmailLabels.length > 0`
- `dialogNewLabels.length > 0`
- `contextMenuOpen && contextMenuEmail`
- `attachmentLibraryOpen`

Named render regions: `layoutMenu`, `headerActions`, `footer`.

Copy keys: `filters.suggestions`, `inbox.autofillAction`, `inbox.confirmClearAllOtps`, `inbox.copyFailed`, `inbox.filtersApplied`, `inbox.otpsCleared`, `inbox.savedLoginRefill`, `inbox.searchFocusNewMailMany`, `inbox.searchFocusNewMailOne`, `inbox.verificationTitle`, `stripDock.renewal`, `stripDock.siteAccess`, `toasts.labelsUndone`, `toasts.labelsUpdateFailed`, `toasts.labelsUpdated`, `toasts.operationFailed`, `toasts.starUpdateFailed`, `toasts.tagSaveFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-D160938E

### AddressAccentColorsView

Source: `src/ui/views/settings/AddressAccentColorsView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [Icon](#cmp-db89c013).

| Property       | Contract               | Default / initializer | Evidence line |
| -------------- | ---------------------- | --------------------- | ------------- |
| `allAddresses` | Optional: `Address[]`  | `[]`                  | 14            |
| `onBack`       | Optional: `() => void` | `undefined`           | 14            |

DOM event attributes: `onchange`, `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `onBack`

Copy keys: `toasts.operationFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-B493D8F7

### ConstantsSettingsView

Source: `src/ui/views/settings/ConstantsSettingsView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [ConfirmDialog](#cmp-fdcfe9ef), [EmptyState](#cmp-cc5f8b2a), [SearchFilterHeader](#cmp-7847dfff), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f).

| Property | Contract               | Default / initializer | Evidence line |
| -------- | ---------------------- | --------------------- | ------------- |
| `onBack` | Optional: `() => void` | `() => {}`            | 22            |

DOM event attributes: `onchange`, `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `isOverridden`
- `isBoolean`
- `filteredKeys.length === 0`

Copy keys: `settings.constantsInvalidNumber`, `settings.constantsMin1`, `settings.constantsMin50`, `settings.constantsNoNegative`, `settings.constantsResetAllDone`, `settings.constantsResetDone`, `settings.constantsUpdated`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-F2ACC649

### DiagnosticsView

Source: `src/ui/views/settings/DiagnosticsView.svelte`.

Static markup parents: None resolved in this index; entrypoint, lazy/snippet consumer, or potentially unreferenced component requires routing review.

Resolved child components: [Icon](#cmp-db89c013), [Btn](#cmp-52a3d2b4).

No destructured public properties were found. This is a structural result, not an inferred empty runtime API.

DOM event attributes: `onclick`, `onend`, `onerror`, `onresult`.

Conditional rendering predicates (evaluate in owning component state):

- `browserDetails?.chromiumVersion`
- `api.permissionGranted === false`
- `webMcpCheckStatus !== 'idle'`
- `PERF_ENABLED`
- `perfLoadError`
- `perfRows.length === 0`
- `coalescerRows.length === 0`
- `msgCountRows.length === 0`
- `msgCountPage`
- `testNotifyResult`
- `notificationsBlocked`
- `voiceResult`
- `!voiceSupported`
- `c.id === 'content' && siteAccess`
- `siteAccess.origin`
- `['permissionMissing', 'denied', 'requestFailed', 'requesting'].includes(siteAccess.status)`
- `['reload', 'reloadFailed', 'reloading'].includes(siteAccess.status)`
- `lastRun`

Copy keys: `common.no`, `common.yes`, `diagnostics.apiAvailable`, `diagnostics.apiChecking`, `diagnostics.apiImpacts.activeTab`, `diagnostics.apiImpacts.background`, `diagnostics.apiImpacts.contextMenu`, `diagnostics.apiImpacts.keyboardShortcuts`, `diagnostics.apiImpacts.notificationSound`, `diagnostics.apiImpacts.notifications`, `diagnostics.apiImpacts.pageScripts`, `diagnostics.apiImpacts.permissionChecks`, `diagnostics.apiImpacts.requestRules`, `diagnostics.apiImpacts.savedData`, `diagnostics.apiImpacts.scheduledTasks`, `diagnostics.apiImpacts.sessionData`, `diagnostics.apiImpacts.toolbarBadge`, `diagnostics.apiOptionalUnavailable`, `diagnostics.apiPermissionCheckFailed`, `diagnostics.apiPermissionMissing`, `diagnostics.apiRequiredUnavailable`, `diagnostics.checks.contentScripts`, `diagnostics.checks.errors`, `diagnostics.checks.hostPermissions`, `diagnostics.checks.hover`, `diagnostics.checks.messaging`, `diagnostics.checks.mutex`, `diagnostics.checks.network`, `diagnostics.checks.permissions`, `diagnostics.checks.serviceWorker`, `diagnostics.checks.storage`, `diagnostics.details.contentFail`, `diagnostics.details.contentOk`, `diagnostics.details.errorsNone`, `diagnostics.details.errorsNoneLoggingOn`, `diagnostics.details.errorsRecorded`, `diagnostics.details.hoverFine`, `diagnostics.details.hoverLimited`, `diagnostics.details.hoverNone`, `diagnostics.details.hoverNoneTouch`, `diagnostics.details.messagingFail`, `diagnostics.details.messagingOk`, `diagnostics.details.mutexFail`, `diagnostics.details.mutexFallbackOk`, `diagnostics.details.mutexWebLocksOk`, `diagnostics.details.networkOk`, `diagnostics.details.noHosts`, `diagnostics.details.noHttpTab`, `diagnostics.details.storageOk`, `diagnostics.details.storageSessionWarn`, `diagnostics.details.swFail`, `diagnostics.details.swOk`, `diagnostics.navStage.compact`, `diagnostics.navStage.plusOrganize`, `diagnostics.navStage.seven`, `diagnostics.navStage.six`, `diagnostics.perf.contextContent`, `diagnostics.perf.contextSw`, `diagnostics.perf.point`, `diagnostics.perf.span`, `diagnostics.siteAccessChecking`, `diagnostics.siteAccessConnected`, `diagnostics.siteAccessDenied`, `diagnostics.siteAccessFileUrl`, `diagnostics.siteAccessMissing`, `diagnostics.siteAccessReload`, `diagnostics.siteAccessReloadFailed`, `diagnostics.siteAccessReloading`, `diagnostics.siteAccessRequestFailed`, `diagnostics.siteAccessRequesting`, `diagnostics.siteAccessRestricted`, `diagnostics.status.fail`, `diagnostics.status.ok`, `diagnostics.status.pending`, `diagnostics.status.warn`, `diagnostics.testNotificationBlocked`, `diagnostics.testNotificationBody`, `diagnostics.testNotificationFail`, `diagnostics.testNotificationOk`, `diagnostics.testNotificationSettingsManual`, `diagnostics.testNotificationTitle`, `diagnostics.voiceFail`, `diagnostics.voiceHeard`, `diagnostics.voiceListening`, `diagnostics.voiceUnsupported`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-05937C2D

### HtmlRenderingSettingsView

Source: `src/ui/views/settings/HtmlRenderingSettingsView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [Icon](#cmp-db89c013), [Skeleton](#cmp-e858aedf).

| Property    | Contract                          | Default / initializer          | Evidence line |
| ----------- | --------------------------------- | ------------------------------ | ------------- |
| `onBack`    | Optional: `() => void`            | `Not specified in destructure` | 22            |
| `showToast` | Optional: `(msg: string) => void` | `Not specified in destructure` | 22            |

Named property contract: `Props`; declarative fields are in [type contracts](evidence/type-contracts.json).

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `onBack`
- `loading`

Copy keys: `common.resetToDefaults`, `common.saved`, `toasts.settingsSaveFailed`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-D9A97D28

### KeyboardShortcutsView

Source: `src/ui/views/settings/KeyboardShortcutsView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [ConfirmDialog](#cmp-fdcfe9ef), [Icon](#cmp-db89c013), [Badge](#cmp-7c77467f).

| Property           | Contract                                 | Default / initializer | Evidence line |
| ------------------ | ---------------------------------------- | --------------------- | ------------- |
| `onBack`           | Optional: `() => void`                   | `() => {}`            | 19            |
| `keybindings`      | Optional: `Keybindings`                  | `DEFAULT_KEYBINDINGS` | 20            |
| `onSetKeybindings` | Optional: `(value: Keybindings) => void` | `undefined`           | 21            |
| `onSaveSettings`   | Optional: `() => void`                   | `() => {}`            | 22            |
| `onNavigateTo`     | Optional: `(view: View) => void`         | `undefined`           | 23            |

DOM event attributes: `onblur`, `onclick`, `onkeydown`.

Conditional rendering predicates (evaluate in owning component state):

- `hasCustomized`
- `!isDefault`
- `recorderState.editingKeybinding === action && recorderState.recordingKeybinding`
- `!isDefault`
- `recorderState.editingKeybinding === action && (recorderState.recordingError \|\| recorderState.conflict?.attempted === action)`

Copy keys: `keyboardShortcuts.resetAll`, `keyboardShortcuts.resetAllConfirmMessage`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-EF534827

### MailProviderView

Source: `src/ui/views/settings/MailProviderView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [ToastContainer](#cmp-9f89753f), [ModalDialog](#cmp-27ddf4b4), [Icon](#cmp-db89c013).

| Property                      | Contract                                        | Default / initializer                                       | Evidence line |
| ----------------------------- | ----------------------------------------------- | ----------------------------------------------------------- | ------------- |
| `onBack`                      | Optional: `() => void`                          | `() => {}`                                                  | 45            |
| `selectedProvider`            | Optional: `string`                              | `''`                                                        | 46            |
| `autoRenew`                   | Optional: `boolean`                             | `false`                                                     | 47            |
| `notificationsEnabled`        | Optional: `boolean`                             | `false`                                                     | 48            |
| `soundEnabled`                | Optional: `boolean`                             | `false`                                                     | 49            |
| `expiryWarningThreshold`      | Optional: `number`                              | `60 * 60 * 1000`                                            | 50            |
| `autoRefreshInterval`         | Optional: `number`                              | `30000`                                                     | 51            |
| `emailPreviewMode`            | Optional: `EmailPreviewMode`                    | `'tooltip' as EmailPreviewMode`                             | 52            |
| `providerInstances`           | Optional: `ProviderInstance[]`                  | `[] as ProviderInstance[]`                                  | 53            |
| `selectedProviderInstance`    | Optional: `string \| null`                      | `null as string \| null`                                    | 54            |
| `defaultDomain`               | Optional: `string`                              | `''`                                                        | 55            |
| `allAddresses`                | Optional: `Address[]`                           | `[] as Address[]`                                           | 56            |
| `onProviderChange`            | Optional: `(p: string) => void`                 | `(_p: string) => {}`                                        | 57            |
| `onSetAutoRenew`              | Optional: `(v: boolean) => void`                | `undefined as ((v: boolean) => void) \| undefined`          | 58            |
| `onSetNotificationsEnabled`   | Optional: `(v: boolean) => void`                | `undefined as ((v: boolean) => void) \| undefined`          | 59            |
| `onSetSoundEnabled`           | Optional: `(v: boolean) => void`                | `undefined as ((v: boolean) => void) \| undefined`          | 60            |
| `onSetExpiryWarningThreshold` | Optional: `(v: number) => void`                 | `undefined as ((v: number) => void) \| undefined`           | 61            |
| `onSetAutoRefreshInterval`    | Optional: `(v: number) => void`                 | `undefined as ((v: number) => void) \| undefined`           | 62            |
| `onSetEmailPreviewMode`       | Optional: `(v: EmailPreviewMode) => void`       | `undefined as ((v: EmailPreviewMode) => void) \| undefined` | 63            |
| `onSetProviderInstance`       | Optional: `(id: string) => void`                | `(_id: string) => {}`                                       | 64            |
| `onAddCustomInstance`         | Optional: `(name: string, url: string) => void` | `(_name: string, _url: string) => {}`                       | 65            |
| `onLoadProviderInstances`     | Optional: `() => void \| Promise<void>`         | `async () => {}`                                            | 66            |
| `onSetDefaultDomain`          | Optional: `(v: string) => void`                 | `undefined as ((v: string) => void) \| undefined`           | 67            |
| `onSaveSettings`              | Optional: `() => void`                          | `() => {}`                                                  | 68            |
| `onNavigateTo`                | Optional: `(view: View) => void`                | `undefined`                                                 | 69            |

DOM event attributes: `onchange`, `onclick`, `oninput`.

Conditional rendering predicates (evaluate in owning component state):

- `provider.id === selectedProvider`
- `loadProviderConfig(selectedProvider).multiInstance?.enabled`
- `instancePing !== undefined && instancePing !== null`
- `!showCustomInstanceForm`
- `loadProviderConfig(selectedProvider).multiDomain?.enabled`
- `multiDomainActive.length > 0`
- `lastFailover`
- `lastInstanceFailover`
- `h.lastFailureAt`
- `!hasData`
- `lat`
- `createRate`
- `fetchRate`
- `providerHealth === null`
- `jsonEditorOpen`
- `jsonEditorError`
- `jsonEditorStatus`
- `domainSwitchDialog`
- `pendingDomain`
- `domainSwitchScope === 'new'`
- `pendingDomain`
- `domainSwitchScope === 'existing'`
- `domainSwitchScope === 'existing'`
- `domainSwitchAll`
- `!domainSwitchAll`
- `!domainSwitchAll`

Named render regions: `footer`, `footer`.

Copy keys: `mailProvider.minOneInstance`, `ping.timeout`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-1F8D5CFF

### NavbarOrderSettingsView

Source: `src/ui/views/settings/NavbarOrderSettingsView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [SubpageShell](#cmp-a5cf8d61), [Icon](#cmp-db89c013).

| Property    | Contract                          | Default / initializer  | Evidence line |
| ----------- | --------------------------------- | ---------------------- | ------------- |
| `onBack`    | Optional: `() => void`            | `() => {}`             | 20            |
| `showToast` | Optional: `(msg: string) => void` | `(_msg: string) => {}` | 20            |

DOM event attributes: `onclick`.

Copy keys: `common.reset`, `common.saved`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-935E39E7

### PageZoomSettingsView

Source: `src/ui/views/settings/PageZoomSettingsView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [SettingCard](#cmp-678db146), [Icon](#cmp-db89c013).

| Property            | Contract                                                       | Default / initializer | Evidence line |
| ------------------- | -------------------------------------------------------------- | --------------------- | ------------- |
| `onBack`            | Optional: `() => void`                                         | `() => {}`            | 18            |
| `globalZoomEnabled` | Optional: `boolean`                                            | `false`               | 19            |
| `globalZoomScale`   | Optional: `number`                                             | `1`                   | 20            |
| `pageZoomSettings`  | Optional: `PageZoomSettings`                                   | `{}`                  | 21            |
| `onTogglePageZoom`  | Optional: `(view: View, enabled: boolean) => void`             | `() => {}`            | 22            |
| `onChangePageZoom`  | Optional: `(view: View, direction: PageZoomDirection) => void` | `() => {}`            | 23            |

DOM event attributes: `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `!globalZoomEnabled`

Named render regions: `action`.

## CMP-0CDB8744

### StoragePerformanceView

Source: `src/ui/views/settings/StoragePerformanceView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [Icon](#cmp-db89c013).

| Property                  | Contract                                     | Default / initializer                                          | Evidence line |
| ------------------------- | -------------------------------------------- | -------------------------------------------------------------- | ------------- |
| `onBack`                  | Optional: `() => void`                       | `() => {}`                                                     | 29            |
| `faviconCaching`          | Optional: `'direct' \| 'local'`              | `'direct' as 'direct' \| 'local'`                              | 30            |
| `emailRetentionDays`      | Optional: `number`                           | `30`                                                           | 31            |
| `onSetFaviconCaching`     | Optional: `(v: 'direct' \| 'local') => void` | `undefined as ((v: 'direct' \| 'local') => void) \| undefined` | 32            |
| `onSetEmailRetentionDays` | Optional: `(v: number) => void`              | `undefined as ((v: number) => void) \| undefined`              | 33            |
| `onSaveSettings`          | Optional: `() => void`                       | `() => {}`                                                     | 34            |
| `onClearOldEmails`        | Optional: `() => Promise<void>`              | `async () => {}`                                               | 35            |
| `onNavigateTo`            | Optional: `(view: View) => void`             | `undefined`                                                    | 36            |

DOM event attributes: `onchange`, `onclick`.

Conditional rendering predicates (evaluate in owning component state):

- `storageUsageBytes >= CONSTANTS.STORAGE_CRITICAL_THRESHOLD`
- `!hasUnlimitedStorage && !_isFirefox && storageUsageBytes >= CONSTANTS.STORAGE_WARNING_THRESHOLD`
- `hasUnlimitedStorage`
- `_isFirefox && storageUsageBytes >= CONSTANTS.STORAGE_WARNING_THRESHOLD`
- `overflowAddresses.length > 0`
- `overflowAddresses.length === 0`
- `loadingStorage`
- `storageUsage`
- `storageUsage && !loadingStorage`
- `!perAddress \|\| perAddress.length === 0`
- `row.archived > 0`
- `emailRetentionDays > 0`

Copy keys: `settings.faviconCacheCleared`, `settings.maxArchivedAddressesUpdated`, `settings.restoreAddressFailed`, `settings.restoreAddressSuccess`, `settings.unlimitedStorageDenied`, `settings.unlimitedStorageGranted`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.

## CMP-9439E0B7

### ToolbarSettingsView

Source: `src/ui/views/settings/ToolbarSettingsView.svelte`.

Static markup parents: [SettingsView](#cmp-ff518d12).

Resolved child components: [SubpageShell](#cmp-a5cf8d61), [Icon](#cmp-db89c013).

| Property    | Contract                          | Default / initializer  | Evidence line |
| ----------- | --------------------------------- | ---------------------- | ------------- |
| `onBack`    | Optional: `() => void`            | `() => {}`             | 11            |
| `showToast` | Optional: `(msg: string) => void` | `(_msg: string) => {}` | 11            |

DOM event attributes: None found.

Copy keys: `common.reset`, `common.saved`. Values are supplied in [locale dictionaries](../02-interface/copy/en.json); all eight locale files are included.
