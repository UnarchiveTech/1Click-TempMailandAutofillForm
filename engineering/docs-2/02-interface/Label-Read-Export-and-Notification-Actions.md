# Language, label, read-state, export and notification refinements

Status: **IMPLEMENTED**, with execution evidence below. This supplements the
[workspace contract](Sidebar-Timestamps-and-Explorable-Backup.md) and supersedes
its unresolved German-duration observation. Existing tag behavior is retained.

## REQ-MAILV11-001 — Publish matching duration translations

The UI and time helpers have separate translation engines. `loadLocale` now
awaits both the full UI dictionary and the minimal time/background dictionary
before registering/publishing the new Svelte locale. Thus the first render
after German → English sees English duration units without waiting for a
countdown tick. The minimal engine remains the only dictionary dependency of
background time helpers; this does not inline full UI dictionaries into the
service worker. Existing storage persistence and document language/direction
updates remain in `setLanguage`.

Arabic `nav.mailbox` now equals `inbox.title`: `صندوق البريد`. The terminology
checker has a mailbox-destination group anchored on `inbox.title`, applying to
all locales. It does not equate unrelated uses of the word mail.

Evidence: `src/utils/i18n/i18n.ts`, `scripts/check-terminology-drift.ts`, Arabic
dictionary; `language-duration-switch.test.ts`, terminology tests and sidebar
browser assertions immediately after the language control becomes enabled.

## REQ-MAILV11-002 — Mailbox selection and unread cues

The mailbox publishes Mark as read and Mark as unread in addition to its
existing archive/restore, star, label and delete actions. Both choices remain
available regardless of whether the selected messages currently mix read states.
The shared strip lays mailbox actions out in rows of at most three fitted
buttons. Other list surfaces retain their existing action grouping. Each action
has an explicit accessible label even when responsive fitting hides its text.

Read-state actions resolve the entire selection, including the originating
inbox of each cross-mailbox result. They enqueue one batch through the existing
read-state queue, await its serialized flush, reload without switching inbox,
then deselect and report success. Failure logs and shows the standard localized
failure toast while retaining selection. They do not fetch a provider to mark
mail read, and do not replace the read-state map with an unlocked snapshot.

Only mailbox list timestamp consumers opt into `MailTimestamp.showUnread`
(default false). An unread message displays a 6px dot in current metadata ink,
4px after its time, with an accessible Unread name. Read messages omit it.
Reader/thread metadata, verification history and previews do not gain duplicate
unread dots. Cloud-offline remains before the time.

## REQ-MAILV11-003 — Individual label icons

Two official Google Material Symbols Outlined geometries enter the shared icon
catalog: `newLabel` (upstream `new_label`) and `label`. The selection-strip label action
uses `newLabel`; Organize's Labels tab uses `label`. Address Add tags retains
its hash glyph. These are separate nouns and separate icons.

`EmailLabelDef` is `{ name: string, color: string, icon?: KnownIconName }`.
Legacy definitions without `icon` remain valid. Rendering resolves names
case-insensitively and defaults missing/invalid icons to `label`. Invalid icon
strings cannot introduce SVG or HTML. Normalized catalog writes preserve valid
icons. Rename and color edits preserve the selected icon; labels that existed
only in message assignments gain a catalog definition when edited.

`LabelIconPicker` is a reusable fieldset with a localized legend, twelve
localized icon choices, native buttons, `aria-pressed`, shared applied/hover
surfaces and 44px minimum targets. Its wrapping grid uses
`repeat(auto-fit, minmax(2.75rem, 1fr))` and a 4px gap. Choices are Label, Star,
Mail, Person, Shield, Warning, Clock, Document, Image, Code, Ticket and Archive.
An imported valid catalog icon outside these choices is retained unless changed.

Organize offers the picker for both create and edit. The mailbox and reader
multi-label dialogs offer a separate picker for **each newly typed label**;
existing labels keep their catalog icon. Existing label edits remain available
through Organize. Message badges and list label chips display the selected icon.
Each new-name binding supplies an explicit `label` fallback through its getter;
binding an undefined map entry directly to a Svelte prop with a default caused
a runtime error during the first browser pass and is covered by the create-two
browser regression.
`Badge` adds a `label` visual variant sharing tag colors but showing its icon
without a hash. Its existing `tag` variant keeps the literal hash and does not
change address-tag presentation.

The catalog is included in Settings backup and restore, including ZIP's settings
copy. Import normalizes icon references. This addition does not claim that every
historical local storage key is part of a curated backup.

Evidence: `email-label-catalog.ts`, shared picker/Badge/Icon, OrganizeView,
MailboxView, MailView, backup-actions; catalog, backup and browser regressions.
New copy is preserved in [locale supplement](copy/label-notification-locales.json).

## REQ-MAILV11-004 — Expiry notification actions

The warning/expiry card offers up to two buttons when
`notifications.onButtonClicked.addListener` exists:

1. Renew now, or Extend now according to the provider DSL's `renewalLabel`.
2. Open inbox.

Renewal is offered only when automatic renewal is off, an operation is declared
and supported, and the address is not deleted. Provider-managed/automatic-only
operations are excluded. Explicitly unsupported post-expiry recovery and elapsed
known recovery windows exclude the action; omitted recovery metadata stays
unknown, rather than a guarantee of success. A renewed-success card is open-only.
Unavailable button events yield a basic clickable card. If creating a card with
buttons is rejected, the shared notification helper logs the failure and retries
once without buttons; fallback failure is also logged.

Notification IDs encode the address ID and action layout, so worker restarts do
not lose button interpretation. Legacy expiry IDs still open their address.
Replacement cards retire the previous alternate-layout card. Body clicks always
open the corresponding inbox; they never renew implicitly.

The renewal button re-reads the local address and checks capabilities again.
The batch renewal writer repeats that eligibility check **inside the address
lock**, preventing a stale notification from renewing after automation was
enabled elsewhere. It performs one renewal, without enabling auto-renew.
A manual archive remains archived with its metadata/mail placement; a recovered
automatic archive returns to active. Failure logs and reports a localized error;
the inbox opens for inspection. Open routes set `activeAddressId` and use the
existing extension handoff. Missing/deleted addresses are inert.

Browser scope: [Chrome's notification options](https://developer.chrome.com/docs/extensions/reference/api/notifications)
allow up to two buttons. [Mozilla's options reference](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/notifications/NotificationOptions)
documents Firefox's basic-notification limitation. The code detects APIs rather
than assuming a browser brand. No native Safari notification-button capability
or actual OS rendering is claimed by unit/mirror tests. The standard options
offer no arbitrary form/inline-reply UI or unlimited action buttons; richer
controls remain in the extension after opening the inbox.

## REQ-MAILV11-005 — Speculative export preparation

Opening Export defaults to all existing export categories. Once the vault check
finishes and controls have painted, a 300ms debounce starts both JSON and ZIP
preparation for the current choices. Password-protected preparation waits for a
valid-length password with matching confirmation. Locked secret-bearing exports
are not warmed. No file is downloaded or uploaded by preparation.

The cache belongs to the dialog, holds at most two format variants and is never
persisted. Category, exclude-secrets, password and format determine reuse. Relevant
storage/index/mail-bag changes invalidate it; unrelated diagnostic writes do not
restart compression. Vault-key/config changes in local or session storage
invalidate preparation and recheck lock state. An in-flight stale result must
prepare again instead of returning the old snapshot. Failed warmups are evicted
so an explicit export can retry. Close disposes the cache and storage listener.

The final Export button still validates choices/password/vault access and is the
only download trigger. If work remains, it awaits the matching preparation.
It enters the processing state before the asynchronous vault recheck, preventing
duplicate clicks; vault failure/refusal returns through the ordinary error path.
WebDAV keeps its existing explicit upload path. This is asynchronous preparation
in the dialog's extension-page context, **not** a persistent service-worker job
that survives closing the popup. ZIP compression itself uses the existing codec;
there is no promise that compression of a large mailbox is instantaneous.

## Acceptance and execution evidence

| ID             | Requirement                                                    | Evidence                                                                                                         |
| -------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| AC-MAILV11-001 | First render has matching duration units after DE → EN         | Unit subscription reads duration at locale publication; sidebar browser regression                               |
| AC-MAILV11-002 | Both read actions affect every selected message                | Selection vocabulary/unit checks; `label-read-actions.e2e.ts` toggles two records both ways                      |
| AC-MAILV11-003 | Dots follow time only for unread list rows                     | Mounted timestamp component tests and browser list assertions                                                    |
| AC-MAILV11-004 | Each label keeps its own icon                                  | Catalog merge/invalid/legacy tests, settings backup round-trip, browser create-two/edit-one journey              |
| AC-MAILV11-005 | Notification action scope survives restarts and stale settings | ID/policy tests, one-shot renewal tests, unsupported-button fallback test                                        |
| AC-MAILV11-006 | Prepared export cannot return stale data                       | Cache reuse/in-flight invalidation/failure/disposal tests; existing plain/encrypted ZIP browser restore journeys |

Verified on 2026-10-25:

- Full isolated unit suite: **4,050 passed, zero failed**, 362 files, 23,595
  assertions (`.wxt/labels-notifications-unit-final.log`).
- Typecheck: zero Svelte errors/warnings and no TypeScript errors across 917
  files. Formatting/check passed; all Chrome, Firefox and Safari production
  builds passed and were source-current, each reporting 4.28 MB
  (`.wxt/labels-notifications-complete-build.log`).
- Audit: **28/28 passed** (`.wxt/labels-notifications-audit-complete.log`). The
  remote branch-protection gate explicitly skipped its remote query because no
  repository remote was configured; no GitHub settings verification is implied.
- Native Chromium: **8/8 browser scenarios passed** with the actual extension
  bundle and isolated demo storage (`.wxt/labels-notifications-native-final.log`).
- Production UI previews: **24/24 passed in one final run**, the same eight
  scenarios in Chromium, Firefox and WebKit
  (`.wxt/labels-notifications-mirror-final.log`). Extension APIs in these preview
  lanes are simulated; they are not native Firefox/Safari permission tests.
- Visually inspected and retained: [selection strip and unread dots](../05-traceability/evidence/label-read-actions/mail-selection-read-actions.png),
  [label icon picker](../05-traceability/evidence/label-read-actions/label-icon-library.png),
  [English duration immediately after switching back](../05-traceability/evidence/label-read-actions/english-status-after-switch.png).

Expiry-button layout, decoding, eligibility, stale settings, archive preservation
and unsupported-button fallback are covered with isolated API/provider responses.
Actual OS notification presentation and a live renewal initiated from its buttons
remain **UNVERIFIED**. No real external attachment upload or live reputation
query was performed by this work.
