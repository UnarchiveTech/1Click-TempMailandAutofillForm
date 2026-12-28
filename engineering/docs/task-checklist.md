# UX/UI abnormality checklist

## Current status

The items below describe the original review findings. Their checkboxes reflect the current implementation. Closing onboarding dismisses it for the current app session. The address pill already documents double-click copying in its tooltip, so its single-click delay is retained. The nav-order grip icons were section icons and have been removed. Diagnostics remains in Page Zoom because it is available from About without developer settings.

The restored action-row toggle, clipboard failure, onboarding dismissal, and onboarding spacing were checked in a Chromium browser preview. The provider comparison keeps its feature labels fixed while scrolling. Native screen-reader, touch, and toolbar-popup checks have not been repeated for this work.

Scope: `trial2` (temp-mail browser extension, WXT + Svelte 5).
Method: two static review passes over the UI layer — entrypoints and shell, mailbox, addresses, autofill, organize, settings and its sub-pages, all dialogs, overlays, nav chrome, and the keyboard dispatcher. **No gate scripts were run** (`bun run audit` and friends were deliberately not used).

This file supersedes `task-1.md` and `task-2.md` (both removed). Findings are deduplicated: the two ARIA findings are merged, and repeated framing/context appears once.

Severity: **P0** = does the wrong thing · **P1** = blocked flow, extra work every time, or a lying state · **P2** = friction, labels, semantics, a11y.

Everything below is derived from source, not from a running extension. Items marked _(visual)_ need a real click-through before you trust the felt behaviour; the rest are readable from the cited lines.

---

## P0 — does the wrong thing

- [x] **U01 — `Ctrl/Cmd+C` copies your address instead of the selected text**

  **Where:** `src/features/keyboard-shortcuts/shortcuts.ts:193` (copyEmail branch); default binding `src/utils/types.ts:90`; the workaround UI is `src/ui/views/mailbox/MailView.svelte:1620-1645`.
  **Symptom:** select a sentence in an email body (not an input), press Ctrl+C (Cmd+C on macOS) → the current inbox address is copied, the selection is not. `MailView` had to build its own selection popup with a Copy button because the key is already taken.
  **Cause:** the branch is guarded only by `!typingInField && !state.modalOpen`; a text selection in rendered content is not a typing field.
  **Expected:** bail out when `window.getSelection()?.toString()` is non-empty, or only fire with focus in the message list.
  **Verify:** open a message, select body text, press Ctrl+C, paste into a note.

- [x] **U02 — "Copied" toast is shown even when the copy failed**

  **Where:** `src/ui/blocks/addresses/AddressSelectorBar.svelte:555-590`.
  **Symptom:** with clipboard permission denied (or the API throwing), the toast still confirms the copy; only a log records the failure.
  **Cause:** `copyEmailToClipboard` catches and logs; the caller then unconditionally calls `showToast($t('toasts.emailAddressCopied'))`.
  **Expected:** return success and toast per outcome (the existing `CopyButton` already does this).
  **Verify:** block clipboard permission for the extension origin, double-click the address pill, read the toast.

---

## P1 — blocked flows, repeated work, lying state

- [x] **U03 — First run has no way out; the nav is a no-op behind onboarding**

  **Where:** `src/ui/blocks/overlays/Onboarding.svelte:361-527` (both steps, footer buttons at `:452-458` and `:517-522`); owning branch `src/ui/blocks/layout/AppShell.svelte:1720-1755`.
  **Symptom:** `role="dialog" aria-modal="true"` with no Skip, no Close and no Escape path. Step 1 offers only **Import backup** / **Continue**; step 2 only **Back** / **Create first address** (disabled until a provider is picked). The branch sits in the shell's view switch _before_ every view branch and keys only on `allAddresses.length === 0`, so the footer nav stays visible and clicking Mailbox / Addresses / Settings changes `currentView` while onboarding still renders — the nav looks functional and does nothing. The command palette lands on the same screen.
  **Expected:** an explicit skip/close that lands on the empty mailbox (which already has create-address entry points), or Escape registered like every other modal.
  **Verify:** fresh profile → click every footer tab and open the palette → then try to reach the mailbox without creating or importing.

- [x] **U04 — The saved "Default domain" is ignored by the create-address dialog**

  **Where:** `src/ui/blocks/dialogs/CreateAddressDialog.svelte:33-37`; caller `src/features/address/address-creator.ts:141`; unused support at `:85-115`; preference written at `src/features/settings/settings-actions.ts:238`, honoured by `AddressSelectorBar.svelte:186`, set in `src/ui/views/settings/MailProviderView.svelte:737`.
  **Symptom:** the dialog initialises `selectedDomain = domains[0]` and falls back to `domains[0]`, while `openCreateAddressDialog` passes no `preferredDomain` even though `createAddress` accepts one. A user who set a default domain re-picks it on every creation.
  **Expected:** pre-select `defaultDomain_<provider>` when it is a valid option.
  **Verify:** set default domain B (provider has A and B), create an address, observe A selected.

- [x] **U05 — The control that restores the collapsed action row is inside the collapsed region** _(visual)_

  **Where:** `src/ui/views/mailbox/MailboxView.svelte:3595` (row guard) and `:3628` (`#button-collapse-toggle`, same guard).
  **Symptom:** after collapsing, the Copy / QR / Archive / Delete row and the pin that would restore it both render under `(!actionRowCollapsed || accountSelectorHovered || actionRowHovered)`. Desktop recovers by hovering the address pill; touch depends on a synthetic `mouseenter` fired by the same tap that opens the dropdown; keyboard users cannot reach the button while it is out of the DOM.
  **Expected:** render the collapse toggle outside the collapsed subtree.
  **Verify:** collapse the row, then restore it with the keyboard only, then with touch emulation.

- [x] **U06 — Every tap on the address pill is delayed 250 ms, and double-click-to-copy is undiscoverable** _(visual)_

  **Where:** `src/ui/blocks/addresses/AddressSelectorBar.svelte:573-583` (`setTimeout(..., 250)`), `:862` (`ondblclick`).
  **Symptom:** opening the dropdown always lags a quarter second; the copy gesture is a hidden double click with no tooltip, hint or shortcut-sheet entry.
  **Expected:** open immediately, or keep the gesture and advertise it.
  **Verify:** click the pill and watch the dropdown appear late; look for any visible mention of double-click.

- [x] **U07 — Escape from the Identities / Saved-logins tab drops the user in the Mailbox**

  **Where:** `src/features/keyboard-shortcuts/shortcuts.ts:337-350`; `HEADER_BACK_VIEWS` in `src/ui/blocks/layout/AppLayout.svelte:383-397`; tabs rendered at `src/ui/blocks/layout/AppShell.svelte:1612`.
  **Symptom:** both are tabs of the Autofill area, but Escape (and the header back affordance) exits to the Mailbox instead of returning to Autofill — unlike every sibling sub-page (`addressView → addresses`, `mailView → mailbox`, settings sub-pages → settings).
  **Expected:** return to `autofill` with the tab preserved.
  **Verify:** Autofill → Identities → Escape.

- [x] **U08 — Demo-mode toggle reports success on a failed save**

  **Where:** `src/ui/views/SettingsView.svelte` (~3455-3470, `handleToggleDemoMode`).
  **Symptom:** the switch flips, `writeWithRetry({ demoMode: on })` is wrapped in `catch { /* ignore */ }`, and a success toast fires regardless. After a reload the switch is off with no explanation.
  **Expected:** surface the failure and revert the switch.
  **Verify:** make `storage.local.set` fail, toggle demo mode, reload.

- [x] **U09 — Export CSV asks for confirmation with a red destructive button**

  **Where:** `src/ui/views/autofill/SavedLoginsView.svelte:1323-1331`; rendering `src/ui/blocks/dialogs/ConfirmDialog.svelte:79`.
  **Symptom:** a read-only export is confirmed as dangerous (`destructive: true` → `variant="danger"`) and costs a click for no safety gain.
  **Expected:** non-destructive confirm, or none.
  **Verify:** Saved logins → Export CSV → count the clicks and read the button colour.

- [x] **U10 — The nav-order page shows drag handles but nothing is draggable**

  **Where:** `src/ui/views/settings/NavbarOrderSettingsView.svelte:169`, `:264`, `:298` (`<Icon name="dragHandle">`), row controls at `:196-215` (`moveUp` / `moveDown` only); no `draggable`/`ondragstart` in the file.
  **Symptom:** every other reorderable list is drag-and-drop — addresses (`AddressesView.svelte:1275-1285`, `AddressCard.svelte:278-279`), identities (`IdentitiesView.svelte:1731-1738`), saved logins (`SavedLoginsView.svelte:1000-1009`), mailbox (`MailboxView.svelte:4281`), drawer (`AddressSelectorDrawer.svelte:731`). This page looks the same (grip, numbered rows) but drag does nothing, and moving an item three places costs three clicks.
  **Expected:** wire the rows to drag, or drop the grip icon.
  **Verify:** drag a nav row by its body.

- [x] **U11 — "Reset" on the nav-order page resets half the page, unconfirmed**

  **Where:** `resetOrder()` at `src/ui/views/settings/NavbarOrderSettingsView.svelte:161-172`, wired at `:176-181`; `SubpageShell.svelte:50-54` calls `onReset` straight from `onclick`.
  **Symptom:** the page edits `customNavOrder`, `navIndicatorModes`, `minPrimaryItems` and `autoArrangeMore` (lines 55-62, 90-155); Reset writes the first two only, so the primary-count preference and the More auto-arrange switch survive. It also destroys a hand-built order with no confirm, while the sibling keyboard page confirms its reset (`KeyboardShortcutsView.svelte:153-168`, `:255`).
  **Expected:** reset every preference the page owns behind the same confirm the shortcuts page uses.
  **Verify:** change all four controls, press Reset, re-read the lower two sections.

---

## P2 — friction, labels, a11y

- [x] **U12 — Seven toolbar switches are all announced as "Toggle"**

  **Where:** `src/ui/views/settings/ToolbarSettingsView.svelte:96-104`; fallback `src/ui/components/primitives/Toggle.svelte:31`.
  **Symptom:** `Toggle` sets `aria-label={ariaLabel ?? $t('common.toggle')}`, and an explicit `aria-label` beats the wrapping `<label>`'s text, so Star, Archive, Delete, Download, Forward, Mark unread and Print all announce as "Toggle". Call sites that pass `ariaLabel` (Settings, Page Zoom) are fine.
  **Expected:** pass the row label as `ariaLabel`, or omit `aria-label` when none is supplied.
  **Verify:** inspect one switch in the accessibility tree.

- [x] **U13 — Page Zoom offers rows for developer-only pages**

  **Where:** `src/ui/views/settings/PageZoomSettingsView.svelte:67` iterates `ACTIVITY_PAGE_KEYS` = `VIEW_LIST` (`src/features/types/view-types.ts:64`), which includes `playground`, `constantsSettings`, `diagnostics`.
  **Symptom:** those pages are gated behind `showDeveloperSettings` everywhere else (`SettingsView.svelte:3395-3438`), yet they appear as ordinary zoom rows for every user in a flat ~22-row list with no grouping or search.
  **Expected:** filter developer surfaces with the same predicate the Settings nav uses.
  **Verify:** with developer settings off, open Settings → Page zoom.

- [x] **U14 — "Open import in a full tab" closes the dialog even when nothing opened**

  **Where:** `src/ui/blocks/dialogs/ImportBackupDialog.svelte:398-437` (`openImportInFullPage`).
  **Symptom:** three best-effort steps (`storage.session.set` → `writeWithRetry` → `tabs.create`, plus a `window.open` fallback), each failure swallowed, then `onClose()` runs unconditionally. If the flag write failed, the user lands in the mailbox with no import started and no message.
  **Expected:** close only after a confirmed hand-off; otherwise report it in the dialog.
  **Verify:** stub the two writes to reject, click the full-app import action, watch the silent close.

- [x] **U15 — Dead label fallback can render a raw translation key**

  **Where:** `src/ui/views/settings/ToolbarSettingsView.svelte:98`: `{$t(btn.labelKey) || btn.key}`.
  **Symptom:** `t()` returns the key on a miss, so `|| btn.key` is unreachable; a renamed key prints `inbox.emailActions.star`. `labelKey` is typed `string`, so the compiler never checks it.
  **Expected:** type `labelKey` as the known key union and drop the fallback.
  **Verify:** temporarily rename one label key and read the row.

- [x] **U16 — "Copy" means something different to sighted users and screen readers**

  **Where:** `src/ui/views/mailbox/MailboxView.svelte:3520-3529`.
  **Symptom:** visible label is `$t('common.copy')` while `aria-label` is "Copy email address". Beside QR / Archive / Delete, the visible "Copy" reads like "copy the selected message".
  **Expected:** use the address-specific label in both places.
  **Verify:** read the row visually, then with a screen reader.

- [x] **U17 — Export wizard can never produce two of the formats it declares**

  **Where:** `src/ui/blocks/dialogs/ExportWizardDialog.svelte:24` (`selectedFormat` includes `'bitwarden-csv' | 'identities-csv'`) versus the choice list (~170-240), which offers JSON / EML / MBOX only.
  **Symptom:** two unreachable states; identity export lives elsewhere with a different UI.
  **Expected:** remove the dead members or expose the formats.
  **Verify:** open the export wizard and try to pick a CSV format.

- [x] **U18 — ARIA roles promise keyboard patterns neither surface implements**

  **Where:** `src/ui/blocks/overlays/CommandPalette.svelte:236-247` — `ul[role=listbox] > li[role=option] > button`, no `aria-activedescendant` on the input; `src/ui/blocks/layout/BottomNavBar.svelte:1290-1300` — `role="menu"` panel with `role="menuitem"` buttons, navigated by Tab only (intent documented at `:1279-1283`).
  **Symptom:** the palette announces each row twice and puts `aria-selected` on the `li` while activation belongs to the button; the More panel announces a menu, then Arrow/Home/End do nothing and focus is never moved in. In both cases the announced contract and the behaviour disagree.
  **Expected:** palette → one listbox with `aria-activedescendant` on the input (or plain buttons in a group); More → either a real menu pattern or `role="group"`.
  **Verify:** palette and More menu with a screen reader and arrow keys.

- [x] **U19 — Nested horizontal scroll in the provider comparison** _(visual)_

  **Where:** `src/ui/blocks/overlays/Onboarding.svelte:472-474` (`overflow-x-auto`) and the table's inline `min-width={110 + providers.length * 106}px`.
  **Symptom:** at popup width (~360px) the comparison is wider than the viewport, so picking a provider means panning a horizontally scrolling table inside the page's vertical scroller, with the radio in the header row scrolling away from its feature labels.
  **Expected:** one card per provider on narrow widths, or a sticky header during horizontal pan.
  **Verify:** onboarding at 360px wide.

---

## Checked and correct (do not "fix")

- Developer surfaces are gated behind `showDeveloperSettings` in the Settings nav (`SettingsView.svelte:3395-3438`); the Playground's `bunx serve` copy stays inside them. (Except where U13 notes Page Zoom ignores the gate.)
- Address deletion is soft (`local_deleted`) and the bulk path confirms when more than one address is affected (`src/features/address/address-bulk-ui.ts:105-155`); email deletion is local/restorable, so it needs no confirm.
- Default keybindings are unique and collisions are repaired deterministically (`shortcuts.ts:57-105`); duplicate recording is detected and names the conflicting action; reset-all is confirmed.
- `SubpageShell` is consistent (header, labelled back, reset only when a handler is supplied).
- `PostUnsubscribeDialog` has loading / failed / empty states, disables its footer while busy, and refuses to close mid-operation.
- Onboarding's step indicator is a localized `role="img"`, and the provider table uses `<th scope>` correctly.
- `Toggle` stops propagation, honours `disabled`, and respects reduced motion; reduced motion is also respected in the palette and dialogs.
- No hardcoded English found in the surfaces read.

## Not verified

Only static reads — nothing was exercised in a browser. U05, U06 and U19 are the three that need a running build to judge; the rest can be confirmed by reading the cited lines.
