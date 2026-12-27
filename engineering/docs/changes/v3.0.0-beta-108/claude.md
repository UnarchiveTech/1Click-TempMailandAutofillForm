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
- `main` has no branch protection; `check-branch-protection` fails until it does.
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
