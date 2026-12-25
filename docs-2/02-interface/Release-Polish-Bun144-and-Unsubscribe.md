# Release polish: Bun1.4.4, message evidence and sender cleanup

This current implementation contract supersedes conflicting historical inventories. Changes preserve the shared popup, sidepanel and app architecture.

## RP-001 — Toolchain boundary

`packageManager` is `bun@1.4.4`; CI reads this version from package.json. Type checking runs svelte-check with the native experimental compiler API, followed by `bun check --no-script --project ./tsconfig.ts-only.json`. The second pass is Bun's native TypeScript7 checker. Svelte diagnostics still use svelte-check. The explicit no-script flag matters because the package already names its Biome command `check`.

The formatter remains Biome, with the existing 100-column/single-quote/ES5-trailing-comma contract. Bun's formatter supports Svelte and was probed using its read-only doctor command, but adopting its Prettier-style output is a separate migration. Biome's configured lint and import-order checks remain active. No package was removed merely because Bun adds a similarly named command. Biome2.6.2 also formats Markdown/YAML; previously unformatted documentation was processed by the project's formatter, without intentionally changing those documents' meaning.

Evidence: package.json, biome.json, scripts/generate-responsive-button-layout-module.ts, CONTRIBUTING.md. Official capability references: [Bun type checking](https://bun.com/docs/runtime/check), [Bun formatting](https://bun.com/docs/format).

## RP-002 — Vault rotation must authenticate plausible unmarked ciphertext

Legacy unmarked password ciphertext can consist of an unusually printable byte sequence. Its base64 representation can fail the historical entropy heuristic despite being valid AES-GCM data. Rotation and preflight now attempt authenticated decryption for base64 envelopes of at least40 characters, length divisible by4, with valid base64 characters/padding. A successful decrypt always migrates that value, independent of the entropy guess.

Explicit `_enc_:` values remain authoritative, including malformed and foreign-key data. Failed decrypts of marked or heuristic-recognized ciphertext contribute to failure counts so the caller can abort a mixed-key write. Plausible legacy plaintext that does not decrypt and is not marked/heuristic-recognized remains unchanged. This compatibility boundary cannot prove that arbitrary unmarked foreign-key low-entropy bytes are ciphertext rather than legacy plaintext. Locked preflight counts plausible envelopes structurally; only unlocked preflight can authenticate them.

Stores remain login passwords, identity custom passwords, password settings, address tokens, AI key, WebDAV secrets and account notes. Input objects are not mutated. A deterministic test uses a fixed test-only key/nonce and printable ciphertext to prove migration of all three unmarked password stores. Existing wrong-password, fresh-lock verification, rollback and biometric tests remain applicable.

Evidence: src/utils/security/crypto.ts, src/utils/storage/vault-lock.ts, tests/unit/utils/crypto-reencrypt.test.ts, tests/unit/utils/vault-rotate.test.ts.

## RP-003 — Elapsed time and subjects

Address status elapsed durations use the canonical day/hour/minute composition.199h31m renders8d7h in English rather than accumulated hours. Compact countdowns continue to use real elapsed units; no variable-length calendar months are used for expiry countdown arithmetic.

Canonical relative timestamps use seconds/minutes/hours/days, then localized Intl.RelativeTimeFormat at7days,30days and365days for weeks/months/years. These are approximate elapsed-unit thresholds, rounded down, not calendar-anniversary calculations. Full absolute timestamps remain available through existing hover text. Activity's total-time-saved summary uses compact duration formatting instead of an unlimited hours field.

Subjects are trimmed at incoming storage and provider detection boundaries. The reader and both mailbox row renderings also trim older retained subjects without rewriting message bodies. Empty/whitespace-only subjects use existing empty-subject copy in rows.

Evidence: src/utils/time/time-format.ts, AddressSelectorBar.svelte, ActivityView.svelte, email-storage.ts, email-fetcher.ts, MailView.svelte, MailboxView.svelte, tests/unit/utils/time.test.ts.

## RP-004 — OTP evidence exclusions

Percentages, valid24-hour clock readings, Reddit-style `u/` and `r/` handles, @handles, year-first written dates and product-duration phrases are non-code evidence even when verification prose appears nearby. Examples: `Up to50%`, `at2026 Oct22`, `21:56`, `u/max564`, `7-Year SGS`. The classifier rejects the matching occurrence; a separate explicitly labelled real code can still be accepted in the same email.

Percent offers such as “up to50%” can produce a Deal badge; a battery percentage alone does not. Clock ranges obey hours0–23 and minutes0–59. The existing multilingual phone/duration/coupon/reminder exclusions remain. Verification codes in explicitly verification-labelled URLs remain supported; a blanket exclusion of every token following `/` would remove an existing supported behavior.

Hyphenated codes may contain spaces around a hyphen: `AB - 1234` is normalized to `AB1234`, rather than losing its alphabetic prefix. Normalized codes still require3–8 alphanumeric characters with a digit. Known false positives never become uncertain-warning OTP badges. Unknown unlabelled codes retain the existing manual-candidate boundary.

Evidence: src/utils/otp/email-code-evidence.ts, src/entrypoints/background/parsing/otp.ts, tests/unit/utils/email-code-evidence.test.ts, tests/unit/entrypoints/background/parsing/otp.test.ts, tests/e2e/message-evidence-mirror.e2e.ts.

## RP-005 — Contextual action ownership and sidebar glyph

Each FloatingAction registers one descriptor object. Its effect cleanup clears the global descriptor only if that exact object is still current. An outgoing page cannot erase the next page's Add rule action. Tab-dependent labels still republish through the same reactive effect; callbacks remain current.

Sidebar collapse and rail expansion use Google's official outlined `side_navigation`24px geometry, catalogued as `sideNavigation`, displayed at20px and rotated180degrees for a right-positioned sidebar. Accessible collapse/expand labels remain unchanged.

Evidence: FloatingAction.svelte, fab-action-store.ts, SidebarNav.svelte, Icon.svelte, icon-names.ts, tests/unit/components/fab-action-ownership.test.ts, tests/e2e/release-polish.e2e.ts.

## RP-006 — Persistent post-unsubscribe review

### State and persistence

The details-only Unsubscribe badge still opens the sender-supplied destination. It does not send a one-click unsubscribe POST or claim that the sender accepted the request.

Before opening, store one review per exact sender domain under local key `postUnsubscribeReviews_v1`. Each record is `{id: UUID, domain: string, createdAt: epochMilliseconds}`. No unsubscribe URL, query token, password or message body is persisted in this queue. Parse invalid records out and retain at most100 distinct domains. Unresolved reviews have no time expiry; the oldest falls outside the bound only when more than100 distinct domains accumulate.

Writes use the cross-context `post_unsubscribe_lock` and the existing serialized/retrying whole-object writer. Storage events synchronize open extension documents. Reopening the same sender reuses its existing pending record. Failed destination opening removes only a newly created review, preserving an older outstanding review for that domain. A page-local return token is cleared on completion or attempted-open cancellation.

### Interaction

| State                                                | Trigger                                    | Result                                                                                                  |
| ---------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| No review                                            | Click sender Unsubscribe                   | Persist record, then open sender destination; a storage/open failure is logged and toasted              |
| Sender destination open; originating UI remains open | Originating window loses and regains focus | Request the review dialog in that UI                                                                    |
| Popup closed or reader never revisited               | Open mailbox later                         | “After unsubscribe” dock tab shows count, attention dot and sender-domain buttons with guarded favicons |
| Pending record                                       | Click sender-domain button                 | Open the same shared review dialog                                                                      |
| Dialog loading                                       | Logical active and archived mail maps load | Select every non-deleted message from the exact sender domain across all inboxes                        |
| Dialog ready                                         | Toggle a checkbox or Select all            | Change only this dialog's selected stable inbox/message keys                                            |
| Ready with selection                                 | Archive/Delete                             | Apply existing local archive/soft-delete semantics under the email-storage lock                         |
| Ready                                                | Keep messages                              | Resolve review without modifying mail                                                                   |
| Dialog open                                          | Close/Escape                               | Hide dialog; retain pending review                                                                      |
| Bulk storage error                                   | Action fails                               | Log/toast, keep review for retry                                                                        |

The dialog title is “Review sender’s messages”. Its description explicitly instructs the user to confirm unsubscribe on the sender's site. Each mail row is one truncated subject line and a real MD3 checkbox, initially checked. Subjects remain in tooltips. Same numeric IDs in different inboxes remain distinct. Subdomains and unrelated domains do not match the selected exact sender domain. Active and archived duplicates in one inbox are shown once; deleted messages are excluded.

Footer uses ButtonGroup: Keep messages, Archive, Delete. Actions are disabled during loading, processing or no selection; failed loads cannot trigger destructive actions. Changes/vanished messages are processed against live storage and reported. Successfully processing a chosen subset resolves that review; unchecked messages are kept. “Delete” means the existing local Bin behavior, not server-side permanent deletion.

All eight locales carry the `postUnsubscribe` title, hint, strip, pending, keep, empty and changed keys. Exact messages for these and the table-scroller label are supplied in [the locale overlay](copy/release-polish-locales.json). The Health dock tab retains precedence ahead of this review tab.

Evidence: src/features/address/post-unsubscribe.ts, PostUnsubscribeDialog.svelte, MessageUnsubscribeBadge.svelte, MailboxStripDock.svelte, MailboxView.svelte, AppShell.svelte, src/utils/mutex.ts, src/utils/storage/storage-keys.ts, tests/unit/features/address/post-unsubscribe.test.ts, tests/e2e/release-polish.e2e.ts.

## RP-007 — Date controls, padding and gestures

Native date inputs retain browser date-picker behavior and locale-dependent ordering. Shared CSS requests uppercase text, including WebKit datetime-edit segments. This does not force every browser-owned placeholder to display identical glyphs/order; replacing native controls solely to force `DD-MM-YYYY` would be a separate interaction change. Values remain ISO dates at the existing boundaries.

Page shell horizontal gutters are already8px. Page-region `.scroll-edge` and `.scroll-body-framed` top padding is standardized to8px. Cards, rows and controls retain internal padding; dialog density and bottom FAB clearance are unchanged. Classic-scrollbar balancing can add inline-start compensation, matching the scrollbar occupying inline-end: a measured18px combined edge does not prove a second18px authored gutter.

Wheel scrolling never archives/deletes a message. Existing pointer/touch swipe gestures remain under the current master gesture setting. Contrary to the assumption that swipes are separately disabled by default, current source defaults the shared gestures switch on; no separate swipe-only preference was introduced in this change. Selection, native HTML5 dragging and dominant vertical motion cancel swipe state. Native dragging must not leave a swipe eligible to complete on mouseleave. A separately configurable opt-in horizontal-wheel destructive action is not implemented or recommended.

Evidence: src/styles/action-controls.css, src/styles/scroll-gutters.css, MailboxView.svelte, src/utils/ui/horizontal-wheel-scroll.ts, SettingsView.svelte, tests/e2e/release-polish.e2e.ts.

## RP-008 — Wide email table rendering

The renderer still receives sanitized HTML only. Open shadow DOM isolates styling; it is not a substitute for sanitization. Each outermost email table is wrapped in a dedicated horizontal scroller; nested tables share that wrapper. Table semantics and message layout remain. Host max-width100% and min-width0 contain the reader.

A ResizeObserver measures overflow. Only overflowing wrappers enter the Tab sequence, with role region and localized “Email table: scroll horizontally” accessible text. Arrow keys use native horizontal scrolling. Wrappers that fit remove their tabindex/region label. Observer registrations disconnect when the HTML changes or component unmounts. Existing image blocking, parsed CSS filtering, remote resource controls, zoom and link-preview behavior remain.

Evidence: EmailBody.svelte; `emailRendering.scrollTable` in all eight locales; tests/e2e/release-polish.e2e.ts; tests/e2e/email-image-privacy.e2e.ts.

## Verification boundaries

Native Chromium tests exercise the installed built extension. Browser mirror lanes execute each target's production bundles in Chromium, Firefox and WebKit over a simulated extension-API boundary; they do not certify native Safari installation or Firefox extension permissions. Live provider performance, arbitrary email bodies and external unsubscribe completion are not certified by these tests. Final executed counts and artifact links are recorded below after the verification run.

### Executed evidence

- Full isolated unit/component/integration suite: 3,635 passed, 0 failed, 335 files.
- Vault rotation suite repeated in eight independent processes: 80 tests passed in addition to the full suite and deterministic crypto test.
- Typecheck: Svelte 0 errors/0 warnings; Bun TS-only program passed without type errors.
- Biome check: no findings; audit 28/28 passed.
- Chrome, Firefox and Safari MV3 production builds passed; stale-output checks passed for all three.
- Native Chromium: 10/10 scenarios passed: eight from release-polish, message-evidence-mirror and email-image-privacy, plus two focused SPA/return-event checks.
- Matching Chrome/Firefox/WebKit target-bundle previews: 30/30 passed: 24 on the clean full repeat and six focused SPA/return-event checks. An earlier parallel run lost its shared localhost server, causing two connection-refused failures; these were not treated as product passes. The repeat kept an explicitly approved fixture server alive through all projects.
- [Native screenshots and padding readings](../05-traceability/evidence/release-polish/): date inputs, wide table, sender cleanup, automation and all seven main list/settings pages. Measurements establish8px left/right shell insets, and8px top insets for the measured framed bodies/headers. Native controls can differ: Chromium showsDD-MM-YYYY, FirefoxDD/MM/YYYY, WebKit's empty native date input can display no placeholder. CSS/value assertions do not certify identical browser-owned typography.

The return-focus handler's dedicated check dispatches explicit blur/focus events for consistent preview transport coverage. It is not proof of native popup dismissal/focus fidelity. The separate in-page navigation test changes views through the real More menu rather than resetting the whole document.
