# Codebase audit fixes

## Behaviour that changed

**Autofill**

- Passwords go only into new-password fields; none is generated on sign-in forms.
- Only age-only checkboxes are ticked, avatars go only into avatar inputs, and unrelated selects are left alone.
- Cross-site iframes ignore the keyboard-shortcut and popup fill. In Firefox this includes same-site subdomain frames.
- The multi-step OTP watcher needs Smart OTP attach and a sender related to the site.

**Mail and codes**

- Remote CSS images wrapped in `var()` are blocked; layout attributes such as `width` and `colspan` survive sanitizing.
- Body parsing for codes and links is linear and bounded.
- Magic links open with one click only on the sender's own domain.

**Data**

- The 24h promo purge moves mail to the Bin and keeps starred, archived, offline-saved and magic-link mail. Subject keywords match whole words.
- "Revert last actions" restores view state only, not mail, addresses, identities or logins.
- Backup import defaults to merge. WebDAV refuses backups over 50 MB.
- A one-time migration decodes HTML entities stored in identity, tag and filter names.

**Security**

- Disabling or replacing vault protection asks for the password or biometric.
- WebMCP can no longer burn an inbox from a web page.

**Project**

- Recreated `patches/deepmerge@4.3.1.patch`, which was referenced but never committed.
- Store submit needs a successful build, a `main` or `v*` ref and the `store-submit` environment. The required check includes E2E jobs.

Per-finding detail, including what was skipped or left partial, is in the local
(gitignored) `audit/findings-2026-12-25/fixed-*.md`.

## Verification

Typecheck, Biome, the isolated Bun suite and the Chrome and Firefox builds.
Not verified: any real browser session, the Playwright suites, the Safari build,
live provider APIs and the changed GitHub workflows.

## Before release

- Add required reviewers to the `store-submit` environment.
- `main` has no required status check; `check-branch-protection` warns about it.
  It fails instead when the repository variable `REQUIRE_BRANCH_PROTECTION` is `1`,
  and still fails when an existing gate loses a required check.
- Try autofill, OTP fill and vault protection by hand in a browser.

## Second pass

- An AI agent's request to create a temporary inbox needs approval inside the extension.
- One-time codes are sent to a page only when its frame asks and its URL checks out.
- Static page text no longer triggers a new address after a fill.
- Editing an automation rule keeps delayed events for unchanged rules.
- Undo after a "replace" import also restores identities, logins, rules and settings.

Verified with typecheck, the Bun suite and both builds; not in a real browser.
The new non-English strings need a native-speaker review.

## UI consistency pass

- Checkboxes and radios use the theme colour; Delete is outlined so it differs from Copy.
- One name, "Identity", replaces "Profile" in all eight locales. Non-English wording needs review.
- Tabs and section chips are all 12px; field labels, card headings and FAQ questions follow one scale.
- Cut-off tab strips fade at the edge; identity dialog footers use the 8px button gap.
- Full-page view drops the duplicate search button from the mailbox dock.
- The identity picker's Download and Import buttons are icon-only.

Checked in the web demo, not in an installed extension.

## Bug fixes from the multi-agent review

- Identity Import reads the exported CSV; it adds identities and never overwrites one.
- Autofill survives Back/Forward; short-field guessing no longer claims name or address fields; a filled code is not typed twice.
- Arabic disclosure arrows turn when opened.
- A website's agent can prompt once a minute, and cannot replace a pending request.
- Backup import re-merges logins and identities under their locks; Undo keeps rows added afterwards.
- Manual renewal calls the provider outside the address lock.

## Performance

- The autofill runtime no longer loads for a page whose only fields are search boxes or toggles.
- Disposable-email rescans run only when an added node can hold an email field.
- The 4 s form watch and the 8 s gate probe skip hidden tabs; blocked pages are rechecked once a minute.
- The verification-code chip asks the worker only when a typed email changes.
- A navigation probes the tab once, on completion.

Not profiled in a browser. Polling interval and popup bundle size are unchanged.

## Dynamic polling

- Inboxes are checked at the configured interval for 10 minutes after a signal, otherwise once a minute. A longer or disabled setting is left alone.
- Signals: an inbox created or selected, an extension page on screen, a context-menu or keyboard command, one of the addresses appearing in a page field, a code-wait panel, and new mail.
- Page fields are only seen where website access is granted.

Supersedes "Polling interval unchanged" above.

## More dynamic timing

- A failing provider is retried within 2 minutes while mail is expected. A rate limit (HTTP 429) is always honoured.
- The 4 s form watch runs every 16 s while the page is unchanged and no field has focus changes.
- Right-click menus are rebuilt only when the language or addresses differ, or after a browser start, reload or update.

## Browser test fixes

- Automation rule dialog: the form is locked while saved rules load, so early typing is no longer overwritten.
- Restored the mailbox dock search button on wide layouts.
- Controls below the 24 px minimum target now meet it.
- Backup unlock errors are announced (`role="alert"`).
- Web demo: preview-before-filling is off in the seed, so the sample fills in one click.
- Test fixes: renamed Identity label, select-all on macOS, waiting for the unlock error and header animation, screenshot script navigation, clipboard lookup in the web demo.
- Text now follows the browser's font size setting (unchanged at the default). The header tagline hides when larger text leaves no room for it.
- "Open inbox" on a site switches to the mailbox at once instead of waiting for the provider check.
- The Tab-key test accepts focusable `role="button"` elements, which WebKit can reach first.
- Escape no longer closes mailbox search (and the dialog inside it) when a dialog has just opened.
- Wide email tables scroll with the arrow keys in WebKit too.
- Mirror-suite test fixes: Option+Tab on WebKit, rounded rail width on Firefox.
- The Chrome extension suite runs 4 workers locally (1 on CI). Two runs with `--workers=4` passed 410, 2 skipped. The config default itself was checked only by loading the test list.
- The mirror and web demo suites also run 4 workers locally (1 on CI). The mirror run with 4 workers was stopped near the end with 1086 passed and 2 Safari icon-render failures, not investigated. The web demo suite was not run with 4 workers. WebKit (one file) and the Firefox Selenium suite (one session) stay sequential.
- Playwright worker count now follows the machine (60% of logical cores, one per 2 GiB RAM at most, 1 on CI, `E2E_WORKERS` overrides). `bun run test:all` builds every target and runs all browser suites at once, headless, without the clipboard-isolation spec.
- Branch protection scripts now require the check `validate`, the name GitHub reports for the job, instead of `PR Validation / validate`, which no check run carries. The copy of the old name in `docs-2/` is unchanged.
- CI pins Bun 1.5.0 (`packageManager`, README, CONTRIBUTING). 1.5.1 has no published release, so "Setup Bun" failed with a 404. The responsive preview module was regenerated, and audit, typecheck and unit tests ran, on the official 1.5.0 build.
- CI fixes: the audit concurrency test ignores an exported `AUDIT_CONCURRENCY`; the missing-Xvfb test uses a non-existent `PATH`; test Chrome runs without its sandbox on Linux CI only, where it cannot start with it.
- Activity hourly chart: 8 columns in narrow panels, 12 at medium, 24 from 42rem, so each hour stays at least 24px wide when a scrollbar takes space.
- CI test fixes: the coupon badge check is scoped to the message header, and avatar centring allows 1px horizontally on Linux only (a looser check there).

## Folder restructure

- The extension (source, tests, scripts, configs, `package.json`) is in `extension/`; the documentation site moved from `docs-site/` to `docs/`; `docs/` and `docs-2/` are under `engineering/`. Earlier entries above use the old paths.
- The root is a Bun workspace (`extension`, `docs`) with one `bun.lock`, a hoisted `node_modules` and `patches/`. Astro dependencies moved to `docs/package.json`.
- The web demo moved to `demo/` at the root; its build scripts and tests stay in `extension/`. `bun run check` now also lints `demo/` and `docs/`.
- `scripts/` is at the root, grouped into `checks/`, `build/`, `docs/`, `e2e/`, `tools/` and `lib/`; `package.json` stays in `extension/` and calls them as `../scripts/...`. The local `audit/` reports are in `engineering/audit/`. After this move the Chrome and mirror suites were not rerun.
- CI runs its steps inside `extension/`. Change notes now live under `engineering/docs/changes/`.
- Checked on the official Bun 1.5.0: typecheck, Chrome/Firefox/Safari builds, 4856 unit tests, audit, docs build and links, WebKit, Firefox and web demo suites. Chrome (409 passed) and mirror (1219 passed) each had one failure that passed when rerun alone.
- Not verified: the GitHub workflows, the clipboard-isolation spec and the pre-commit hook. Links inside `engineering/` were not updated.

## Separate installs and test output

Supersedes the workspace and `scripts/build/` entries above.

- No root workspace: `extension/`, `scripts/` and `docs/` each have their own `package.json`, `bun.lock` and `node_modules`; `patches/` is in `extension/`. `bun install` in `extension/` also installs `scripts/`.
- `scripts/build/` is now `scripts/generate/`.
- Playwright results, report and test screenshots are all under `extension/test-output/`.

## Unused code in Svelte files

- `noUnusedLocals` is on in `extension/tsconfig.json`, so `bun run typecheck` now fails on unused imports and locals in `.svelte` files.
- Removed what it reported: imports, props no component read, never-called functions and state that was only written. Includes the unreachable notification-snooze code in `FilterList.svelte` (the address selector bar's snooze is unchanged).
- `ConstantsSettingsView` no longer takes the `onBack` prop it never used.

## Provider check parser

- `check-providers` parses with `Bun.JSONC`, which rejects malformed input that `jsonc-parser` silently accepted. `jsonc-parser` is gone from `scripts/`; `extension/` still needs it because WXT loads `wxt.config.ts` in Node.

## Dependency removal

- `scripts/generate/package-safari.ts` and `scripts/e2e/e2e-firefox.ts` write ZIPs with `Bun.Archive`; `fflate` is removed from `scripts/` (the extension still uses it). The `test` scripts use `rm -rf`, and `rimraf` is removed.
- Checked on Bun 1.5.0 on macOS: Safari zip identical to the build, typecheck, 4856 unit tests, audit 33/33. The Firefox suite fails one native autofill check, with both the old and new ZIP method. Windows not checked.

## Language switching race

- A saved language could be overwritten by the startup English load, leaving English text (right-to-left in Arabic). `i18n.ts` now waits for the startup locale first. Seen with an ExtKitJS build.
- The `lazy-shell` and `locale-packs` browser tests no longer depend on WXT's chunk names.

## Formatting with `bun fmt`

- `bun fmt` replaces Biome's formatter; settings are in the root `bunfig.toml`. Biome still lints and sorts imports. `bun run check`, the pre-commit hook and the release workflow run both.
- The same file types are formatted as before. The reformat is layout only, mostly line wrapping.
- `audit-row-surfaces` now reads wrapped conditions; source-reading tests accept the new layout. It reports one older finding: `ScrollSpy` chips paint the selected fill on hover.
- Added the browser and vendor neutrality rule to `AGENTs.md` and the coverage checklist `engineering/docs/BROWSER_PARITY.md`. No tests changed.

## Hover and first-contact fixes

- Unselected chips (section chips, filter tabs, mailbox label tabs) no longer take the selected fill on hover.
- The mailbox first-contact check re-reads only inboxes that changed (`first-contact-index.ts`). In a headless Chrome benchmark with 120 inboxes of 41 messages at 20 KB, a mail change went from about 200 ms to 1.5 ms, with the same result.

## Suspicious link warning

- Opening a verification link now asks first when its host matches neither the sender nor a site signed up with that inbox (message view, code strip and verification history). It is a prompt, not a block, and is skipped when the lookup fails. Tracking-link domains will also prompt. Links opened by automation or notifications are not checked.

## Faster background worker start

- The promotional-subject pattern writes its word boundaries once instead of once per keyword. Building it took about 5 ms on every worker start; the worker's setup time in headless Chrome went from about 19 ms to 12 ms.

## Faster sender count on an open message

- Opening a message no longer reads all stored and archived mail to count other mail from the sender; each inbox keeps a count per sender and only changed inboxes are read again (`sender-count-index.ts`). The first-contact marks now share the same cache (`mailbox-summary-cache.ts`).
- `check-change-notes` no longer cuts the first letter off edited, unstaged paths, which made it miss both code changes and notes.

## Header and Organize tidy-up

- The light/system/dark switcher stays in the popup, side panel and full-page headers, and is also under Settings → Appearance → Theme mode.
- In Organize, a tag's address count no longer wraps mid-phrase.

## Linked accounts and dependencies

- The dialog shows messages, starred and attachments as three totals, then only the kinds of record that exist, each under a heading. A site with a saved login is not listed twice, and the title appears once. Also used in the delete confirmation. Two new strings need a native-speaker review.
- The unfinished-signup tag reads "Not confirmed" and the account workspace heading "Unconfirmed signups" (both were "Signup recovery"); the non-English wording needs a native-speaker review.

## Welcome image and header branding

- `welcome-icon.webp` had a grey-and-white checkerboard painted into it; its background is now transparent, so it takes the page colour. Its dark speed lines are faint in the dark theme.
- The header's logo and name take at most 40% of the header. On narrow surfaces the lockup is slightly smaller so English fits; longer taglines end with an ellipsis.

## New name

- The English name is "Temp Mail, Auto Signup/Login by 1Click" ("&" instead of "/" if a store or Safari packaging rejects it; neither is tested). Safari and the App Store listing use "Temp Mail, Auto Signup/Login", within Apple's 30 characters (`extNameSafari`, `store.safariName`). The other seven languages keep their names. The store description now says submitting automatically is optional and off by default.
- The welcome intro shows the mascot with a "Hello!" bubble and "Let's get started", with the product name and "by 1Click" small at the bottom. It moves on after 2.5 s (was 1.5 s) or on click, Enter, Space or Escape; with reduced motion it is still skipped. Checked in Chrome only; non-English wording needs review.

- Supersedes "the other seven languages keep their names": all eight now use the temp mail and auto signup/login name, a shorter header lockup ("Temp Mail / Auto Signup") and new Safari subtitles. README, CONTRIBUTING, the analytics export title and the passkey prompt use the new name. The translations need native-speaker review.

## Renamed to AltBox

- Supersedes the names above. The extension is "Temp Mail & Auto Signup/Login - AltBox" (translated in the other seven languages), "AltBox: ..." on Safari, and UI text says AltBox. The header reads "1Click | AltBox / Temp Mail"; "1Click" remains the lineup name in the byline and descriptions. The `1Click/` download folder is unchanged. Translations need native-speaker review; store and trademark availability of "AltBox" is not checked.

## New icon

- `public/icons/*.png` show a ghost holding an envelope on a red rounded square, transparent outside it, made from artwork the owner supplied. Checked as rendered images and by building; not viewed in a browser toolbar.

## Animated mascot

- The flying-ghost mascot (`Mascot.svelte`) shows on the welcome screen and replaces the icon in the empty Inbox and All tabs when no filter is on. It is a mail carrier with a sack of letters, from artwork the owner supplied with the black background removed; it faces the viewer, waves and blinks, using outlines over `welcome-icon.webp` (redraw them if the picture changes). It stops after a few seconds and stays still with reduced motion or UI animations off. Checked in Chrome only.

- Also on the search and filter "no results" states (mailbox, identities, saved logins, sites, organize, constants, related messages, attachments) and, as a still picture, in the on-page "Wait for OTP" panel until the code arrives.
- For the panel, `welcome-icon.webp` is now web-accessible (dynamic URL, like `webmcp-page.js`). The panel was checked in Chrome only; the no-results states were not viewed.

## Firefox Autofill All failure logging

- When the native Firefox "Autofill All" check fails, it now prints whether the click arrived, what is at that point, where the on-page controls are and which fields stayed empty (present or missing only). Nothing extra runs between measuring the button and clicking it.
- Fixed the cause it showed: the check could measure the button before it had moved beside the form, then click the empty corner. It now waits for a settled position. Test-only change.

## Firefox runner tests the unmodified build

- The native Firefox suite no longer repackages the add-on with an extra localhost permission and a replacement background script. It installs `.output/firefox-mv3` as built, requests website access with a real click (Firefox prompt switched off, so the prompt itself is not covered) and seeds storage from an extension page.
- Dropped: the intermediate check that Firefox dispatched the shortcut command, which needed the replacement script. The filled-form check after it remains.
- Checked: typecheck, audit (33 gates), Firefox suite 14 of 15 runs; the failure was the build folder being rewritten during the run. Not checked in CI or on Windows/Linux.

## Onboarding redesign

- Page 1 has a headline and three plain rows: unlimited temporary addresses, signup and login autofill, and codes, links and deals. The developer note, the provider list, the separate AI note and the page dots are gone. The intro animation and its mascot are unchanged.
- Page 2 is headed "Pick your default provider" with the first provider preselected. The comparison table tints the selected column and shows "-" for unsupported features.
- Both pages share one footer, so the filled button does not move; the second action is a text button under it.
- Strings changed in all eight locales; non-English wording needs review.

Committed separately from the features above: `scripts/e2e/e2e-firefox.ts`.

## Minimalism theme (experimental)

- Settings > theme list offers "Minimalism (experimental)": small corners, no card shadows or fills, thin dividers. Colours, contrast and accent still apply. Stored as `designTheme`. Checked in Chrome only.

## Settings in six tabs

- The 14 category chips are now General, Appearance, Mail, Autofill, Privacy & data and Advanced. Existing sections and setting ids are unchanged; notifications, privacy and data moved in the page to sit with their tab.
- Appearance is grouped into Theme and Layout boxes, with the animation switch now a searchable row. Checked in Chrome only.
- The other five tabs use the same boxes, one per section. On the wide app page these sections are now a single column (up to 48rem) instead of several. Settings search looks through the boxes.

## Mailbox search chips and layout menu

- Search chips are now Unread, Starred, has OTP, Has attachment, From, Date, Saved Filters (with Manage inside) and Sort, then Clear and Save. "Quick filters" is gone; "Last 24 hours" is a Date option.
- Starred only and Sort left the layout menu; page size stays there. The funnel button and menu stay, with Starred added.
- Starred filtering now also applies to search results. New strings need a native-speaker review. Not checked in Firefox or Safari.

## Cached Chrome tests

- `bun run test:e2e:cached` skips Chrome test files that passed first time with identical build, sources, helpers, config and settings. Source changes rerun everything; CI ignores the cache. `test:e2e` is unchanged.

## Faster commit hook

- The pre-commit hook runs the unit tests in parallel (`bun run test:parallel`). Same tests and checks; CI is unchanged.

## Address page "View all"

- It switches to the mailbox at once instead of waiting for the mail server to answer. Checked in Chrome only.

## One test browser per file

- The Chrome extension suite keeps one browser per spec file and resets the profile between tests (`tests/e2e/shared-browser.ts`). `E2E_FRESH_BROWSER=1` restores a browser per test; `test.use({ freshBrowser: true })` does it for one file. The background worker is restarted between tests; without that, a mail check's result reused for 3 s reached the next test.
- Over three alternating full runs on a busy machine, the average fell from 350 s to 223 s; failures were 2, 1 and 2, against 4, 0 and 0 with fresh browsers. Firefox, Safari and preview runs are unchanged. Not checked in CI.

## Chrome tests no longer use the internet

- Chrome resolves every outside host to a local HTTPS server with fixed replies (`tests/e2e/offline-server.ts`), which includes the background worker. A full run had made about 850 real requests from 90 of 94 files. It needs `openssl` on the machine.
- `E2E_LIVE_NETWORK=1` restores the real network; the docs screenshot spec always uses it. The refresh-failure test makes the provider unreachable.
- Speed and failure counts were about the same as with the real network (three runs against two, on a busy machine). Not checked in CI or on Windows/Linux.

## Flaky tests and CI

- Fixed races in the `strip-dock`, `release-polish`, `analytics-performance` and `organize-address-ux` tests; the onboarding group uses a fresh browser; the per-test limit is 60 s.
- CI runs unit tests in parallel and the web demo tests with 4 workers (measured locally in Chromium only). The Safari smoke workflow now finds the Xcode project one folder down. None of the workflow changes has run in CI.
- PR validation no longer runs the Chrome engine preview: the installed Chrome extension runs the same scenarios. `mirror-chrome` stays for local use. Not yet run in CI.
- PR validation splits the Firefox and WebKit previews into 6 shards, and the shard planner uses checked-in CI timings when a run has no history. The offline demo mail test uses 4 workers. Release runs lint, type check and unit tests once instead of once per browser. None of this has run in CI.
- The onboarding footer no longer takes the scrollbar margin, so the main button stays put when a step scrolls (classic scrollbars: Linux, Windows). Checked in Chrome with the margin forced on macOS; not rerun on Linux, Firefox or Safari. The test background restart is skipped in engine previews, which have no CDP.
- Faster unit tests: the mirror-repository cases are split over two files with a shared harness, and the vocabulary gate tests scan the source tree once. Same 4877 passing tests; the parallel suite went from 20–25 s to about 14 s on macOS.
- The PR validation WebKit job runs in Playwright's container image instead of installing system packages with apt, which took up to 20 minutes on a slow mirror. A test keeps the image tag equal to the `@playwright/test` version. The job marks the checkout as a git safe directory: the first CI run failed there. The Chrome and preview jobs went back to installing with apt, because footer-order, avatar-centring, onboarding and attachment tests failed in the image. The web demo and docs workflows also still use apt.
- Those three PR validation jobs keep the downloaded system packages in the Actions cache (`.github/actions/playwright-deps`), because a slow Ubuntu mirror took up to 13 minutes to send them. apt still refreshes its index from the mirror. With the cache filled, apt downloaded no packages; a slow mirror has not been seen since.
- The web demo and docs workflows use the same package cache. Not yet run in CI.
- A docs-only pull request now starts PR Validation and skips the suite, so the required `validate` check reports instead of waiting. Not yet run on a pull request.
- Dependabot no longer offers TypeScript majors: TypeScript 7 has no JavaScript API and `wxt prepare` failed on it. The open Dependabot pull requests still contain it.
- The mirror-repository tests drop `GIT_*` variables, so they pass in the hook of `git commit <paths>`.
- The address provider-tabs test marks its live address active: it was sometimes read back archived. What archives it is not established.

## New logo

- The owner's ghost-envelope art (`scripts/generate/logo-source.png`) replaces the old icons. `icons/toolbar-*.png` are transparent, `icons/icon*.png` (store, extensions page, notifications, header, QR centre) and the docs favicon are the same transparent art, with no background square. Lines are thickened at 16, 32 and 48px.
- The welcome mascot and store listing images are unchanged. Viewed in rendered previews and Chrome tests; not checked in a real toolbar, Firefox or Safari.

## Clearer file names

- `read-journal.ts` is now `mail-state-journal.ts`, `SettingsView.svelte` in `blocks/layout` is `SettingsViewShell.svelte`, `Footer.svelte` is `BottomNavBar.svelte`, `shared-ui.ts` is `toast-and-confirm-types.ts`, `utils/dsl/email-fetcher.ts` is `utils/email/provider-fetch.ts` and `email-service.ts` is `provider-client.ts`. Names only; exported names and behaviour are unchanged. Earlier entries use the old names.

## Fixed-width button rows

- `Btn` takes an optional `width` (px). A `ButtonGroup` row with one, and room for it, keeps coded widths at the start of the row instead of stretching (Design.md 8.1). No existing row uses it. Checked with unit tests and the fitter in Chromium.

## Autofill and backup security fixes

- Backups include inboxes moved past the archived cap, and a replace import keeps the mail of the ones it does not contain.
- The field icon no longer writes a generated password into a sign-in form; it opens the menu.
- Mailbox refill skips unfinished and failed signups and sends the password to one frame on the login's site.
- A saved login offered on a page arrives without its password until you choose it.
- A stored custom password is refused to background tabs, and the global one when switched off. A compromised content script on the front tab can still ask for any identity.
- Markdown export converts mail in one linear pass.

Unit and Chrome tests; not checked in Firefox or Safari.

## Limits on web pages, fills and backups

- A content script gets no per-site override passwords or encrypted tokens, only the latest code sent by its own site, and can change wizard sessions, site privacy flags and session credentials only for its own site or tab. Demo mode creates addresses only for the tab in front.
- A wait panel fills by itself only on an opted-in site, or when you opened it.
- Autofill skips hidden username fields, leaves unmatched country, state and gender menus alone, and keeps looking past frames with no form.
- A replace import stops if it cannot save an undo copy.
- **Scheduled WebDAV backup now requires a backup password**; without one it fails. Every upload keeps the replaced file as `*.previous.json`.
- Stored mail bodies are capped at 2,000,000 characters and a stalled provider response times out. `data:` links lose their target.
- Bundled providers are refused if their host resolves to a private address.
- Sender icons come only from Google's icon service, never the sender's host.

Unit and Chrome tests; not checked in Firefox or Safari.

## Dependency update checks

- The change-note check no longer counts `scripts/package.json` or `scripts/bun.lock` as code, so Dependabot updates there pass.
- The hidden-field autofill tests attach their input to the page; jsdom 31 appears to report no style for a detached one. The tests pass on jsdom 31.3.0.
- All packages are on their latest versions except `typescript`, which stays on 6 because 7 has no JavaScript API. Checked on the last commit: typecheck, audit, unit tests, Chrome/Firefox/Safari builds, docs build and links, and Chrome tests (410 passed, 3 skipped). The Firefox, WebKit and mirror suites were not run.

## Content scripts lose direct storage access

- Content scripts get settings, the identity's User-Agent and the code-wait record from the background, which also tells them when to stop. `storage.local` is then limited to extension pages with `setAccessLevel`.
- **Only Chrome enforces this.** Firefox and Safari have no such restriction for `storage.local`, so content scripts there can still read it.
- The developer logging setting no longer reaches the page scripts that read it from storage; the WebMCP bridge still follows it.

Checked: typecheck, audit, unit tests, Chrome tests (410 passed, 3 skipped), a headless Chrome read refused from a content script, and the WebKit preview before the last listener edit. Not checked in installed Firefox or Safari.

## WebDAV keeps a file it cannot copy

- An upload now stops if the existing backup cannot be read, unless the server says there is no file (404). Before, it overwrote the file without keeping a copy.

Checked with unit tests. The installed Firefox suite also passed with the storage change above; Safari was not tested.

## Pages cannot switch identities

- A page script gets a custom password only for the selected identity, or the one routed to its site. It can no longer change the selected identity or teach site routing another one.
- The on-page identity menu shows only the current identity; switch in the AltBox popup. A second signup on a site no longer picks a different identity by itself.
- Non-English wording of the two changed hints needs a native-speaker review.

A compromised script can still read another identity's details, though not its password.

## Inactivity alert test

- The 360px inactivity preview test empties its inbox under the mail lock and marks the seeded message seen; a mail check in flight could put it back. Test only. It passed 600 repeated runs under load.

## CI/CD fixes

- Workflows read the Bun pin from `extension/package.json`. They named a root `package.json` that does not exist, so CI installed whatever Bun was latest.
- A pre-release tag of the package version (`v3.0.0-beta-12` for 3.0.0) now releases without a version bump; the last three tag releases failed on that. Such tags are refused by the store submit job.
- The documentation preview's publish job can read the Pages build (`pages: read`), which it failed without.
- Updated the pinned release action.

## Soft-cornered floating navigation

- The floating bottom bar is now a rectangle with 12px corners that fills the width, 5px from the sides and bottom of the app frame, instead of a centred pill. The action button beside it has the same corners, and the items share the spare width.
- Only the active item shows an icon, as before.
- Checked in Chrome. Installed Firefox ran its browser suite; the look was not inspected there or in Safari.

## Navigation labels and switching

- Labels have no added letter spacing and start at 15px (was 14). Item side padding is 4px (was up to 14px), in the More menu too, so a short row now shrinks the label.
- On switching, only the selection's position slides. Widths, the icon's included, change at once, so no in-between size is ever shown.
- The active item no longer keeps empty room after its label for the unread mark, which sits on its icon.

## Web pages get less address data

- A page script now gets only each mailbox's id, address, status and expiry, also right after it creates one. Before, creation returned the provider tokens, and every read returned notes, tags and provider details.
- `getAddresses` can no longer be called from a page script; no page script used it.
- A saved password is shown to a page script only on the tab in front. The background still cannot prove a click happened.
- The page still gets every address: the on-page menu and address rotation need them.

Checked: typecheck, audit, unit tests, Chrome/Firefox/Safari builds, the installed Firefox suite and the WebKit tests. Chrome: 401 passed, 3 skipped, 10 failed in a shared tree; rerun alone 8 passed, one was a temporary file that no longer exists, and one floating-navigation toast layout check still failed. Installed Safari was not tested. The saved-login browser test now brings its tab to the front.

## Firefox keeps the encryption key away from web pages

- In Standard mode, Firefox now keeps the key in the extension's own database. Content scripts there can read `storage.local`, but not that database. The background moves an existing key on its next start.
- `storage.local` is still where a new key is committed, together with the data encrypted under it.
- If the database is lost, encrypted data cannot be read; the extension reports an error instead of making a new key.
- Chrome is unchanged: content scripts are already blocked from `storage.local`.
- Safari is unchanged and still exposed. A [third-party port](https://github.com/prooflinedev/session-recorder-chrome-extension/pull/127) reports that Safari gives an extension a new origin on reinstall, which would lose the database. Neither Apple nor we have confirmed it.

## Emails can no longer show frames, plugins or forms

- Removed the three switches under HTML Element Rendering. They were off by default; anyone who had one on no longer sees that content.

## Screenshots are recaptured at release, not per commit

- An ordinary test run now writes the docs screenshots to `test-output/`. Only `docs:screenshots` (and the docs preview workflow) writes `docs/public/screenshots`.
- `bump-version` recaptures them and, with `--tag`, commits them with the version. `--skip-screenshots` turns that off; a failed capture restores the old version.
- The docs deploy no longer captures on each push to main; it publishes the committed images.
- A tag made without a bump still needs `bun run docs:screenshots` by hand.

Checked: script and e2e unit tests, typecheck, and the Chrome screenshot spec leaving the committed images unchanged. The real `docs:screenshots` run from `bump-version` (the test uses a stand-in) and the two workflows were not run.

## A new version on main releases itself

- `release.yml` now also runs on pushes to main. When `package.json` holds a version newer than every `v*` tag it runs the checks and builds, then creates the tag and the GitHub Release; a `-` in the version makes a pre-release. The newest released version does nothing; an older or reused one fails the run.
- `bump-version` refuses a version that is not newer than the local tags.
- Betas are ordered by number (`beta-12` after `beta-9`). Since `v3.0.0` exists, the next version has to be above it.
- Store submission is still manual.

Checked: unit tests for the order and the workflow steps, and `plan-release.ts` against this repository's tags. The workflow itself has not run on GitHub.
- Pre-commit now checks a changed version against the tags on GitHub and says stable or beta.
- A released version is never replaced, by a force push or otherwise.
- A bare `-beta` is numbered by the commit hook or `bump-version`: `3.0.0-beta-001`, then `-002`, from local and GitHub tags.

## One redundant test file removed

- `tests/unit/utils/autofill-blocklist-reexport.test.ts` (4 tests) is gone. Three deliberate breaks of the blocklist code were each caught by other unit tests. The one thing only it checked, that `storage-keys` re-exports the same functions rather than copies, is no longer asserted.
- Other overlap candidates were kept: breaking their behaviour by hand went unnoticed elsewhere.
- Reference documents in `engineering/docs-2/` still name the file.

## Unit tests no longer wait on real timers

- The read-coalescer, long-press and clock tests use Bun's fake timers instead of sleeping. Same tests and assertions; the three files went from about 5.6 s to under 0.1 s. Breaking the expiry, suppression and tick timing still fails them.

## Icon render test runs its three shells side by side

- `icon-render.e2e.ts` runs popup, side panel and app in parallel when more than one worker is available. Alone on macOS it went from 57 s to 24 s, with the same surface and icon counts. CI uses one worker, so it is no faster there. The full Chrome run and the Firefox and WebKit previews were not timed.

## Unit tests mirror the source folders

- 124 test files moved so their folder matches the source file of the same name, for example `tests/unit/utils/i18n-plural.test.ts` to `tests/unit/utils/i18n/`, and component tests to `tests/unit/ui/`. Tests with no same-named source did not move. The same 4920 tests pass. Older notes and `engineering/docs-2/` still use the old paths.

## Three more browser tests run side by side, and history names are gone

- `md3-rendered-audit`, `compact-gutters` and `dialog-density` run their cases in parallel when workers allow. Run alone on macOS they went from 15, 31 and 35 s to about 8, 15 and 16 s. CI uses one worker.
- The theme audit now waits for each screen to finish loading. Without that it sometimes counted the placeholder, one at a time too, and more often in parallel.
- Eleven browser test files are renamed for what they cover (`release-polish`, `drag-polish`, the `automation-actions-part-*` files and others), with the timing baseline updated. Contents unchanged.

## Shared fake browser for new unit tests

- `tests/unit/helpers/fake-browser.ts` provides in-memory storage with change events, runtime and tab messages. Its own tests are in `tests/unit/harness/fake-browser.test.ts`. Existing tests were not converted.

## More CI browser shards

- PR validation uses 6 Chrome shards (was 4) and 8 each for the Firefox and Safari previews (was 6). Replaying recent CI timings, the slowest shard's test time should drop by about 35–80 s, for 6 more jobs. Not yet run in CI.
- Undone: with the extra jobs, shards waited for free runners and a passing run took 578 s against about 490 s before. Back to 4 Chrome and 6 per preview.

## Navbar order test no longer depends on fonts

- `nav-order.e2e.ts` turns off the More menu's auto-arrange, which reorders items by width and did so with Linux fonts in CI. Passes locally on Chrome; not yet rerun in CI.

## Real Firefox suite covers more

- Three new checks on the installed add-on: a saved login is readable after a background restart with the key moved out of `storage.local`; a listed sender's code is copied to the clipboard; removing website access stops injection and restoring it brings it back.
- Passed 8 runs in a row headless on macOS; each failed when its feature was deliberately broken. Not yet run in CI. The one-time code wait panel and code filling are still not covered.

## Real Firefox covers code filling

- Two more checks: the wait panel fills a code that arrives while it is open, and without a panel a code is filled only on an opted-in site. The code is sent with the background's message from an extension page, so mail fetching and the background's broadcast are not covered.
- Passed 7 runs in a row headless on macOS; both failed when broken on purpose. Not yet run in CI.

## Mail fetching and remote images are tested in both browsers

- `tests/cross-browser/mail.cross.ts` checks, in installed Chrome and Firefox: the background's periodic check fetches new mail and its code reaches the page; an opened message loads no remote picture with images off; an allowed picture is fetched without cookies or referrer. This covers the mail fetching and broadcast noted as missing above.
- Provider requests are answered by ExtKitJS routes (canary.112). In Firefox the cookie and referrer check reads the `credentials` and referrer policy the background asked `fetch` for, not what was sent.
- Passed 10 runs in a row per browser, headless on macOS. A cookie leak, a referrer leak and forced-on pictures each failed it in both; the "no script runs" assertion was not proven that way.

## Automatic retry of runner failures

- `retry-runner-failures.yml` re-runs the failed jobs of PR Validation or the Safari smoke run when every failure carries a runner message from GitHub and the branch has not moved, at most twice. Test and build failures are not retried.
- The delay is the wait timer of the `delayed-retry` environment, which has to be set in the repository settings; without it the retry starts at once. Not yet run in CI; the runner messages matched are not confirmed against a real lost runner.

## Site approval says what it gives away

- The "Allow this site's scripts to use email tools" help now says an allowed script reads all mail in the inbox, including codes and sign-in links from other services. All eight locales; non-English wording needs review. Nothing is blocked that was allowed before (owner's choice).
- The privacy page states that Firefox and Safari cannot block the extension's page script from storage (owner's choice to document, not to encrypt stored mail).
- Settings search no longer matches "iframe", "object" or "form" for HTML rendering; those switches are gone.

Checked: lint and formatting, typecheck, change-note check and the translation unit tests. The new text was not viewed in a real Chrome, Firefox or Safari.

## Tighter limits on page scripts, website agents and the AI address

- A website's email tools get only links to that site; others read "[link hidden]", sign-in links to other sites are dropped, and search matches only the visible text. Codes and message text are still readable. Links sent through a tracking domain are hidden too.
- Page scripts can no longer call `encryptData`; the background encrypts a saved login's password itself. A locked vault saves the login without a password.
- The on-page controls can block autofill for a site but not unblock it; a hint points to the right-click menu or Settings. New string in all eight locales, not reviewed by native speakers.
- A public AI host name that resolves to a private address is refused. A private address typed directly still works. This adds a DNS lookup (dns.google, then Cloudflare) before AI calls to a public host.
- Not done: encrypting stored mail on Firefox (measured, then left as documented by the owner: reading 120 inboxes of 41 mails went from 245 ms to 391 ms as bytes and 3.8 s as base64 text, in a headless Firefox page using IndexedDB), a confirmation before reusing a saved password (owner's choice), and limiting the address list a page script receives.

Checked: typecheck, unit tests, lint, audit, and the browser runs below. Installed Safari was not tested.
- Supersedes "Nothing is blocked" above: the approval help and privacy page now say links to other sites are hidden.
- Browser runs, headless on macOS: Chrome extension suite 410 passed, 3 skipped; installed Firefox suite passed. Neither has a test for the block-only control or link hiding.

## One test body for Chrome and Firefox

- `bun run test:e2e:cross` builds both browsers and runs `extension/tests/cross-browser/` in each, on ExtKitJS. It covers the footer order, the More menu, a navbar click, the in-field control on a web page, and the mail checks above.
- Chrome runs a throwaway copy of the build with website access granted
  (`grantHostPermissions`); Firefox runs the build as shipped.
- Moved from the Selenium suite, now in both browsers: popup, app and side panel mounts, the rule
  preview, the code copied to the clipboard, code filling on an opted-in site, Autofill All, the
  wait panel and a saved login after the background stops. Website access removal moved for
  Firefox only, as Chrome's copy has the access as required. Each failed when its feature was
  broken; for website access only the restore half can be.
- The closed shadow root and stopped background checks use ExtKitJS canary.114.
- Selenium now checks only the autofill keyboard shortcut, which ExtKitJS cannot send.
- PR Validation runs it in a new `e2e-cross` job that `validate` requires. On Linux it first lifts Ubuntu's block on the namespaces Chrome's
  sandbox needs. Pushes straight to main do not run it, like the other browser suites.

- First batch of Playwright specs ported (`settings.cross.ts`, `layout.cross.ts`): settings search,
  mail provider settings, demo mode switching, code auto-copy, shortcut help and rule editor
  columns, identity editor, wide email tables, and the icon-rail Automation and Organize dialogs.
  Shared tests now use the same offline provider replies as the Playwright suite. The originals
  are still in place. All ports but the settings Escape one were seen to fail in Chrome with their
  feature broken. The e2e screenshots were not ported.
- One Firefox run in about 20 showed the app's "Something went wrong" screen on the provider
  settings popup. The error was not captured.

- Second batch (`navigation.cross.ts`, `data.cross.ts`): the shortcut sheet gear, settings tabs,
  navbar badges, KeyTips, settings overflow, language packs, Sites, the archive offer and mailbox
  record storage. All 18 were seen to fail in Chrome with their feature broken.
- Fixed, found by the ported settings tabs test: making the full page narrow and wide again with a
  settings child (such as Keyboard Shortcuts) open switched to the Settings tab, and "Open in App"
  from one could land without its tab. Both affected Chrome and Firefox.

- Third batch (`shell.cross.ts`, `messages.cross.ts`): import handoff, undo and unread badge
  across pages, runtime messages and storage, mailbox search, code badges, large mailboxes, sender
  names, multilingual detection and MIME mail. 18 of 20 were seen to fail in Chrome with their
  feature broken (not the storage-events or cold-loading test). EML download and the live favicon
  probe stay in Playwright.

- Fixed the "Something went wrong" screen on mail provider settings: the page could draw before the
  selected provider had loaded and looked up an empty name. This supersedes the earlier note that
  the error was not captured.
- Ported 14 more specs to the shared ExtKitJS suite (mail actions, reader, settings, navbar,
  contrast, gutters, automation, feature mode). On canary.115: Chrome 135 passed and 1 skipped,
  Firefox 136 passed. Break checks were run in Chrome only. Playwright originals are kept.
- Fixed: in Firefox, saving settings through the general save (such as a custom retention period)
  failed with `DataCloneError` because keybindings were passed as a reactive object.
- Fixed: in Chrome, importing a backup that contains mail failed with "Import failed".
- Ported the remaining specs to the shared suite, except `clipboard-isolation`, which tests
  Playwright's own Linux displays. Playwright originals are kept.

Safari is not covered.

## One name for saved filters

- "Saved search" wording is now "saved filter" everywhere it is shown: the Organize tab, its search box, the apply button, the automation trigger and action, and the settings description. All eight locales; non-English wording needs review. Storage keys and message ids are unchanged.
- Checked: typecheck, unit tests, lint, audit and the related Chrome tests (44 passed). Not viewed in Firefox or Safari.

## Saved filters in the filter menu

- The filter button's menu has "Save as filter" (when there is something to save) and "Manage Filters" (when a filter exists) at its top level. No new strings.
- Clicking a submenu entry in that menu now keeps it open; a click after hovering used to close it.
- Fixed: saving a filter from the mailbox search failed with "Failed to save filter", because the sender list was reactive state that `structuredClone` cannot copy.
- Checked in Chrome only, with a new test in `workspace-header.e2e.ts`. Not checked in Firefox or Safari.

## TempMail.is provider

- New bundled provider, `tempmail-is`, with random and custom names (5 characters or more). It uses the API the site's own page calls, with an `app_uuid` read from that page; if the site changes it, creating an inbox fails. The site states no lifetime, so 24 hours is assumed. New host permission `https://api.tempamail.com/*`: without it the health check could not read the server and showed no ping.
- A custom address now keeps the provider's inbox id when it returns one; before, the id became the address.
- Its terms forbid abuse and bypassing limits and do not mention third-party apps.
- Checked live in Chrome: creating random and custom inboxes and listing an empty mailbox. Creating a random inbox and listing it were also checked live in Firefox. Receiving a message was not tested; Safari was not checked.

## Maildrop provider

- New bundled provider, `maildrop`, using its documented public GraphQL API. Random and custom names; reading mail. No host permission, account or key.
- Addresses are made on the device, because every name at maildrop.cc already receives mail. **Inboxes are public**: anyone who knows the name can read them. A custom name may already hold someone else's mail.
- Maildrop keeps 10 messages of 500 KB and empties an inbox after 24 hours without new mail. Messages already fetched stay in AltBox.
- The provider DSL has two new optional operation keys: `graphql` (params sent as variables) and `generate` (address made without a request).
- Checked in Chrome: live creation and empty inbox listing, the message queries against the real schema, and receiving a message with a fixed test reply. Creating a random inbox and listing it were also checked live in Firefox. Real mail delivery and Safari were not checked.

## Catchmail provider

- New bundled provider, `catchmail`, using its documented public API. Random and custom names; reading mail; no account or key. **Inboxes are public.**
- **Slow:** without a key it allows one request every 20 seconds per IP. AltBox waits and retries, so a new message takes at least about 20 seconds more to arrive, longer with several messages or inboxes.
- New host permission `https://api.catchmail.io/*`: its server sends no CORS headers.
- No terms page was found (404), and retention is not published.
- Checked: live creation and empty inbox listing in Chrome and Firefox; receiving a message in Chrome with a fixed test reply. Real mail delivery and Safari were not checked.

## DuckMail provider

- New bundled provider, `duckmail`, using its documented mail.tm-compatible API. Random and custom names; private inboxes; no key or host permission.
- Each address is an account on DuckMail: AltBox registers it with a random password, keeps only the token and does not keep the password. DuckMail removes accounts after 24 hours. A custom name also leaves one unused random account behind.
- New DSL operation key `chain`: several requests for one operation.
- Its docs welcome integrations; no terms page was found.
- Checked: receiving a message in Chrome with fixed test replies, and the real server's CORS preflight. Creating a real account, the token's lifetime, real mail delivery, Firefox and Safari were not checked.

## Best Temp Mail provider

- New bundled provider, `best-tempmail`, using the keyless free tier of its documented API. Random names only; reading mail; inboxes live 2 hours.
- **Tight limits, per IP:** 3 new addresses a day and 150 requests an hour. Frequent mail checks can use up the hour; AltBox does not slow down for this provider. Custom names are off because one would spend two addresses.
- New host permission `https://api.best-tempmail.com/*`: its server sends no `Access-Control-Allow-Origin`.
- Its API page offers keyless use, but its terms also prohibit use by automated systems "without authorization". Ask the operator before release.
- Checked: live creation and empty inbox listing in Chrome and Firefox; receiving a message in Chrome with a fixed test reply. Real mail delivery and Safari were not checked.

## Your own provider key (Mailsac)

- A provider can need the user's own API key, pasted in Mail Provider settings. It is stored encrypted, re-encrypted with the other secrets when vault protection changes, and sent only to the origin it was saved for.
- New provider `mailsac`: random and custom names on `mailsac.com`, **public inboxes**. Its free key allows 1,500 operations a month, so AltBox checks it only while mail is expected or on manual refresh. Each new message costs two extra calls.
- Left out of first-run setup and automatic failover. Mailsac's terms allow free personal use; business use needs a paid plan.
- New DSL keys `auth.userKey` and `checkOnlyWhenExpected`. Three new strings in all eight locales; non-English wording needs review.
- Checked: in Chrome with fixed test replies, the refusal without a key, saving the key, receiving a message and its code; in Firefox, saving the key and the real server refusing a made-up one. No real Mailsac key was used; Safari was not checked. The skipped background check has no test.

## Addresses search screen

- Clicking the Addresses search bar, or typing in it (including after `/`), opens a search screen (focus alone does not, so Tab passes it): back button, the same search bar and filters, a Live/Inactive choice and the results. The page tabs and bottom bar are hidden, so leave the screen before switching pages. A split view keeps its detail pane.
- Back or Escape closes it and restores the earlier tab, search, filters and scroll position. It does not open while addresses are selected. No new strings.
- Checked: Chrome test `address-search-screen.e2e.ts`; open and Escape in Firefox; screenshots at 360 and 1400 wide in Chrome. Safari was not checked.

## Identities search screen

- The Identities search bar opens the same kind of screen: back button, search bar, filters and results. The Autofill tabs, bottom bar and identity picker strip are hidden. Back or Escape restores the earlier search, filters and scroll. The Settings subpage copy of the list has no search screen.
- Fixed: in a wide split view the identity editor opened over the list, not in the detail pane.
- Checked in Chrome and Firefox (`identity-search-screen` in both suites). The editor placement was checked in Chrome only. Safari was not checked.

## Filters tab and filter shortcuts

- The saved-filters tab inside Organize is now "Filters", described as "Your saved searches and filters" (all eight locales). This supersedes the tab wording under "One name for saved filters".
- A saved filter can have its own keyboard shortcut, set in the filter's editor in Organize and shown on its row. Pressing it on an extension page opens the mailbox with that filter. It does nothing in text fields, in dialogs, on websites, or with the Organize feature off.
- A shortcut needs Alt, or Ctrl/Cmd with Shift. Keys held by an app shortcut or another filter are refused; if an app shortcut is later set to the same keys, the app shortcut wins.
- Five new strings in all eight locales; non-English wording needs review.
- Filter shortcuts also refuse every Ctrl/Cmd+Shift letter, a hand-written list of browser and system keys for Windows, macOS and Linux (`reserved-shortcuts.ts`), and the keys assigned to AltBox's own browser commands. The list cannot be complete, and other extensions' shortcuts cannot be read. The app-shortcut recorder in Settings is unchanged.
- The default shortcuts for Addresses and Identities are now Alt+Shift+D and Alt+Shift+Y (were A and I, which Chrome on Windows and Linux takes). A saved A or I moves to the new default, so those two can no longer be assigned to these actions. Checked against Chrome's published list, not on Windows; Firefox's list could not be read.
- On macOS, Option types a symbol instead of the letter, so app and filter shortcuts with Option now read the key's position in that case. Unit tested with a simulated event, not with a real Mac keyboard.
- Checked in Chrome only, with unit tests and a test in `organize-new-filter.e2e.ts`. Not checked in Firefox or Safari.

## Shared suite: new specs ported

- `providers.cross.ts` and `address-search-screen.cross.ts` port the provider and Addresses search specs added since the first port. They pass in installed Chrome and Firefox, headless on macOS. The Playwright originals are kept.

## Two intermittent Firefox test failures

- The dock test now adds its new message under the mail lock, so a mail check in flight cannot write over it. The sidebar test waits for the Mailbox arrow to stop moving before clicking it. Test only.

## Svelte held at 5.63.1

- 5.64.0 made `bun run typecheck` report snippet type errors, so `svelte` is pinned to exactly 5.63.1. Typecheck (0 errors) and the Chrome and Firefox builds were run with it.
- The Activity averages test holds mail checks off, which had added their own timings. The Identities search back button now shows a pressed state.

## Shared suite runs every file

- `test:e2e:cross` now runs all `*.cross.ts` files instead of two named ones. The Selenium Firefox runner keeps only the autofill keyboard shortcut; its other checks are in the shared suite.

## Faster shared suite

- `test:e2e:cross` runs test files side by side; files that use the clipboard run one at a time, and a file that fails beside others is rerun alone. A file that passed first time is skipped until the build, the file or something it may import changes; `--full` and CI run everything. A new browser version does not invalidate this, so use `--full` after one.

## Autofill controls after a quick reload

- Reloading a page while the autofill code was still loading could leave the new page without controls, on every later reload of that tab too. The background now shares a pending load only within the same page. Seen in Firefox.

- Firefox runs wait for the sidebar opened at install to save its language, which could otherwise replace the language a test had set. Four files run at once by default.

## Safari install check

- `test:e2e:safari` installs the `build:safari` output into real Safari with ExtKitJS. It does not test behaviour: a test cannot grant the extension access to a site. macOS only; not run in CI.

- `test:e2e:cross` now runs on ExtKitJS's parallel runner instead of our own. A file is stopped after ten minutes, and four run at once however busy the machine is.
