# Naming Audit: `Account` / `inbox` / `address` / `mailbox`

Audit date: 2026-08-18. Goal: document the terminological split in the
codebase and propose a single consistent naming scheme.

---

## 1. The problem

Two distinct concepts are conflated under overlapping names. The main one -
_a disposable email address the user creates and receives mail at_ - is
referred to by **four different names** depending on which layer of the
codebase you are in:

| Term          | Where it lives                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`Account`** | The TypeScript type (`src/utils/types.ts:162`), UI components (`AccountCard`, `AccountSelectorBar`, `AccountSelectorDrawer`), feature actions (`removeAccount`, `archiveAccount`, `unarchiveAccount`, `restoreAccount`, `extendAccount`, `selectAccount`), helpers (`account-status.ts`, `account-tags.ts`)                                                                                                                                                                                                                              |
| **`inbox`**   | _Two meanings:_ (a) the address record in storage/messaging - storage keys (`inboxes`, `activeInboxId`, `archivedInboxOverflow`), message types (`createInbox`, `deleteInbox`, `archiveInbox`, `unarchiveInbox`, `restoreInbox`, `renewInbox`, `reauthenticateInbox`, `checkEmails`), feature folders (`features/inbox/`, `entrypoints/background/inbox/`), functions (`getInboxes`, `setInboxes`, `loadInboxes`, `deleteInbox`); and (b) the **mail collection** - the "Inbox" mail-list tab (`inbox.listTabs.inbox`) and `MailboxView` |
| **`address`** | User-facing views (`addresses`, `addressView`), view files (`AddressesView.svelte`, `AddressView.svelte`), the `Account.address` field, sender/recipient matching, `address-usage.ts`, and the UI copy ("Generate New Address", "Manage addresses", "Search addresses")                                                                                                                                                                                                                                                                  |
| **`mailbox`** | The primary mail-reading view (`mailbox`, `MailboxView.svelte`, `MailView.svelte`), `active-inbox-meta.ts` "Active inbox"                                                                                                                                                                                                                                                                                                                                                                                                                |

---

## 2. Evidence (measured)

Counts are grep-based over `src/` (`.ts` + `.svelte`), minus tests unless noted.

- `\bAccount\b` (type usage): **396** occurrences
  - `ui/views`: 105, `ui/blocks/account`: 80, `features/inbox`: 67,
    `utils`: 37, `entrypoints/background`: 25, `features/intelligence`: 4,
    `features/login-info`: 4
  - `Account` also appears in **18 test files**
- word `inbox` (any case): **3,297** occurrences
- word `address` (any case): **1,605** occurrences
- word `mailbox`: rare - only the mail-list view + a few comments
- `inboxId` in message shapes (`src/utils/types.ts`): **14** uses;
  `accountId` in message shapes: **0**
- Files named `*Account*`: 7 (`AccountCard.svelte`, `AccountSelectorBar.svelte`,
  `AccountSelectorDrawer.svelte`, `GeneratedAccountsView.svelte`,
  `account-status.ts`, `account-tags.ts`, plus the `ui/blocks/account/` dir)
- Files named `*Inbox*`: 13 (feature + background folders, `CreateInboxDialog.svelte`)
- Files named `*Address*`: 4 (`AddressesView`, `AddressView`, `address-usage.ts`)
- Locale sections: `account.*`, `mailManagement.*`, `inbox.*` all exist with
  overlapping content (e.g. `account.newMailAddress` vs
  `inbox.createNewInbox` vs `mailManagement.generateNewAddress`)

### The split in one picture

```
storage keys:    inboxes / activeInboxId / archivedInboxOverflow
message types:   createInbox / deleteInbox / archiveInbox / renewInbox ...
feature folder:  src/features/inbox/, src/entrypoints/background/inbox/
type + UI:       interface Account, AccountCard, AccountSelectorDrawer
feature actions: removeAccount / archiveAccount / unarchiveAccount / restoreAccount
views:           addresses / addressView, AddressesView, AddressView
mail list:       mailbox / MailboxView / MailView
```

So a single flow - "user archives a disposable email" - is spelled
`archiveAccount(account)` in the UI layer, `archiveInbox`/`inboxId` in the
messaging layer, `archivedInboxOverflow` in storage, and the resulting UI
screen is the `addresses` view.

---

## 3. Why the split exists

Historical accretion, not design:

- The **provider API layer** (Guerrilla Mail etc.) always used "inbox" for the
  mailbox, and the storage/messaging layers were built around that.
- The **UI layer** started with "account" for the card/selector components and
  "address" for the management pages (a "temporary address" reads naturally to
  users), then grew `Account` as the shared TS type.
- The **intelligence layer** (`features/intelligence/`) mostly adopted "inbox"
  (`inbox-lifecycle.ts`, `active-inbox-meta.ts`) but with `address-usage.ts`.

---

## 4. Proposed scheme

**Pick ONE term for the domain concept and use it everywhere.**

The key insight (from review): the codebase actually contains **two distinct
concepts** - the _address record_ (the disposable email you create) and the
_mail collection_ (the emails received at it). The storage/messaging layer
conflated them under `inbox`. Separating them is the whole point of the
rename; do not collapse them into one word.

### Recommendation (corrected): **`address`** is the single domain term for the

record - NOT `inbox`. An earlier draft recommended `inbox`; that was biased
by term frequency (storage/messaging already use `inbox`) and by the desire
to avoid migrating persisted keys. It is wrong on semantics:

- The record has **five states** (active / expired / archived / deleted-bin /
  tagged-labeled). "Inbox" only describes the _live mail_ state; an archived
  or binned record is not an inbox. "Address" is state-agnostic.
- The UI **already calls the record "address"** everywhere: `Generate New
  Address`, `Search addresses`, `No addresses found`, `Manage addresses`,
  `New Mail Address`, `Reorder address`, `Hold an address to multi-select`,
  view ids `addresses` / `addressView`, files `AddressesView`/`AddressView`.
- "Inbox" is **already taken** in the UI to mean the _mail list_ - the
  `inbox.listTabs` filter (`Inbox / All / Archived / Bin / Saved Offline`)
  and `MailboxView`. Naming the record "Inbox" would collide with that.

The storage/messaging layer conflated the two concepts under `inbox`
(storage key `inboxes` holds address _records_; message `createInbox` creates
an _address_). The fix is to align the type + UI layer to the existing
user-facing term, and treat `inbox`/`mailbox` as the mail-collection concept
only.

### Target vocabulary (corrected)

| Concept                             | Single name                                      | Examples                                                                  |
| ----------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------- |
| The disposable email record         | **`Address`** (or `TempAddress`)                 | `interface Address`, `AddressCard`, `address-status.ts`, `archiveAddress` |
| The record's id                     | `addressId` (or keep `inboxId` as protocol-only) | message shapes                                                            |
| The record's raw email string       | `address`                                        | `addr.address`, `Email.from`                                              |
| The mail list / reader view         | `mailbox` + "Inbox" tab                          | `MailboxView`, `inbox.listTabs` (unchanged)                               |
| User-facing pages about the records | `addresses`                                      | `AddressesView`, `AddressView` (unchanged)                                |
| Saved-login / credential profiles   | `loginInfo` / `credentials` (unchanged)          | `GeneratedAccountsView` → `GeneratedCredentialsView`? (see below)         |

### Concrete rename set (if approved)

**A. Type + UI layer (`Account` → `Address`)** - the big one:

- `interface Account` → `interface Address` (or `TempAddress`, see caveat
  below) in `src/utils/types.ts`; `AccountStatus` → `AddressStatus`
- `AccountCard.svelte`, `AccountSelectorBar.svelte`, `AccountSelectorDrawer.svelte`
  → `AddressCard.svelte`, `AddressSelectorBar.svelte`, `AddressSelectorDrawer.svelte`
  (and the `ui/blocks/account/` dir → `ui/blocks/addresses/`)
- `account-status.ts` → `address-status.ts`, `account-tags.ts` → `address-tags.ts`
- `selectAccount`, `removeAccount`, `archiveAccount`, `unarchiveAccount`,
  `restoreAccount`, `extendAccount`, `toggleAutoExtend(account…)` →
  `selectAddress`, `removeAddress`, `archiveAddress`, `unarchiveAddress`,
  `restoreAddress`, `extendAddress`, `toggleAutoExtend(address…)` - aligning
  the UI actions with the `addresses` view ids and the UI copy.
- Caveat: `Account.address` → `Address.address` is redundant; if that is
  undesirable, use `TempAddress` (matches "1Click Temp Mail" branding and
  README "temporary email addresses").

**B. Locale keys** - the largest pure-churn item:

- `account.*` section → `inbox.*` (merge with the existing `inbox.*` section)
- Update ~8 Svelte files referencing `$t('account.…')`
- `check-translations` + all 8 locale files must be updated in the same change
- `mailManagement.*` → merge into `inbox.*` as well (it is the same concept:
  "mail management" = inbox management)

**C. Protocol layer - decide one of two options:**

- **Option 1 (align protocol):** rename storage keys `inboxes` → `addresses`,
  `activeInboxId` → `activeAddressId`, `archivedInboxOverflow` →
  `archivedAddressOverflow`, and message types `createInbox` → `createAddress`,
  `deleteInbox` → `deleteAddress`, `archiveInbox` → `archiveAddress`, etc.
  Requires a **read-time migration** for persisted data (the codebase already
  tolerates field drift via `status` vs `accountStatus`; add a similar
  fallback). Higher churn, fully consistent.
- **Option 2 (keep protocol, document):** leave `inboxes` / `activeInboxId` /
  message types as-is and document that `inbox*` is _protocol-only_ while the
  domain + UI term is `address`. Zero migration, but the split remains in the
  background/storage layer.
- `mailbox` / `MailboxView` / `MailView` and the "Inbox" mail-list tab -
  distinct concept, unchanged.
- `GeneratedAccountsView` (the saved-login vault): rename to
  `GeneratedCredentialsView` **only if** the team also wants the "accounts"
  word gone entirely; it currently manages `SavedLogin`/credentials, not addresses.

---

## 5. Migration plan & risks

1. **Ship the type rename first** (`Account` → `Inbox`) as its own commit so
   `git` blame/history stays readable. ~396 references, mechanical.
2. **Rename UI components + action functions** in a second commit (the
   `ui/blocks/account` dir, `account-status.ts`, `account-tags.ts`,
   `*Account*` functions). Verify against `bun run typecheck`.
3. **Locale merge** last (`account.*` + `mailManagement.*` → `inbox.*`),
   updating all 8 locale files + running `bun run check-translations`.
4. **Do NOT rename storage keys or message types** - they are persisted
   protocol and already use `inbox`.

Risks / gotchas:

- `AccountStatus` type is used in storage payloads; if the persisted
  `accountStatus` field name changes, add a migration. Prefer keeping the
  **field name** `accountStatus` while renaming only the TS type, or migrate
  on read (the codebase already tolerates `status` vs `accountStatus`).
- `features/account/` was already renamed to `features/tags/` earlier today;
  no remaining `features/account` references.
- Biome import sorting will flag reordered imports after component renames -
  run `bun run check` and auto-fix.
- The `Account` type is imported by **18 test files**; update those in the
  same commit.

---

## 6. Alternative schemes considered

- **Pick `inbox` (earlier draft)**: biased by term frequency (3,297) and by
  avoiding storage migration. Rejected: "inbox" only describes the live-mail
  state (not archived/bin/labeled), and it collides with the existing
  mail-list "Inbox" tab meaning.
- **Pick `mailbox`**: would collide with the existing `mailbox` view id and
  `MailboxView` mail list. High confusion, low gain.
- **Keep `Account` and rename everything else to it**: renaming the storage
  keys + message types + persisted data to "account" is the most invasive
  and moves _toward_ the most misleading term (an account implies
  credentials, which this extension already models as `Identity` and
  `SavedLogin`).

---

## 7. Decision needed

- [ ] Approve **`address`** (or `TempAddress`) as the single domain term
      (corrected recommendation)
- [ ] Approve the three-phase migration (type → UI/components → locales)
- [ ] Decide the protocol layer: Option 1 (rename storage keys + message
      types with migration) or Option 2 (keep `inbox*` as protocol-only)
- [ ] Decide `AccountStatus` field: keep `accountStatus` field name
      (recommended) or migrate to `status`/`addressStatus`
- [ ] Decide whether `GeneratedAccountsView` also gets renamed
