# Mail workspace and restore browser assertions

**IMPLEMENTED, source-reviewed:** all bodies in ten e2e files: `backup-import-local` (197 lines), `inbox-lifecycle` (146), `shared-undo-generation` (94), `shortcut-settings-nav` (86), `extension` (560), `otp-auto-copy` (91), `verification-history` (180), `message-tabs` (229), `selected-features` (264), and `organize-address-ux` (168). Their 52 declaration sites expand to 62 cases per project, before conditional skips. The Organize file's earlier label/order review is corroborated here rather than claimed as a new feature. These are assertion specifications, not fresh test results. No browser, backup, clipboard or application operation was performed.

Read [preview transport](Browser-Preview-Transport-and-Assertions.md) for native versus simulated APIs, [mailbox behavior](../02-interface/Mailbox-Workspace.md), [message reader](../02-interface/Message-Reader.md), [backup semantics](Backup-Import-and-Encryption-Assertions.md), and [profiles/clipboard](../01-product/Profiles-Activity-and-Clipboard.md) for the actual product contracts.

## WORKSPACEASSERT-001 — Conditional private backup audit

The single import case skips unless `BACKUP_AUDIT_FILE` is supplied, uses a 120-second timeout, and reads that external JSON only when run. This review did not open any private backup. It requests Chromium resolver rules mapping all hosts to not-found; mirrored Firefox/WebKit fixtures do not honor Chromium launch arguments, so this is not proof of universal network isolation. Native service-worker traffic is not generally proven isolated by page routing either.

It opens an unseeded app page at 1440×1000, enables logging, reloads, navigates from onboarding to Import, supplies the file, checks preview, continues, confirms import and waits up to 60 seconds for completion. It writes preview/complete/mailbox screenshots and `result.json` in its audit output directory when run. Captured page errors are represented by names rather than their messages. There is no enclosing cleanup that guarantees page closure after every assertion failure.

Expected identities and logins are compared by ID and expected fields, excluding identity custom passwords and login password/TOTP secrets; counts and difference collections are asserted. Selected identity/provider/language must survive and active address ID must resolve. `droppedLoginPasswords` is recorded, not asserted to be zero. This is not an exact ciphertext or secret round-trip assertion.

Expected `storedEmails` owners are resolved against the imported index case-insensitively, then ID-scoped bags are inspected. Each expected message's fields and bag length are compared; this is not a comprehensive oracle for every archived input bag. After completion and returning to mailbox, the test expects the sum of **active** bags to be zero. That expectation depends on its particular private fixture's expiry/archive state; it is not a universal rule that import empties active mail.

It asks for archived-inclusive detection rescan, checks success and scanned count against compared message count, then combines active/archived bags per expected owner. Final assertions require total count, cached OTPs either retained or invalidated, no changed OTP mismatch, and detection under 5 seconds. Magic-link count is only recorded. Invalidating an old OTP is allowed; no complete new detector oracle or real provider fetch is established.

## WORKSPACEASSERT-002 — Basic lifecycle and broad extension smoke

Four lifecycle cases operate on demo data: create changes the active address to another `@example.com` value; a second case observes drawer rows grow from one to two after reopening; simulation increases All from one to two; and keyboard-opening a GitHub message exposes body/code. Clicking the OTP badge does not read the clipboard back. Reopening a drawer is not a process restart or storage durability test.

The 29 broad `extension.e2e.ts` bodies include five popup, two sidepanel, one app-render, two navigation, two mail, one custom-label, four address/simulation, one onboarding, two accessibility, one keyboard, two CSS, three signup-fixture, two OTP-fixture and one localhost-demo cases.

Render checks require children/title or attached navigation and a small population of buttons; they can succeed with incomplete content. Popup width checks use 400×600. One page-error case discards messages containing `storage`, `chrome` or `browser` before requiring the remaining critical errors to be empty; it is not a zero-error assertion. The later standalone message-tabs bootstrap case captures all page errors for that different scenario.

Mail checks use seeded address/message data. Label creation asserts one custom tab and visible matching message. One create-address smoke body requires an `@example.com` string already present in the seed, without asserting it changed; the stronger lifecycle case above closes that particular ambiguity. Simulate paths use forced More clicks and fixed 400ms waits.

The XS action-row cases inspect the address selector and sheet: tier, interior fit, 40px creation action, four 56px actions, font at least 12px, icon at least 16px, internal gap at least 3px, first/last edge fit within 1px and near-equal measured gaps matching CSS. Sheet sticky actions additionally expect S tier, 12px column gap and 40px height. These are the expected states of those fixtures, not evidence for every proportional fitting state or symmetric outer insets. Fonts and finite animations are awaited.

Accessibility checks are finite: buttons inside `#app` with display/visibility and positive width need text or a nonempty labeling/title attribute. They do not compute accessible names, resolve `aria-labelledby`, inspect every portal or test other interactive roles. A rounding test accepts fewer than 20 `rounded-lg` occurrences in the app HTML; its title does not make that zero mixed rounding. Three Tab presses yielding an interactive tag do not establish complete keyboard access. Nonempty theme primary and existence of a `rounded-xl` button are source/style smoke assertions, not pixel review.

Signup and OTP fixture cases directly count/fill ordinary inputs, including six one-character OTP boxes. They do **not** invoke extension discovery/autofill. The localhost demo case checks title/email visibility only.

### Confirmed stale onboarding assumption

The broad onboarding body clears storage, handles two provider URL patterns, advances to provider choice, then looks for **Create My First Address** and clicks without selecting a provider. Current active code initializes `selectedProvider` empty, requires a radio selection, disables creation while none is selected, and translates the button to **Create address**. Thus those assumptions conflict with the current source contract. This documentation task leaves the test unchanged and does not infer a passing result. Its two route patterns also do not cover every configured instance endpoint.

## WORKSPACEASSERT-003 — Cross-page undo, badge and settings navigation

One badge case seeds the same message ID in two inboxes, legacy and scoped read markers, and stale zero unread metadata; it polls `chrome.action.getBadgeText({})` for `1`. The reviewed preview adapter provides badge setters but **not `getBadgeText`**. Native and mirror outcomes must therefore be reported separately; a shared scheduled test is not proven API parity.

The undo case archives one selection in an app tab, records the shared revision token, archives another selection from a popup HTML tab in the same context, and requires a different token. Clicking the old Undo must show newer-change feedback while both addresses remain archived. The second page is closed in `finally`. It tests two views sharing context, not a service-worker restart or independent browser race.

Two shortcut-settings cases blur the active element, open `?`, and use its gear. Popup requires the exact width-wrapper CSS class and then settings subtitle, System & navigation heading and first Edit action. Wide app requires a docked detail with shortcut content. The wide comment mentions a settings hub in the main pane, but no explicit main-hub assertion proves it; neither case edits a binding.

## WORKSPACEASSERT-004 — OTP copying and verification browsing

The positive auto-copy case opts GitHub in, simulates demo mail, brings the page forward and polls clipboard text for the expected OTP. Its toast must signal copying without containing the code. The negative case opts a different domain in, empties the clipboard, simulates mail, waits a fixed 1.5 seconds, and checks a different value/no auto-copy toast. A failed clipboard read is converted to the empty string: this can satisfy the negative condition, while the positive exact-value condition cannot. No OS purge deadline or real mail delivery follows from either body.

Verification history seeds two recipient addresses, four GitHub codes one to four minutes old and one code for the second recipient. At 360×600, current view starts with two items; Earlier expands to five items in two groups, first containing four. Website mode produces one website group with two recipient headings. Summary Enter collapses/reopens; selected mode is persisted and survives reload, document does not overflow by more than 1px, and opening the second recipient's source navigates to its inbox/message.

The expiry body seeds an older explicit-long-lived code and a newer short-lived code, selects the newer, then advances wall-clock time six minutes. No current code may reappear: history calls the older item Earlier and the newer Expired. It then saves a 15-minute setting. This checks non-resurrection of a superseded code in that fixture; it does not cover all timing ranges, magic links or recomputed expiry after changing the preference. Its clock reset uses then-current `Date.now()`, not an assertion of exact original clock restoration.

## WORKSPACEASSERT-005 — Message tabs and selection-driven reader collapse

Four declaration sites expand to seven cases: one bootstrap, four combinations of width 1000/1440 and English/Arabic, one compact reader and one colliding-ID case. The bootstrap opens a fresh popup page, captures all page errors before seed/reload, requires navigation and no errors, and closes in `finally`.

Each width/language case seeds six long messages. It opens two tabs, sets first-reader scroll to 350 and checks restoration **above 300**, prevents a duplicate tab on reopen, uses direction-appropriate arrows to focus/select the second, then Delete to close it and select the first. Divider collapse removes the tab-row DOM; expanding restores tab and scroll. At width 1000 only, Select all temporarily hides the reader and expand button; deselection restores both and scroll. The 1440 branch does not repeat that selection case.

Opening all six must overflow the tab list; the overflow combobox can select the first. Archiving its message closes only its tab, leaving five; closing remaining tabs focuses the panel. Screenshots are capture statements, not reference comparisons. Compact popup opens a reader without a tab row.

The colliding-ID case opens ID 42 from each of two inboxes, requires two tabs and two scoped read markers, then switches to the first reader while the active inbox/list stays the second. Marking first unread closes its tab and preserves the other's read state. Removing the remaining bag removes its tab/reader and reload preserves that absence. Despite a comment about another surface, removal is executed from the **same page**; it is not a separate-context writer test.

## WORKSPACEASSERT-006 — Related messages, clipboard policy and Organize handoffs

`selected-features` has four declaration sites expanding to seven cases. Its three-shell timeline case includes current and archived matching messages, excludes deleted/unrelated sender-domain cases, narrows Security to one, tests no-match and query clear, and opens a source. First Escape returns from source, second closes the dialog/restores opener focus. Holding Shift+/ shows discovery and releasing hides it; `?` toggles the full cheat sheet and typing `?` in search suppresses it. A comment mentioning window blur is not backed by a blur simulation in this body.

A separate case seeds purge-queue deadlines directly: automatic countdown with `aria-live=off`, then retry/awaiting-verification copy, then removal hiding the banner. It does not copy or clear an OS clipboard. Two appearance cases use dark English and light Arabic, require one related message, direction and no horizontal overflow greater than 1px, and capture screenshots; they do not assert actual dark palette values. A password-copy case installs a page-local in-memory clipboard, sets nine-second privacy, copies and checks a single hash-only queue entry with exactly 9000ms deadline and no plaintext in queue/countdown. Disabling purge and copying empties the queue/banner. This proves the scheduled data contract if run, not a successful timed native clipboard clear.

`organize-address-ux` has two sites over three shells. Addresses seeds one tagged hour-lived and one ten-minute-lived inbox plus a remembered shop. Expiry sorting puts the second first and disables drag; Custom restores first position. Has tags filters to one and removing its chip restores two. Lifecycle disclosure opens with Enter; a remembered-site action navigates to Sites with shop search/expanded card.

The Organize body searches a linked address, opens/closes tag usage, verifies label no-match/clear and linked message handoff, then edits and reapplies a saved filter so the mailbox search becomes `verification`. These are finite navigation/filter cases, not all operations of every tag/label/filter modal. Existing product and earlier label/order contracts remain authoritative for mutation semantics.

## WORKSPACEASSERT-007 — Acceptance and evidence limits

| Test ID                | Requirement         | Preconditions and steps                | Expected result and boundary                                                                                   |
| ---------------------- | ------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| AC-WORKSPACEASSERT-001 | WORKSPACEASSERT-001 | Conditional private import             | Skip without path; selected records/expected fields compared, secrets excluded; no private file inspected here |
| AC-WORKSPACEASSERT-002 | WORKSPACEASSERT-001 | Return from import to mailbox          | Active mail zero belongs to fixture expiry/archive assumptions, not every import                               |
| AC-WORKSPACEASSERT-003 | WORKSPACEASSERT-001 | Archived-inclusive rescan              | Counts, cached retain-or-invalidate, no mismatch, under 5s; link count recorded only                           |
| AC-WORKSPACEASSERT-004 | WORKSPACEASSERT-001 | Chromium resolver arguments            | No universal mirror or service-worker network-isolation claim                                                  |
| AC-WORKSPACEASSERT-005 | WORKSPACEASSERT-002 | Create/reopen/simulate/open            | Demo-only address/count/body facts; OTP click lacks clipboard readback                                         |
| AC-WORKSPACEASSERT-006 | WORKSPACEASSERT-002 | 29 broad smoke bodies                  | Body/title/finite population and finite fixture outcomes, not full feature coverage                            |
| AC-WORKSPACEASSERT-007 | WORKSPACEASSERT-002 | Popup page errors                      | Broad smoke filters browser/storage strings; separate bootstrap checks its own all-error list                  |
| AC-WORKSPACEASSERT-008 | WORKSPACEASSERT-002 | Selector/sheet action metrics          | Exact fixture heights/gaps/tier, no all-state responsive proof                                                 |
| AC-WORKSPACEASSERT-009 | WORKSPACEASSERT-002 | Onboarding smoke against active source | Old label/implicit selection conflict recorded; no source/test edit or passing claim                           |
| AC-WORKSPACEASSERT-010 | WORKSPACEASSERT-002 | Accessibility/CSS/fixture smoke        | Finite name attributes/Tab steps/direct fills, no detector or complete accessibility certification             |
| AC-WORKSPACEASSERT-011 | WORKSPACEASSERT-003 | Two colliding IDs and badge read       | Native polling requires API absent in current preview adapter                                                  |
| AC-WORKSPACEASSERT-012 | WORKSPACEASSERT-003 | Archive in two pages then old Undo     | New revision blocks old snapshot, both remain archived, no restart/race proof                                  |
| AC-WORKSPACEASSERT-013 | WORKSPACEASSERT-003 | Cheat-sheet gear in compact/wide       | Named settings/detail visible, not binding edit or all main-pane assertions                                    |
| AC-WORKSPACEASSERT-014 | WORKSPACEASSERT-004 | Positive and negative OTP auto-copy    | Positive exact clipboard; negative read-failure/fixed-wait limitation explicit                                 |
| AC-WORKSPACEASSERT-015 | WORKSPACEASSERT-004 | History/address/website/source actions | Exact finite grouping, reload preference and source navigation                                                 |
| AC-WORKSPACEASSERT-016 | WORKSPACEASSERT-004 | Advance six minutes                    | Superseded older code stays Earlier; no stale current resurrection                                             |
| AC-WORKSPACEASSERT-017 | WORKSPACEASSERT-005 | Four width/language tab scenarios      | Scoped tabs, arrow/Delete, scroll over 300, collapse/overflow/close behavior                                   |
| AC-WORKSPACEASSERT-018 | WORKSPACEASSERT-005 | Selection while split                  | Temporary collapse tested at width 1000 only                                                                   |
| AC-WORKSPACEASSERT-019 | WORKSPACEASSERT-005 | Same ID in two inboxes and bag removal | Scoped read/tab identity; same-page removal, reload absence                                                    |
| AC-WORKSPACEASSERT-020 | WORKSPACEASSERT-006 | Related timeline and discovery         | Deleted/unrelated exclusions, filters/source/Escape/focus; no blur assertion                                   |
| AC-WORKSPACEASSERT-021 | WORKSPACEASSERT-006 | Appearance and seeded countdown        | Direction/width/status text, no palette or actual purge proof                                                  |
| AC-WORKSPACEASSERT-022 | WORKSPACEASSERT-006 | Password copy with nine-second policy  | Hash-only 9000ms schedule and disabled queue removal with fake clipboard                                       |
| AC-WORKSPACEASSERT-023 | WORKSPACEASSERT-006 | Addresses/Organize shell scenarios     | Named sort/filter/disclosure/usage/site/saved-search transitions                                               |
| AC-WORKSPACEASSERT-024 | WORKSPACEASSERT-007 | Reproduce suite ownership              | Ten full files, 52 declaration sites/62 expanded cases; no execution inferred                                  |

## Source evidence

All paths below are repository-relative evidence, not required external dependencies for understanding the specification: `tests/e2e/backup-import-local.e2e.ts`, `inbox-lifecycle.e2e.ts`, `shared-undo-generation.e2e.ts`, `shortcut-settings-nav.e2e.ts`, `extension.e2e.ts`, `otp-auto-copy.e2e.ts`, `verification-history.e2e.ts`, `message-tabs.e2e.ts`, `selected-features.e2e.ts`, `organize-address-ux.e2e.ts`. The stale onboarding assumption was corroborated at `src/ui/blocks/overlays/Onboarding.svelte` selected-provider initialization/radio/action and `src/locales/en.json` `onboarding.createFirstAddress`. Badge adapter scope is from the complete `src/utils/browser/preview-api.ts` review recorded in the transport chapter.
