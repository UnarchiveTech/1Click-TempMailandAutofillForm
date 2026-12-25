# Reader, gallery, page guides and popup capture

This supplement supersedes affected historical source inventories. Requirements
below describe active implementation; final browser results appear under Evidence.

## REQ-READER-POLISH-001 — Capture size

The production popup is **360×600 CSS pixels**, declared in Popup.svelte and
AppShell.svelte. Older tests explicitly requested 360×640; a screenshot captures
that requested viewport, not just the popup element. This is a fixture difference,
not evidence of an engine sizing defect. The shared extensionPage fixture now
defaults to 360×600. Explicit larger responsive/overflow tests remain permitted;
app and sidepanel retain their own sizes. New reader screenshots assert PNG IHDR
dimensions, use viewport capture and disable animations.

## REQ-READER-POLISH-002 — Entity rendering

`decode-html-entities.ts` uses the HTML5 named-reference decoder from
`entities/decode`, covering currency, quotes, punctuation and multi-code-point
references. Semicolons are required; unknown/malformed references stay literal.
Numeric HTML compatibility mappings apply, NBSP becomes ordinary space, invalid
Unicode scalars are removed. One pass decodes `&amp;euro;` to `&euro;`, not `€`.

The provider DSL's htmlEntityDecode uses this shared helper. Its subject, body
and body_plain transforms record field names in `Email.decodedTextFields`;
detailed-message construction preserves that marker. Readers do not re-decode
marked fields. Unmarked subject/plain text is decoded once at presentation.
Subjects remain Svelte text nodes. Plain bodies are escaped after decoding and
then linkified; HTML bodies are sanitized without pre-decoding the whole markup.
The decoder never replaces the HTML sanitizer or allows escaped HTML to execute.

## REQ-READER-POLISH-003 — Selection actions

Copy/Search accepts nonempty selections shorter than 500 characters with both
endpoints in the current reader's header/body. Other panes do not activate it.
`message-selection.ts` feature-detects shadow-root getSelection and composed
ranges, supplying the email's open shadow roots to recover actual endpoints.
The toolbar portals to body, uses fixed viewport coordinates, measures after
render and clamps to an 8px gutter. It prefers 8px above the range, otherwise
below. Scroll/resize reposition it; pointer interaction preserves the text.
Escape dismisses it; Copy/Search clear the snapshot after dispatch. WebKit can
report a collapsed document selection while a composed shadow range is nonempty;
the composed range is inspected first and supplies the selected text. The
regression is covered by a unit fixture and an actual mouse double-click in the
three-engine test. Copy uses
the existing purge helper and feedback; Search delegates to mailbox search.

## REQ-READER-POLISH-004 — Clipboard strip

AppShell owns one invisible ClipboardCountdown controller for queue subscription,
initial-read race handling, focus/visibility verification and the one-second
clock. `clipboardCountdownStatus` publishes its latest record and time. While a
record exists, Mailbox adds **Clipboard privacy** after Health/Post-unsubscribe
and before Verification. Failed attempts mark attention. Its dock presenter
creates no additional storage listener or timer. A due/unverified clear retains
the existing warning. Other pages still run verification; there is no separate
banner above the mailbox. Selection/search keep existing dock suppression.

## REQ-READER-POLISH-005 — Media gallery

The modal has one title, `Media links (N)`, and a two-column grid. Each card has
a media placeholder, truncated label/URL, and accessible Open/Copy actions. The
header retains Copy all; the body scrolls within its existing 65vh/28rem bound.
Ordinary/social links keep grouped lists and attachments stay separate. Opening
the gallery does **not** fetch remote images/audio/video: placeholders avoid
tracking loads. This is a media-link gallery, not automatic remote thumbnails or
downloaded-file storage.

## REQ-READER-POLISH-006 — Page guides

`page-tours.ts` maps every View, including record details and settings subpages,
to localized steps. Autofill Profiles/Credentials/Sites and Organize
Tags/Labels/Filters have separate history identifiers. Guides use ProductTour's
existing spotlight, focus trap, keyboard controls and centered missing-target
fallback. They do not navigate between destinations. Addresses teaches drag
ordering and hold selection; its permanent first-row DragHint is removed.

PageTour waits for bootstrap/onboarding readiness. Existing dialogs, an open or
pending overview defer it. Demo mode retains explicit manual replay without
automatic first-visit guides. Local `pageTourHistory` maps visit ids to version
numbers. A cross-context lock and retrying write claim a first visit before
opening, preventing duplicate windows. Closing a popup therefore does not repeat
that guide. Read/write failures are logged; navigation tears down observers.
Finish/Close keep the user on the current page.

The manual overview now has seven steps: Welcome, Navigation, Addresses,
Autofill, Settings, About, Done. Existing replay/completion controls remain.
All guides reuse existing translated copy in all eight dictionaries.

## REQ-READER-POLISH-007 — Tabs, ordering and row states

### Exact first-visit guide coverage

| Visit identifier                         | Steps, in order                                                                                                                              |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| mailbox                                  | Temporary email, double-tap copy, create address, search/filter, search pills, exclude syntax, inbox tabs, hold selection, attachment badges |
| addresses                                | Manage addresses, sort/reorder, hold selection                                                                                               |
| autofill:profiles / identities           | Profile/identity guide                                                                                                                       |
| autofill:credentials / loginInfo         | Saved-credential guide                                                                                                                       |
| autofill:sites                           | Sites and when saved site information appears                                                                                                |
| autofill without a section               | Autofill hub, profiles, credentials                                                                                                          |
| organize:tags / organize / tagManagement | Mailbox tag management                                                                                                                       |
| organize:labels / labelManagement        | Email label management                                                                                                                       |
| organize:filters / filtersManagement     | Saved search management                                                                                                                      |
| automation                               | Mailbox-rule behavior, first-match rule priority                                                                                             |
| analytics                                | Activity and timeline                                                                                                                        |
| addressView                              | Address details entry/actions                                                                                                                |
| mailView                                 | Attachment badges (centered fallback when none is present)                                                                                   |
| settings                                 | Searchable settings, providers, backup and privacy                                                                                           |
| keybindings                              | Hold `?` discovery and shortcut sheet                                                                                                        |
| mailProvider                             | Provider, renewal, notifications and refresh settings                                                                                        |
| storagePerformance                       | Favicon cache, storage and retention                                                                                                         |
| addressAccentColors                      | Per-address accent colors                                                                                                                    |
| constantsSettings                        | Developer options                                                                                                                            |
| diagnostics                              | Worker, permissions, storage, messaging and network                                                                                          |
| playground                               | Signup/login/OTP QA fixtures                                                                                                                 |
| about                                    | Help, privacy information and overview replay                                                                                                |

Each entry reuses existing localized key pairs in page-tours.ts; presentation
uses ProductTour's existing controls and tokens. The registry is exhaustive
against View, with a unit check that every step's title and body resolve.

### Navigation and row behavior

Tabs publishes its destination and releases only its own descriptor in effect
cleanup. Both tabs and FAB registries retain their mounted publishers during
crossfades: removing a late outgoing instance restores the surviving incoming
publisher. A latest-owner guard alone cannot cover that publication order.
Outgoing pages cannot clear incoming tabs; SidebarNav rejects a
different destination's descriptor. Automation keeps stable Mailbox/Site-rule
submenu definitions when inactive. Choosing an inactive subtab saves its session
choice before navigation. Expanded sidebar submenus replace matching inline
tabs; the rail/collapsed section exposes the inline tabs.

More anchors above the floating navbar itself using centered, viewport-clamped
placement; the FAB does not contribute to anchor width. Address sorting moves
inside Filters with unchanged Custom/Expiry/Unread/Recent behavior. Display sort
does not change persisted custom order. The current/default identity retains
its avatar check and accessible Default text, without an active/selected row fill
outside multi-select. Checked selections retain the shared selected-row contract.

## Evidence and boundaries

Source: page-tours.ts, PageTour.svelte, ProductTour.svelte, MailView.svelte,
MailboxView.svelte, MailboxStripDock.svelte, ClipboardCountdown.svelte,
clipboard-countdown-store.ts, message-selection.ts, decode-html-entities.ts,
email-fetcher.ts, types.ts, tabs-sidebar-store.ts, Tabs.svelte, SidebarNav.svelte,
Footer.svelte, AddressesView.svelte and IdentitiesView.svelte.

`tests/e2e/reader-layout-polish.e2e.ts` covers PNG dimensions, subject/shadow-body
selection geometry, a no-request media grid, clipboard dock, first-visit history,
identity state, filter ordering, More alignment and sidebar replacement. Unit
tests cover complete guide mappings, overview balance, tab ownership, HTML5
entities and DSL decode provenance. Final execution results are appended after
validation. Engine previews establish rendering/handler behavior, not native
Firefox/Safari extension permission/background integration.

The preview transport also delivers main-frame tab loading/completion and close
events, including same-URL reloads. This makes the existing Allow once tests
exercise the production revocation listeners instead of relying only on URL
changes. Its permission-transition scenario has a 60-second overall budget;
individual conditions still use assertions rather than fixed waits.

## Verified results — 2026-10-23

- Typecheck: zero Svelte errors/warnings; Bun checks 852 TypeScript files.
- Full isolated unit suite: **3,644 passed**, zero failures, 338 files.
- Native Chromium extension: **8/8 passed**, including background/storage and
  navigation revocation behavior in an isolated extension profile.
- Identical engine-preview scenarios: **24/24 passed** (8 Chromium, 8 Firefox,
  8 WebKit), zero skipped/flaky cases in the final run.
- Chrome, Firefox and Safari-target builds completed and their freshness checks
  passed. WebKit preview is not a native macOS Safari extension installation.
- [Saved visual evidence](../05-traceability/evidence/reader-ui/README.md):
  32 PNGs; PNG headers establish 28 at 360×600 and four at 1440×900, no unexpected
  dimensions. Full-app screenshots intentionally exceed popup height.

Earlier runs exposed the WebKit collapsed-retarget behavior, late crossfade
ownership loss, and missing tab lifecycle delivery in the preview transport;
each has a regression assertion now. A Firefox teardown timeout in an earlier
run did not recur in the final clean run. Final results are not a claim that the
entire historical browser suite or native Firefox/Safari suites ran here.
