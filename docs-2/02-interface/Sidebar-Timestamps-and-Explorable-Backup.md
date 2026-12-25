# Sidebar, mailbox times and explorable backups

Status: **IMPLEMENTED**, source-reviewed. Execution results are recorded below;
source contracts do not imply a successful live provider or VirusTotal request.

## REQ-WORKSPACE-001 — Sidebar controls

The header contains the logo button; collapse/expand now lives below the footer
preferences. Expanded branding shows the icon and 1Click title.
The same control works when minimised density, rather than manual collapse, owns
the icon rail: one activation restores expanded density and clears manual
collapse if needed. Both sidebar positions retain their existing icon direction.

The footer groups the language trigger before the existing theme toggle. All
eight choices use local flag artwork; expanded triggers add the upper-case
language code. This avoids Windows emoji-font and external-image failures.
The collapsed rail shows only the flag above the vertical theme toggle.
No separate visible label
is added. The existing LanguageSwitcher owns locale persistence and the existing
language catalogue; the sidebar does not duplicate the list. The dropdown is
body-portaled and bounded to the viewport. Arrow keys, Home/End, Enter/Space,
Escape and ordinary Tab navigation are available. Escape restores trigger focus.
The trigger is disabled while an asynchronous language change is completing.
Available codes derive from the registered locale loaders; native display-name
metadata is reused, with Intl-derived names/regions for future registered codes.

The compact rail is 104px wide with fine pointers and 128px with coarse pointers
to preserve the established rail width. Its theme choices retain the existing
vertical presentation below the language trigger; the expanded footer uses the
horizontal theme presentation. Navigation labels and nested sections remain
hidden in the rail. Header controls use 40px boxes; coarse sidebar controls retain
their 48px minimum.

Activity, Settings and About now form the bottom utility group with dividers
above and below. [Current detailed contract](Mailbox-Rows-Sidebar-and-Search-States.md).
Evidence: `SidebarNav.svelte`, `LanguageSwitcher.svelte`, `LanguageMenu.svelte`.

## REQ-WORKSPACE-002 — Indicator capability discovery

At WXT configuration/build time, `scripts/nav-indicator-capabilities.ts` uses the
shared Git-ignore-aware source lister and comment lexer, then the TypeScript AST,
to inspect the actual `navIndicators` producer objects in UI script blocks.

| Producer field        | Discovered display options |
| --------------------- | -------------------------- |
| `count`               | dot and count              |
| `dot` without `count` | dot only                   |
| Neither               | none                       |

There is no maintained list of capable page IDs. The generated JSON contract
contains only the keys found in producers. Currently the producer is Mailbox's
unread total in Footer. Adding an explicit producer changes the next build's
contract. Computed/spread producer objects fail discovery instead of being
silently guessed. `check-nav-flags` also rejects a stale generated artifact.

Customize Navigation Bar reads this contract and renders only the applicable
options. Unsupported pages keep their reorder controls but no indicator chooser.
Existing saved preference keys need not be deleted; a page without a producer
cannot render an indicator. Footer accepts a count or a boolean dot signal.

Evidence: `wxt.config.ts`, `scripts/check-nav-flags.ts`,
`src/config/nav-indicator-capabilities.json`, `NavbarOrderSettingsView.svelte`,
`Footer.svelte`. Regression: `nav-indicator-capabilities.test.ts` uses invented
future page names to prove discovery is not tied to current destinations.

## REQ-WORKSPACE-003 — Mailbox timestamps

Settings → Reading messages contains Mailbox time format with 12-hour and 24-hour choices.
`mailTimeFormat` persists as `12` or `24`; absent/invalid values use `24`.
It is included in settings backup/export and restore. A shared lazy store
subscribes to storage changes and discards its listener when unused, so changing
the preference updates mounted mailbox timestamps across extension surfaces.

`MailTimestamp` replaces cached `mail.time` text in both list renderings, the
hover preview, message reader, thread headers and verification history. A shared
one-second clock drives age and calendar changes while the document is visible,
and refreshes immediately when the user returns. Each row reformats only when
its displayed age tier/count, calendar date or relevant local offsets change;
locale, preference and message changes still update immediately. Formatting uses
the in-app locale and runtime local time zone, never a stored time-zone assumption.

| Age/calendar                       | Display                                                      |
| ---------------------------------- | ------------------------------------------------------------ |
| Less than 60 elapsed seconds       | localized New                                                |
| 60–3599 elapsed seconds            | complete elapsed minutes via narrow relative-time formatting |
| At least one hour, same local date | local hour and minute                                        |
| Previous local date                | localized Yesterday, then local hour and minute              |
| Earlier                            | abbreviated weekday and day of month                         |

12-hour formatting explicitly selects `h12`; 24-hour uses `h23`, including 00:00
at midnight. Local calendar dates are compared using their date components,
rather than assuming that every day lasts 24 hours. Numeric epoch seconds and
milliseconds are accepted. Missing, non-finite, negative, zero or invalid dates
show localized Time unavailable, with no invented current time.

The timestamp tooltip contains localized Received, full medium date, selected
time format, and a continuously updated relative age. The shared hover-tooltip
controller observes the hovered target's `data-tooltip` attribute while open,
so an age change is visible without moving the pointer; dismissal disconnects
that observer. Attachment and related-message/source previews and attachment
analysis dates use the selected format as well. A deleted row is shown
only when `local_only` is true and `server_deleted_at` is valid, no earlier than
receipt, and not in the future. `local_only_since` is a polling observation;
`local_deleted_at` is a local Bin action. Neither, nor `stored_at` nor estimated
expiry, is used as an actual server deletion instant. Existing providers do not
currently supply a verified deletion instant; their old messages therefore do
not gain a fabricated Deleted row. The optional explicit field survives display
mapping and backup storage.

The retention explanation is provider policy: it appears only for local-only
mail whose known provider declares a finite positive
`expiry.messageRetentionDuration`. It states that provider messages are
automatically deleted after that duration; it does not infer when a particular
message disappeared. The legacy mapper's default one-hour estimate is not used
as retention evidence. Unknown providers omit the explanation.

The cloud-offline icon is immediately before the timestamp with a 4px gap for
`local_only` messages. Live messages have no icon. The former list preview-line
icon and reader duplicate badge are removed; estimated expiry alone does not
make the new timestamp icon appear.

Evidence: `mail-timestamp.ts`, `mail-time-preference.ts`, `MailTimestamp.svelte`,
`MailTimeSettings.svelte`, `MailboxView.svelte`, `MailView.svelte`,
`VerificationHistory.svelte`, `email-mapper.ts`, `types.ts`, backup category and
import settings lists. Tests: `mail-timestamp.test.ts` at utility and component
levels, including zero/missing/future deletion fields and midnight/year rollover.

## REQ-WORKSPACE-004 — Sidebar address side menu

The selected mailbox address ends with a right chevron. Activation opens the
existing address search/list component as an external, body-portaled 320px panel.
It prefers the content-facing side of the sidebar, flips if space requires it,
and remains bounded/repositioned on viewport resize or scrolling. Both left and
right sidebars are supported. Search receives focus. Escape/outside press
dismisses; explicit dismissal restores trigger focus. Picking an address uses
the existing selection action, closes the menu, and navigates to Mailbox.
The existing status, provider and unread-count rows remain available.

Evidence: `SidebarNav.svelte`, `SidebarAddressPicker.svelte`, `anchored-flyout.ts`.

## REQ-WORKSPACE-005 — Explorable ZIP export and restore

The download export dialog offers JSON (default) and ZIP with the same category
and exclude-secrets selection. WebDAV continues using JSON. Export reads the
existing selected backup payload; it performs no new attachment download.

| Entry                                                           | Meaning                                                               |
| --------------------------------------------------------------- | --------------------------------------------------------------------- |
| `backup.json`                                                   | canonical restore file, including the existing integrity/key metadata |
| `index.json`                                                    | archive format/version and restore entry metadata                     |
| `settings/<key>.json`                                           | individual exported preference values                                 |
| `data/<key>.json`                                               | other selected records such as addresses, identities and rules        |
| `mail/<address>-<unique suffix>/inbox/<sequence>-<subject>.eml` | locally stored inbox messages                                         |
| Same address folder, `archived/`                                | locally archived messages                                             |

Address IDs resolve through the exported address records. Unicode-safe filename
sanitization removes path/control characters; unique address and message
sequences prevent collisions, including repeated subjects. Raw MIME is preserved
when available. Otherwise the existing EML synthesizer exports the stored body
and attachment metadata, not attachment bytes that were never stored.

Password protection remains optional in both formats. Protected ZIP uses
standard WinZip AES-256 AE-2 for **every entry**, never ZipCrypto. The supplemental
settings and EML copies are not left plaintext. Its canonical backup.json is also
the existing Argon2id/AES-GCM protected backup envelope, retaining wrapped master
key support for cross-install restores. The same entered password opens the ZIP
and resolves that inner restore envelope. Standard ZIP filenames remain visible;
the dialog discloses this and the need for an AES-compatible archive application.
Passwords are not persisted. Unprotected ZIP remains explicitly unencrypted.

Compression reuses fflate. Password encryption/ZIP metadata uses lazily imported
`@zip.js/zip.js` 2.24.0 core-custom, with workers disabled and precompressed
entries: no remote codec, worker blob or added WASM is needed. Plain archives use
the existing ZIP compressor. Archive input, canonical uncompressed restore entry
and base export materialization are bounded at 50 MiB, with at most 20,000 entries.
Protected exports also bound each replacement entry and the final ZIP at 50 MiB;
the encrypted canonical envelope can differ in size from the base JSON.
The canonical restore JSON has the same existing parsing/validation bounds.

Import accepts ZIP by file signature. It reads only the exact `backup.json`
entry; duplicate canonical entries, oversized data, unsupported compression and
invalid archives fail. No paths are extracted to disk, and supplementary files
are ignored for restore. Protected archives request the password through the
existing import dialog; invalid passwords keep the dialog open with a localized
failure. After successful decoding, the ordinary category preview, expiry policy,
merge/replace and key re-encryption pipeline remains authoritative. Supplemental
JSON/EML edits do not override the canonical restore data.

Evidence: `explorable-archive.ts`, `backup-actions.ts`, `ExportBackupDialog.svelte`,
`ImportBackupDialog.svelte`, `inbox-export.ts`, `export-filename.ts`, package and
lock manifests. Unit tests cover plain and AES ZIPs, all-entry encryption, wrong
passwords, Unicode/collision paths and canonical-only restore. An independently
generated fixture passed installed 7-Zip 26.02's encrypted archive integrity test.

## Pending-work repair carried forward

`MailSubject` separates generated prefix and original subject into text spans,
preserving both accessible text and the hover behavior. `EmailBody.onRendered`
notifies its owner after sanitized shadow content and zoom have been applied;
message-tab scroll restoration waits for that content instead of clamping to an
empty body. The existing tab-scroll browser regression remains enabled.

## Acceptance and execution evidence

`tests/e2e/sidebar-time-archive.e2e.ts` exercises header placement, language
switching, expanded/collapsed geometry, both sidebar positions, external picker
placement/dismissal, supported-only indicator choices, received/deleted timestamp
states, plain ZIP download and protected ZIP password/restore preview.
Native Chromium loads the installed extension bundle; the three-engine mirror
lane uses production target bundles with simulated extension APIs. Mirror results
are not native Firefox/Safari extension permission or background-worker evidence.

Verified on 2026-10-25:

- Full isolated unit suite: **4,031 passed, zero failed**, 357 files and 23,444
  assertions (`.wxt/workspace-unit-complete.log`).
- Typecheck: zero Svelte errors/warnings; TypeScript check passed across 909 files.
  Formatting/check passed across 1,451 files. All three production builds passed
  and were source-current, each reporting 4.27 MB (`.wxt/release-workspace-final.log`).
- Audit: **28/28 gates passed** (`.wxt/workspace-audit-complete.log`). The remote
  branch-protection gate reported its explicit skip because no repository remote
  was configured; this is not verification of GitHub branch settings.
- Native Chromium: **16/16 scenarios passed**, including protected ZIP export,
  wrong/correct password import, utility tabs and both sidebar positions
  (`.wxt/workspace-native-complete.log`).
- Three-engine mirror: the 48-scenario run passed 42 and exposed six sidebar
  boundary failures. After the shared placement repair, all six failed cases
  passed their targeted Chromium/Firefox/WebKit rerun
  (`.wxt/workspace-mirror-sidebar.log`). This is aggregate coverage with reruns,
  not a fresh single-run 48/48 result or native Firefox/Safari extension coverage.
- The final expanded/collapsed right-sidebar captures and 360×600 timestamp
  capture under `.wxt/workspace-native-complete/` were visually inspected: local
  British flag, language/theme order, adjacent header controls, and the offline
  icon before the timestamp are visible.
- Independent installed 7-Zip 26.02 verified the encrypted fixture's integrity.

Resolved follow-up: the German duration remaining after DE → EN switching was
traced to separate UI/time translation caches. The language loader now warms
both engines before publishing the new UI locale; the first-render unit check
and both native sidebar browser cases verify the correction. See the
[subsequent language/action contract](Label-Read-Export-and-Notification-Actions.md).
No successful live favicon or real VirusTotal
query is claimed; see [integration evidence](../03-architecture/Attachment-Reputation-and-Workspace-Tabs.md#acceptance-and-execution-evidence).
