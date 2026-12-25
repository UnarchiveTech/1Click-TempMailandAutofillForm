# Mailbox address selector, drawer and row card

Scope: mailbox selector, its notification-snooze menu, address drawer, nested Set tags and drag confirmations. **IMPLEMENTED** denotes behavior traced through active source. Fresh rendered geometry, browser clipboard outcomes and concurrent-action behavior are **UNVERIFIED** in this documentation task. This document preserves current differences; it does not prescribe a redesign.

Related owners: [Mailbox workspace](Mailbox-Workspace.md), [Address management/detail](Address-Workspace.md), [provider lifecycle](../01-product/Provider-and-Address-Lifecycle.md), [shared controls](Shared-Control-Behavior.md), [navigation](Navigation-and-Layout.md), [feedback](Feedback-and-Tooltips.md). Exact copy is in the [English dictionary](copy/en.json) and seven sibling dictionaries; design declarations are in [Design-Tokens.json](Design-Tokens.json).

Component IDs: CMP-AC48C7B4 AddressSelectorBar; CMP-908BE1F8 AddressSelectorDrawer; CMP-4651EC2A AddressCard. Full prop declarations/default expressions are in the [component inventory](../05-traceability/Component-Inventory.md).

## SELECTOR-001 — Data ownership and activation

The bar receives canonical selectedEmail, allAddresses, a bindable displayedEmail, controlled dropdownOpen, defaultDomain, notificationsEnabled and gesturesEnabled (last two default true). Address matching is case-insensitive; current-address lookup does not trim, while drawer selected-address lookup and card current-address matching do trim. Provider domain cycling changes displayedEmail and a per-provider/per-username index; it does not rename the stored address or migrate mail.

Bar order, in a horizontal row:

1. Flexible rounded capsule: previous address, username, domain, optional +N badge, next address, separator, dropdown chevron.
2. Separate 32 × 32 px notification bell, gap 4 px.

The capsule has low-container surface, fully round shape, a 2.5 px SVG lifecycle ring and a status notch across its top edge. Inner row uses 4 px horizontal and 6 px vertical padding. Email is isolated LTR; username is 14 px medium/truncated, ordinary domain 14 px medium/nonshrinking. Multi-domain chip uses 12 px text, secondary-container fill and 12 px globe. Prev/next boxes are 20 px with 14 px chevrons; dropdown chevron is 16 px.

The bar's outer activation surface is a focusable role=button div, with a localized Copy accessible name even though a single activation opens the drawer. It contains separate prev/next/dropdown and domain controls. The email text is not a second activation handler.

| Input                                  | State change / side effect                                                                                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Single click or Enter/Space on capsule | Cancel existing click timer; after 250 ms, toggle controlled drawer state.                                                                                                                                                             |
| Double click                           | Cancel pending single-click timer; call clipboard purge helper with canonical selectedEmail, not displayedEmail; immediately show copied toast without checking the helper's boolean result. Catch only thrown errors, and log those.  |
| Dropdown chevron click                 | Toggle drawer immediately; stop propagation.                                                                                                                                                                                           |
| Context menu on chevron                | Prevent native menu; open drawer immediately.                                                                                                                                                                                          |
| Previous / next                        | Select preceding/following record of the current lifecycle category in allAddresses order. No wrap. Disable at category ends.                                                                                                          |
| Swipe                                  | If enabled and pointer target is not a button, record start. At pointerup, movement of at least 48 px selects next for leftward LTR swipe / rightward RTL swipe; opposite direction selects previous. Cancellation clears swipe state. |
| Notification bell click                | Invoke parent notification toggle; no local notification preference write.                                                                                                                                                             |
| Notification bell context menu         | Toggle snooze menu and refresh selected-address snooze state.                                                                                                                                                                          |

The +N badge is live-address count minus one, shown only if total live count exceeds one. It is not the number of extra records in the current archived/deleted/expired category.

Mailbox wrapper can collapse the whole selector using maximum-height/opacity/margin/padding transitions. Its primary Copy/QR/Archive/Delete action row is a separate sibling and is hidden during search focus or email selection; it is not part of the bar component. Parent mark-all callbacks queue and flush per-email read-state writes, then toast/reload. Their catch blocks are silent.

Evidence: src/ui/blocks/addresses/AddressSelectorBar.svelte props, currentStatusAddresses, handleSingleClick/DoubleClick, pointer handlers and complete markup; src/ui/views/mailbox/MailboxView.svelte selector wiring and sibling action row.

## SELECTOR-002 — Status precedence and time arithmetic

Canonical lifecycle precedence is deleted → archived → elapsed expiry → active. Time expiry requires a positive expiresAt not later than now; live means neither archived nor deleted nor time-expired. The shared clock emits every second only while subscribed.

Remaining minutes are ceil(max(0, expiresAt−now) / 60,000). Expired minutes are floor(max(0, now−expiresAt) / 60,000). Failure elapsed time uses lastFailureAt; archive elapsed time prefers archivedAt, then lastFailureAt. A future nextRetryAt yields a ceiling-minute retry countdown; otherwise retry time falls back to remaining expiry minutes.

No ring or status notch is rendered for deleted records. For other current records, evaluate these branches in order:

| Condition                                                                                     | Rendered key / content                                                                                                                                                                                                                    |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| renewalInProgressAt is not future and less than 120,000 ms old                                | address.statusExtending if provider renewalLabel is autoExtend, otherwise address.statusRenewing; takes precedence over active/archive captions.                                                                                          |
| Active, finite expiry                                                                         | address.statusLive + middle dot + autoExtendIn or autoRenewIn if renewal capability and account.autoExtend; otherwise expiresIn. Capability here accepts expiry.renewable OR capabilities.supportsRenew, without requiring renewalMethod. |
| Active, no expiry                                                                             | statusLive + middle dot + decorative infinity sign + statusNoExpiry.                                                                                                                                                                      |
| Expired but not archived                                                                      | expiredStatus and elapsed expiry.                                                                                                                                                                                                         |
| Archived, no expiry                                                                           | statusArchivedNoExpiry, before archive-reason branches.                                                                                                                                                                                   |
| auto-renew-failed / auto-extend-failed, failure timestamp, enabled autoExtend and nextRetryAt | Corresponding statusAutoArchivedRenewFailedRetry / ExtendFailedRetry with archive/failure age and retry countdown.                                                                                                                        |
| Manual archive, enabled autoExtend, failure timestamp and nextRetryAt                         | statusManualRenewFailedRetry or statusManualExtendFailedRetry according to provider label.                                                                                                                                                |
| Any remaining archived record with enabled autoExtend                                         | statusArchivedAutoRenewIn / AutoExtendIn with retry countdown.                                                                                                                                                                            |
| Archive reason expired                                                                        | statusAutoArchivedExpiredEnableRenew / EnableExtend if renewable capability AND renewalMethod; otherwise statusAutoArchivedExpired. Age uses original expiry.                                                                             |
| Remaining archive reason auto-renew-failed / auto-extend-failed and failure timestamp         | statusAutoArchivedRenewFailed / ExtendFailed.                                                                                                                                                                                             |
| Manual archive with elapsed expiry                                                            | statusArchivedExpiredEnableRenew / EnableExtend when operation exists; otherwise statusArchived + expiredStatus + elapsed time.                                                                                                           |
| Remaining future expiry                                                                       | statusArchivedExpiresIn.                                                                                                                                                                                                                  |
| Remaining absent expiry / fallback                                                            | statusArchivedNoExpiry / statusArchived.                                                                                                                                                                                                  |

For elapsed durations below 60 minutes use singular/plural minutesAgo keys. At 60 minutes and above, format hours plus optional remaining minutes using durationHM/durationH, then durationAgo; this local formatter does not introduce a day branch.

The card's status line is deliberately different (SELECTOR-006). Do not replace one with the other in a behavior-preserving reconstruction.

## SELECTOR-003 — Ring geometry and notch

Inactive states, no-expiry active states, and active addresses with enabled automatic renewal plus declared provider renewal support use 100% ring progress. Other active finite expiry uses clamp((expiresAt−now)/(expiresAt−periodStart), 0, 1), where periodStart is a positive finite lastRenewalAt earlier than expiry, otherwise createdAt. If createdAt is absent, progress instead uses remainingMinutes / 60. Nonpositive total duration yields zero. At 100% the track opacity is zero; otherwise .85. See [renewable border follow-up](../03-architecture/Message-Links-and-Site-Consent.md#req-selector-007--full-renewable-border).

Track is tertiary for archived, otherwise error; opacity is zero at 100% progress, otherwise .85. Progress is primary for active, tertiary for archived, error otherwise; linecap round. Active inner border is transparent; expired/deleted inner row uses error/10 background and error/30 border; other inner borders use outline-variant. Notch text is success for active, error for expired, otherwise on-surface/50. Active adds a 6 px success dot.

Measure capsule client dimensions; ignore dimensions below 4 px. Inset is 1 px, radius is half-height minus inset. Path starts at the upper curve-to-straight transition and travels clockwise in LTR, mirrored counterclockwise in RTL. Cap notch width to straight top-edge length. Place notch adjacent to the starting curve, at half its measured width along the path. Subtract notch-width percentage from available stroke length; both track and progress start after that gap. Progress covers its fraction of the available, non-notch circumference.

For vertical alignment, measure rendered text ranges and a zero-size baseline marker. Prefer canvas actualBoundingBoxAscent/Descent with computed font to derive glyph-ink center; fall back to DOM range center, then zero. Add a 0.75 px downward optical correction to the −50% vertical translation. SVG and no-SVG fallback both use this correction. This arithmetic is source evidence, not proof of perceived centering in every font.

When notch scrollWidth exceeds clientWidth by more than 2 px, animate text by the overflow distance, alternating ease-in-out. Duration is max(6 seconds, overflow/14 px per second); pause at the beginning through 18% and at the end from 82%. Reduced motion disables the animation. Full text remains in the DOM; title is assigned the trimmed optical-text content. Re-layout follows ResizeObserver, status/translation updates via two animation frames, and document.fonts.ready.

Evidence: complete AddressSelectorBar buildPillPath/layout/effects/style; src/utils/ui/optical-center.ts; src/utils/time/time-store.ts.

## SELECTOR-004 — Domain cycling and notification snooze

### Domain index

Multi-domain list comes from current provider configuration, enabled flag and truthy domain strings. A chip appears only when the filtered list has more than one domain. Storage key is domainIndex_PROVIDER_USERNAME. A warm preference mirror supplies the stored index synchronously. Cold read resolves stored index; if absent, use configured defaultDomain's index, otherwise zero. Async read is invalidated on selected-address effect cleanup. Stored index itself is not range/type validated here; displayed resolution falls back to first domain if indexing misses.

Cycle reads the provider's unfiltered domains, computes (index + 1) modulo list length, updates the mirror, awaits retrying persistence, then changes displayedEmail. Failed persistence restores mirror and reports domainChangeFailed. The write does not directly assign currentDomainIndex after success; subsequent index reconciliation depends on reactive owner updates. No per-click busy lock is supplied.

After successful write, mark address mutation and offer undo. Failure to mark the generation reports storageWriteFailed after domain persistence has already happened. Undo first checks isUndoCurrent; stale undo reports undoSuperseded. Valid undo restores previous local index/email and persists previous index, reverting its local state back to the cycled value if undo persistence fails.

### Snooze menu

Storage is notificationSnoozeByAddress, mapping canonical selected-address strings to epoch milliseconds. Warm mirror is preferred; cold read uses a generation token, including invalidation on destroy. Lookup tries exact address then lowercase; elapsed deadlines display as zero.

Menu is body-anchored bottom-end with backdrop, surface-container, outline border, 16 px corner radius, 8 px padding, minimum width 292 px and maximum min(340 px, 90vw). It shows a 14 px semibold title, 12 px selected-address subtitle, and four options: 5 minutes, 30 minutes, 1 day, Custom. Options declare menuitemradio and aria-checked.

Preset activation serializes map read/modify/write and preserves other addresses. Update mirror/local deadline only after success; close menu only after success. Failure logs, resets selected option and shows operationFailed. Custom fields are minutes/hours/days with visible numeric limits 0–999 / 0–999 / 0–365. Calculation clamps negatives to zero but does not enforce those HTML maximums in the helper. Apply does nothing if total duration is nonpositive. Clear snooze deletes both exact/lowercase keys via serialized update; failure keeps menu open and reports error.

Bell snooze ring and Clear visibility compare deadline with Date.now() expressions; there is no dedicated snooze-expiry timer in this component. Do not claim a guaranteed repaint precisely at the deadline. Selected preset/custom draft is not initialized from the stored deadline.

Evidence: AddressSelectorBar domain effect/persistDomainIndex/cycleDomain and loadSnooze/apply/clear; storage-keys domainIndexKey; stored-prefs-sync mirror contract.

## SELECTOR-005 — Drawer presentation, categorization and selection

The historical Drawer name covers either a full viewport dialog or a bottom sheet. Default presentation is dialog. Initial storage value true OR string bottomSheet enables the sheet; live storage-change handler enables it only for boolean true. Dialog presentation portals the overlay to document.body, uses modal semantics/scrim/backdrop blur, 25 px block viewport inset plus shared inline viewport inset, and a separate 36 px close button above the card. The card is flex-filling, rounded 16 px, surface, outline-variant/30, 12 px vertical padding, shared dialog-inline inset and 8 px region gap.

Sheet uses shared BottomSheet, md maximum width, height 78vh capped at 520 px; removes its content padding and gives the card full available height. Both modes use identical selectorPane. Shared dialog lifecycle supplies scroll lock, density observation, focus trap and previous-focus restoration; search also gets a 50 ms focus timer.

Pane order: SearchBar → Live/Inactive pill Tabs → active list/groups → four XS stacked-icon quick actions → sticky Create/Manage S-tier buttons. Search has address/tag examples, scope account-selector, settings-style field, slash/voice controls disabled. Search matches lowercased address substring or addressMatchesTagSearch. Lifecycle filter is applied before categories, so counts reflect current search/filter rather than all records.

Live category uses isLive. All others are Available if not time-expired OR account.autoExtend OR provider expiry.renewable; otherwise Unavailable. This recoverability test does not require an actual renewalMethod. Inactive chips select All/Archived/Deleted/Expired (expired excludes archived/deleted). These filter only lifecycle, despite the selectedTagFilter variable name. Switching Live while a lifecycle filter remains can yield no live rows. If filtered live count decreases and inactive count increases, switch to Inactive; opposite count movement switches to Live. This also observes search/filter-driven counts, not just persisted lifecycle mutations.

Live list scrolls in remaining flex height. Available/Unavailable have separate collapse toggles and each list is capped at 240 px scrolling height. There is no dedicated no-results/loading illustration in this owner. Search/query, group-collapse state, lifecycle filter and cursor have distinct lifetimes: explicit close clears query and action/cross-tab prompts, but does not clear filter, collapsed groups, marquee-selected IDs or nested tag state.

Search ArrowDown/Up wraps an internal activeAddressIndex; Enter selects its current item and closes. Initial index zero means first Down advances to the second item. The index is not painted into card selection/focus, not reset on query edits, and inactive keyboard traversal concatenates Available+Unavailable even when a group is collapsed.

Marquee begins only for left-button noninteractive targets when enabled. At 6 px movement in either axis, replace selected-ID set with intersecting row IDs; no additive modifier rule. Pointerup/cancel/window blur releases tracking. Selection changes card surface/avatar only. Quick actions use the currently selected mailbox address, not this set. Avatar/email clicks select an inbox and close the overlay, rather than toggling a marquee tick. No drawer bulk-action operation consumes selectorSelectedIds.

Create closes then calls onCreateAddress with no provider arguments. Manage closes, then removes portal/navigates in a microtask. Extra accounts/onTagAddress props are accepted by Drawer but its actual list uses allAddresses and its own nested tag handler. onEditAddress is forwarded to Card, but Card declares rather than destructures/uses it; no edit menu action is rendered there.

## SELECTOR-006 — AddressCard row and menus

Rows have minimum height 60 px, horizontal padding 10 px, vertical 8 px, gap 8 px and shared density-row/rowSurface styling. Selection uses secondary surface/ink and 12 px corner rounding; other rows are square. Current inbox matching drives separate active surface. Leading avatar is 36 px. Bulk-selected rows flip the avatar 180 degrees over 300 ms to a check; the active inbox when not bulk-selected instead gets a 16 px success check circle at physical bottom-right, offset −2 px, without a white border. aria-pressed is true for either condition.

Column two: 14 px bold truncated LTR email, optional deleted chip, inline provider pill (instance hidden by Drawer), 12 px truncated lifecycle caption, wrapping tags. Tag chips use shared case-insensitive colors and supplied usage map. Tag activation opens Set tags. Column three is a 20 px more icon in a padded circular control, aria-haspopup=menu and aria-expanded.

Caption precedence: without expiry show Deleted / Archived / Live; with expiry show archived+expired (distinct renewable/nonrenewable), archived+future, expired (distinct renewable/nonrenewable), enabled supported renewal, otherwise expires-in. Renewal support here requires capability OR expiry.renewable AND a nonempty renewalMethod. Expired age is displayed with remaining-duration formatter and a minimum of one minute. This does not show auto-extend wording, retry/auto-archive reasons or the bar's infinity label. A deleted finite-expiry record can still receive an expiry caption beside its explicit deleted chip.

Menu is anchored bottom-end via shared MenuList/anchoredFlyout, with fixed-position fallback derived from an assumed 168 × 220 px menu and 8 px viewport margins. Children have 48 px minimum height, 12 px horizontal padding, 12 px icon gap and 14 px icons. All row menu actions close the menu before delegation.

| Row condition | Menu choices in order                                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Archived      | Unarchive (disabled if canUnarchive false), then Delete, Add tags, optional Toggle auto-renew, Mark all read, Mark all unread. |
| Deleted       | Restore, Add tags, Mark all read, Mark all unread; no archive/delete/renew item.                                               |
| Other         | Archive, Delete, Add tags, optional Toggle auto-renew, Mark all read, Mark all unread.                                         |

Read-state availability prefers explicit boolean pair, then provided accountEmails, then async stored bag lookup. Failure disables both actions. Async refresh has no local request generation guard; menu opening can schedule it both directly and through an effect. Menu source does not synthesize a Copy or Edit action.

## SELECTOR-007 — Reorder, cross-tab drops and nested dialogs

Rows are draggable and expose keyboardReorder. Pointer payload uses text/plain plus application/x-account-id, effectAllowed copyMove. Same-section drop reorders; cross-section row drop is ignored. Remove source from fresh persisted array, locate target in shrunken list, then insert source before target (A onto C in A B C D becomes B A C D). Inserted source is the captured dragged object, not the fresh stored record. Owner does not take an address mutex around read/transform/write; therefore current before-target ordering does not establish concurrent-field preservation. Local order is cleared on success/failure, and failures only log.

Alt+Shift+Up inserts focused row before previous; Down inserts next row before focused row. Ignore Ctrl/Meta, editable targets and overlapping busy action. Preserve focus if it has not moved elsewhere. IDs come from the specific visible category/group. Row declares aria-keyshortcuts and localized title hint; listeners restore original attributes on destroy.

Tab drops resolve canonical lifecycle helper, then prompt:

| Resolved action             | Prompt / confirmation                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------- |
| noop                        | Nothing. Includes deleted records and already-matching lifecycle.                                        |
| error_no_renew              | cannotActivateExpiredNoRenew toast.                                                                      |
| archive                     | Archive or Delete or Cancel.                                                                             |
| renew / unarchive_and_renew | Enable auto-renew or Cancel; implementation only calls toggle callback if autoExtend is currently false. |
| unarchive                   | Eligibility-disabled Unarchive, Restore, Cancel.                                                         |

Archived+expired resolves combined unarchive-and-renew when the provider declares renewal capability, independently of the live-only canAutoRenew guard. Other archived records resolve unarchive. The existing toLiveRenew prompt calls the toggle callback only when autoExtend is false; an already-enabled record retains that separate existing limitation. Persistence/network success is required before recovery. Confirmations are shared portaled ModalDialog, small width, no close icon, address in12px LTR text, explanatory14px copy and vertically stacked full-width buttons with6px gaps. Cancel clears only the prompt. See [seven repaired contracts](../05-traceability/Seven-Confirmed-Repairs.md).

Action strip order is Archive (surface/warning drop tone), Delete (danger), Add tags (surface/primary), Auto-renew (surface/tertiary). All use Btn as=div under XS stacked ButtonGroup. Click delegates immediately for current inbox; drop opens Confirm/Cancel for dragged address. The strip does not filter renewal visibility by provider support; downstream management owns outcome. It does not change to Unarchive in archived context.

Set tags passes portal=false to TagDialog, both legacy single tag and normalized currentTags, names/colors/usage derived from allAddresses. The portal prop is accepted but not forwarded by TagDialog, so the shared ModalDialog still uses its body portal. Successful updateAddressTags reloads and closes; false result shows tagSaveFailed and keeps dialog. Manage tags invokes parent close/manage without locally calling closeTagDialog; no blanket draft-reset-on-drawer-close rule exists. [Detailed dialog contracts](Tag-QR-and-Confirm-Dialogs.md) preserve these behavior differences.

## Source-confirmed limitations

These are **IMPLEMENTED discrepancies/limitations**, not fresh browser-reproduced defects. Preserve or explicitly separately approve a correction when rebuilding: differing caption predicates; double-click copies canonical instead of displayed alias and optimistic success feedback; internal keyboard cursor lacks visible linkage; visual marquee set has no bulk action consumer; captured-object reorder writes without local lock; retained filter/draft states; nonuniform presentation preference parsing. Actual perceived centering and assistive-technology outcomes remain UNVERIFIED.

## Acceptance cases

These are source-derived reconstruction cases, not tests executed in this documentation run.

| ID              | Preconditions and steps                                                                               | Expected current behavior                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-SELECTOR-001 | Have active, archived and expired records; activate previous/next and swipe ≥48 px in LTR/RTL.        | Traverse only current lifecycle in stored order; no wrap; mirrored swipe; +N remains total live minus one.                                                         |
| AC-SELECTOR-002 | Select multi-domain alias; single activate, then separately double-click capsule.                     | Single toggles after 250 ms; double cancels pending toggle, attempts copying canonical address and immediately toasts.                                             |
| AC-SELECTOR-003 | Render active finite/no-expiry, expired, deleted and archived-retry fixtures.                         | Apply SELECTOR-002 precedence; deleted has no notch; stale/future progress timestamp does not show renewing.                                                       |
| AC-SELECTOR-004 | Render renewed finite address with valid lastRenewalAt; resize and switch RTL; overflow long status.  | Ring uses renewed window, mirrored path/notch, measured stroke gap and optical correction; ticker/reduced-motion rules apply. Pixels require browser verification. |
| AC-SELECTOR-005 | Warm/cold domain-index preference, invalid index, failed write and stale undo.                        | Synchronous warm/guarded cold resolution; fallback domain; failed write retains display; stale undo refuses. No stored-address rename.                             |
| AC-SELECTOR-006 | Snooze one inbox while another map entry exists; reject update; clear exact/lowercase variants.       | Preserve other map entries; success closes, failure reports and remains open; clear removes both casings.                                                          |
| AC-SELECTOR-007 | Toggle dialog/sheet preference; inspect pane and focus from opener.                                   | Shared pane; dialog has separate close control/25 px block inset; sheet 78vh/520 px cap; trap/restoration plus delayed search focus.                               |
| AC-SELECTOR-008 | Search/tag text and choose inactive lifecycle filters; compare recoverable rows, then switch Live.    | Counts/categories use filtered input; retained inactive filter can empty Live; available groups use renewal flag rather than operation requirement.                |
| AC-SELECTOR-009 | Search ArrowDown from initial zero; collapse inactive group; edit query; press Enter.                 | Internal cursor advances to second item; no painted active-row link; concatenated hidden-group entries remain candidates; stale index can produce no selection.    |
| AC-SELECTOR-010 | Marquee multiple rows, then click strip Archive while another inbox is current.                       | Row selection paints ticks; action targets current inbox, not selected set. Avatar/email instead selects inbox and closes.                                         |
| AC-SELECTOR-011 | Open card menus for current, bulk-selected, archived/deleted and nonrenewable rows.                   | Distinct active check/bulk flip; exact menu order/disabled eligibility/renewal operation predicate from SELECTOR-006.                                              |
| AC-SELECTOR-012 | Drag A onto C in A B C D; use keyboard Down from focused first row.                                   | Before-target result B A C D; keyboard result B A C D for adjacent movement, preserving focus; no promise of concurrent-field safety.                              |
| AC-SELECTOR-013 | Drop live address on Inactive, archived-expired on Live, then on strip Delete.                        | Distinct lifecycle prompts; archived-expired follows unarchive branch; strip drop confirms before delegation while ordinary strip click delegates immediately.     |
| AC-SELECTOR-014 | Edit tags; return false from update; succeed; close/reopen drawer with filter/collapse/marquee state. | False retains dialog and reports; success closes/reloads; explicit drawer close does not reset every retained local state.                                         |

## Evidence locations

All paths below are evidence labels, not required external files for understanding this document.

- src/ui/blocks/addresses/AddressSelectorBar.svelte: complete props, domain/time/layout/clipboard/snooze functions and markup/style.
- src/ui/blocks/addresses/AddressSelectorDrawer.svelte: complete props, presentation/filter/category/selection/reorder/tag/drop functions and markup.
- src/ui/blocks/addresses/AddressCard.svelte: complete state, statusLine/read-state/menu functions and markup.
- src/ui/views/mailbox/MailboxView.svelte: AddressSelector instantiation and queued read-state callbacks.
- src/utils/address/address-status.ts: lifecycle predicates, renewal eligibility and drag resolution.
- src/utils/ui/optical-center.ts, marquee-selection.ts, keyboard-reorder.ts, dialog-lifecycle.ts: measurement, selection, reorder and dialog lifecycle.
- src/utils/time/time-store.ts; src/utils/storage/stored-prefs-sync.ts and storage-keys.ts: ticking/persistence contracts.
- tests/e2e/extension.e2e.ts selector dialog/sheet tests and tests/e2e/keyboard-accessibility.e2e.ts drawer reorder test: inspected assertion bodies, not fresh runs. Exact fixed footer-gap assertions may depend on fitted available width; test declarations do not override the active ButtonGroup fitting policy.
