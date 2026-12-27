# Selection, drag feedback, filters and notification rules

Status: IMPLEMENTED. This addition supersedes the affected historical inventory rows, including the generic drawer action-confirmation modal and GAP-029's filtered-selection discrepancy. Source paths are evidence; the following contracts define the behavior without requiring those files.

## Requirements and interaction contracts

| ID          | Implemented contract                                                                                                                                                                                                                                                                                                                                                                | Acceptance                                                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-SDN-001 | Dropping drawer addresses on a named action invokes that action directly. Tags opens Set Tags; Delete retains the real dependency/deletion confirmation; archived renewal retains its archive-disposition choice. There is no generic “Confirm action?” step. Dropping on Live/Inactive retains a chooser because that destination can mean more than one lifecycle operation.      | Native/browser-engine test `drawer tag and delete drops open only the real action dialog`; cancelling deletion preserves records.                       |
| REQ-SDN-002 | Address selection uses Add tags. Message selection continues to use labels. Metadata is contextual to the selection surface rather than globally renamed.                                                                                                                                                                                                                           | Address strip's accessible button name and drag indicator both say Add tags.                                                                            |
| REQ-SDN-003 | At drag start, snapshot the selected records plus the source record when it was not selected. Deduplicate IDs. Actions on the selection strip, drawer and mailbox sidebar use that snapshot, not whichever selection happens to exist later. Address/identity/login reordering is disabled for a selected group; it never silently reorders only its first member.                  | Two selected drawer addresses receive the saved tag; an unselected third does not. Filtered address Select all selects exactly the two visible matches. |
| REQ-SDN-004 | A pointer-following, noninteractive status indicator describes Selected, action, Move to a folder, Move before a reorder target, or an incompatible marked destination. Show the first two names joined with the current locale's list formatter and append the remaining count. Indicator maximum width240px; viewport inset8px; pointer offsets14px horizontally/18px vertically. | Browser dragover over Add tags contains both selected address names. Snapshot is cleared after drop, dragend, Escape, pagehide and owner teardown.      |
| REQ-SDN-005 | The drawer avatar is a native toggle button for group selection, usable with Space/Enter. The address text still opens that mailbox outside selection mode; in selection mode it toggles membership. The action buttons act on the selection, falling back to the current mailbox only when no group is selected. Escape clears group selection before dismissing the drawer.       | Keyboard-select two avatar buttons, tag the group, press Escape; drawer remains open with both toggles unchecked.                                       |
| REQ-SDN-006 | Address, identity and login selections are pruned when filtering removes their records. Select-all state uses actual matching IDs rather than comparing unrelated counts. The drawer also prunes for its current search, tag/status filter and Live/Inactive section.                                                                                                               | No hidden filtered record is acted on by a new select-all operation.                                                                                    |
| REQ-SDN-007 | Mailbox rules expose delivery, sound and grouping preferences. The first enabled matching rule remains the sole winner per message. Notification choices never suppress OTP delivery or otherwise change message ingestion.                                                                                                                                                         | Policy, rule-engine, background-ingestion and editor-persistence tests described below.                                                                 |

## Drag architecture

`item-drag.ts` owns one document-level gesture. Its store contains surface, copied `{id,label}` items, pointer coordinates, destination label and feedback mode. Surfaces are mailbox, addresses, identities, logins and addressSelector. The opaque internal MIME payload is `application/x-1click-item-drag`; view-specific existing payloads remain for their own reorder handlers.

Marked targets declare destination text, accepted surfaces and action/move/before mode. A capture-phase dragover listener updates the indicator at most once per animation frame. A capture-phase drop listener queues cleanup after target handlers have read the snapshot. An AbortController removes listeners; cleanup cancels pending frame/timer and removes the transparent native ghost. The live indicator uses the shared tooltip portal layer and polite status semantics. It is not a replacement for keyboard actions.

Normal and cross-mailbox message rows share their drag starter. Cross-mailbox selection keys include the lower-cased inbox, NUL delimiter and message ID, preserving different messages with colliding provider IDs. Sidebar folders/labels and inline mailbox tab/label drops restore the snapshot IDs through the shared selection API before applying the operation.

Drawer group tags send one `updateAddressesTag` request with all address IDs; a single-address caller retains `updateAddressTag`. Success requires a successful background response and a reload; failure keeps Set Tags open and reports an error. Archive/delete use the existing parent batch handlers. Renewal toggles run sequentially and await the existing manually archived-inbox choice.

The drawer's delayed search autofocus skips moving focus if the user has already reached a control inside the drawer. Otherwise the next Space intended for an avatar could be typed into search.

## Filter definitions

All additional criteria combine with the existing query, tab and filters using AND. “All” adds no restriction. Removing a chip resets only that criterion; Clear filters resets all refinements.

| Surface    | Criterion                          | Exact predicate                                                                                                       |
| ---------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Addresses  | Expires within30minutes            | `expiresAt > now && expiresAt <= now + 1,800,000`.                                                                    |
| Addresses  | Expired                            | Positive expiry at or before now.                                                                                     |
| Addresses  | No expiry                          | `expiresAt === 0`; missing/invalid expiry is not classified as no-expiry.                                             |
| Addresses  | Mailbox refresh failed             | A stored `mailboxRefreshFailure` is present.                                                                          |
| Addresses  | Renewal failed                     | Numeric `renewalFailCount > 0`.                                                                                       |
| Addresses  | Retry scheduled                    | Numeric `nextRetryAt > now`.                                                                                          |
| Addresses  | Has unread messages                | At least one unread entry in the supplied locally stored message bag.                                                 |
| Addresses  | No stored messages                 | The supplied bag is empty; this does not assert that the remote provider inbox is empty.                              |
| Identities | Used / unused                      | Identity ID is present / absent in current saved logins' identity references.                                         |
| Identities | Default / other                    | Saved identity `isDefault` true / false.                                                                              |
| Identities | Specific email / no specific email | `preferredEmail` contains `@` / does not. Current/random mailbox sentinel preferences are not pinned email addresses. |

The address expiry/retry filters use the shared ticking clock. No new persisted filter schema is introduced. The new identity filter panel uses 8px internal padding and a 40vh height cap with scrolling so it cannot consume the entire popup. The address filter header precedes the fields. Its portaled nested dropdowns use the shared submenu layer 120, above their parent 110; raising a child inside a stacking context is not used as a workaround.

## Padding and visual scope

The existing shell owns symmetric 8px page gutters for popup, sidepanel and app. Scrollbar compensation can add equal effective start/end space to a scrollable region. Keep component padding: list rows 10px, compact dialog content 16px, and viewport 8px are separate roles, not duplicate page gutters.

The affected 360×640 layouts were captured from the actual built Chromium extension: selected address list with drag feedback; direct Set Tags; identity filter controls and filtered results; notification controls. English and Arabic automation editors also execute through the existing regression suite. The identity header test compares accumulated left/right margins and separately measures the shell's 8px padding. This is evidence for the named surfaces, not a claim that every page, dialog, OS scrollbar or installed browser has been visually re-certified.

## Notification model and precedence

Mailbox rules add optional fields:

```json
{
  "notificationMode": "inherit | notify | silence",
  "notificationSound": "inherit | silent",
  "notificationGrouping": "inherit | separate"
}
```

These are enum descriptions; persist one value per field. Existing `silenceNotifications:true` means silence when no explicit valid mode exists. An explicit inherit overrides that legacy field. The editor writes both explicit mode and its legacy silence mirror so older consumers remain coherent. Loading old rules requires no migration.

- **Follow settings:** retain global message eligibility and digest behavior.
- **Notify matching messages:** admit this rule's message even when global notification intelligence is verification-only. It does not bypass the main enabled switch, browser/OS notification permission, inbox snooze, quiet hours or muted-sender filtering.
- **Silence:** remove matching messages from OS notifications and digests. OTP broadcasts/copy rules retain their separate behavior.
- **Silent sound:** suppress both the custom sound for an entirely silent batch and that message's OS chime. It cannot enable sounds when the user disabled them globally.
- **Separate notification:** keep the matching message outside a global digest. A rule cannot enable grouping when global grouping is disabled.

Sound/grouping controls are disabled while Silence is selected, while their saved values are retained. A delivery, sound or grouping preference counts as an action even without a label/archive/copy/forward action. Invalid enum values are rejected on upsert using the existing invalid-match validation code.

Ingestion receives a per-message preference map from the first-match rules engine. Notify IDs are passed to notification intelligence solely as exceptions to its verification-only filter. Silenced IDs are removed. The batch planner makes at most one digest, preserving `email-digest:<addressId>` and existing click routing; explicitly silent messages and separate messages are individual notifications. The custom sound runs at most once for the ingest batch and only if at least one planned notification allows sound. A one-message digest candidate becomes an individual notification. Existing notification/activity counters continue to count the generated notifications, not the original batch size.

The editor's read-only Test rule preview still reports matching retained messages and competing rules; it additionally describes the draft notification preferences and global constraints. It does not send a notification or certify current OS permission. Save/edit/duplicate/reset include all three preferences; a disabled rule remains disabled after editing.

Backup import retains valid notification preferences but keeps imported rules disabled. Sound/grouping values fall back to inherit; an invalid or missing explicit mode remains undefined so the legacy silence field is honored. Existing secret-copy and outbound-forward import restrictions remain unchanged.

## Source evidence and verification

Sources: `src/utils/ui/{item-drag,record-filters,selection-api}.ts`; `ItemDragFeedback`, `ListSelectionBar`, `Tabs`, `SidebarNav`, `AddressCard`, `AddressSelectorDrawer`; address/identity/login/mailbox views; `mailbox-rules.ts`; `notification-rule.ts`; `notification-policy.ts`; `rule-validation.ts`; `email-storage.ts`; `AutomationView.svelte`; `backup-actions.ts`.

Acceptance owners: `tests/e2e/drag-polish.e2e.ts`, existing `automation-rules.e2e.ts`, `record-filters.test.ts`, `notification-rules.test.ts`, `mailbox-rules.test.ts`, `email-storage-mailbox-rules.test.ts`, and the backup suite. Locale overlay: [selection/notification copy](copy/selection-notification-locales.json). The current run's exact results and residual toolchain findings are recorded in the gap ledger.

Browser drag tests dispatch HTML5 events with a real DataTransfer into rendered production handlers. They do not prove native OS drag-image pixels or touch dragging. Firefox/WebKit mirror projects execute the target builds over the repository's test API adapter; they do not constitute installed Firefox/Safari extension certification. New notification unit/integration tests assert requested OS options and counts; they do not measure a physical speaker or OS toast renderer.

### Verified run, 2026-10-23

- Typecheck: zero errors and warnings. Scoped feature-file Biome check: passed.
- Unit/integration suite: an initial full run passed 3,623 tests across 333 files. The final repeat passed 3,622 and failed the existing `vault-rotate.test.ts` full rotation/verification/decryption flow; its isolated rerun passed all 10 tests. This intermittent failure remains unresolved; the final full suite is **not green**. The added backup notification-preference assertions passed. A passing isolated rerun does not clear the full-run failure.
- Chrome, Firefox and Safari builds: passed; shared build freshness check passed.
- Native Chromium: 7/7 scenarios passed. Identical engine previews: 21/21 passed across Chromium, Firefox and WebKit.
- Full audit: 27/28 gates passed. The remaining repository-wide Biome gate reports 191 Markdown/YAML formatting findings and 11 lint warnings introduced by the existing toolchain upgrade. These unrelated files were preserved; the audit is **not green**.
- The installed Bun had advanced to 1.4.4 while the generated-layout contract pins 1.4.3. A portable official 1.4.3 was used from ignored `.wxt/tools`; the user's installation and package pins were not changed. Its generated-layout check passes.

Evidence: [drag feedback](../05-traceability/evidence/selection-notification/address-drag-tags.png), [direct tag dialog](../05-traceability/evidence/selection-notification/drawer-direct-tag-dialog.png), [identity filters](../05-traceability/evidence/selection-notification/identity-filters-360.png), [identity results](../05-traceability/evidence/selection-notification/identity-filter-results-360.png), [notification controls](../05-traceability/evidence/selection-notification/notification-controls-360.png), and [verification manifest](../05-traceability/evidence/selection-notification/verification.json).
