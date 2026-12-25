# Firefox shortcut repair and CI browser coverage

Date: 2026-10-21. This follow-up supersedes the unresolved native Firefox shortcut result in [Browser E2E validation](Browser-E2E-Validation.md). It does not replace the earlier runs or claim native Safari verification.

## FIX-022 — Working browser-owned autofill default

**IMPLEMENTED and verified on Windows, Firefox 158.0.1.** The existing Alt+Shift+F binding registered and delivered trusted F/Alt/Shift events but did not dispatch the extension command. In the same installed executable and disposable-profile setup, Alt+Shift+Z dispatched the command and filled the form. The exact browser/operating-system component responsible for the F-specific failure remains UNVERIFIED; do not describe F as universally reserved by Firefox.

`defaultAutofillShortcut(browser)` in `src/utils/browser/command-shortcuts.ts` now supplies both default and mac suggested-key fields in `wxt.config.ts`:

| Build target                             | Website autofill default |
| ---------------------------------------- | ------------------------ |
| Firefox                                  | Alt+Shift+Z              |
| Chrome / Safari                          | Alt+Shift+F              |
| Other target names passed to this helper | Alt+Shift+F              |

The command name remains `autofill-form`; its production background/content pipeline and localized description are unchanged. These are manifest suggestions, not forced rewrites of browser-managed user choices. There is no startup commands.update migration. A user who explicitly assigned another shortcut can keep it or use Firefox's [Manage Extension Shortcuts](https://support.mozilla.org/en-US/kb/manage-extension-shortcuts-firefox) interface. Mozilla documents the platform-specific suggested-key semantics in its [commands manifest reference](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/commands).

The extension-local **Focus mailbox search** binding is a different action. Its Alt+Shift+F default and locale descriptions remain unchanged. Do not rename that action or its key merely because the browser-owned website-autofill default changed.

**Acceptance:** AC-BROWSERCMD-001 checks the target mapping; AC-BROWSERCMD-002 checks that the installed Firefox registered the shortcut declared by the built manifest; AC-BROWSERCMD-003 requires both the native command marker and real filled email/names/matching passwords. A callback invocation, marker alone, or later on-page-button success cannot substitute for the command case.

Evidence: six pure tests in `tests/unit/utils/browser-command-shortcuts.test.ts`; native runner command case; actual built manifests. Compared with the preceding build snapshot, only Firefox's two autofill suggested-key fields changed. Chrome and Safari manifests were identical.

## Native runner contract and results

`scripts/e2e-firefox.ts` reads the actual built manifest, chooses mac/windows/linux override or default, validates an Alt+Shift+letter shape, verifies the corresponding registered Firefox key, and sends that letter through standard WebDriver keyboard actions in Firefox's privileged UI context. Other shortcut shapes fail explicitly. No diagnostic rebinding, native-input workaround or direct command-callback invocation remains.

The existing six checks and real field assertions remain: popup/app/sidepanel documents with real runtime/storage reads, content injection, browser command filling, and the on-page Autofill All control. Native HTML documents are still loaded in tabs; this does not prove actual popup/sidebar-container dismissal behavior or full native scenario parity.

New optional runner inputs:

- `FIREFOX_E2E_BINARY`: explicit installed executable; otherwise retain cached-executable selection and Selenium Manager fallback. It never selects the user's personal profile.
- `FIREFOX_E2E_OUTPUT_DIR`: absolute or repository-relative evidence directory; default `.wxt/e2e-firefox`. Screenshots, coverage.json and the WebDriver profile root use it. The driver creates a temporary profile beneath that root and quits it afterward.
- Existing `FIREFOX_E2E_PORT` continues to select the local demo server, default 5174.

Reports additionally retain the actual browserVersion and selected binary. XPI packaging still uses the pre-existing fixed temporary filename; concurrent runner isolation is not promised.

| Executable / environment                                                    | Verified result                                                             | Local evidence                                                                                   |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| User-installed Microsoft Store Firefox 158.0.1, Windows, fresh test profile | 6/6 passed, including manifest-declared Alt+Shift+Z and actual field output | `.wxt/firefox-shortcut-installed-verified/coverage.json` and matching log                        |
| Selenium-cached Firefox 158.0.1, Windows, separate fresh test profile       | 6/6 passed, including the same command case                                 | `.wxt/firefox-shortcut-cache-verified/coverage.json` and matching log                            |
| Native Linux/macOS Firefox after this change                                | UNVERIFIED locally                                                          | Existing Ubuntu CI job is configured to run the native suite; it was not remotely triggered here |
| Native Safari                                                               | UNVERIFIED                                                                  | Windows WebKit results remain engine evidence only                                               |

Both final Firefox runs installed the rebuilt production bundle in a temporary XPI with only the existing test bootstrap/localhost grant. The bootstrap did **not** change the command binding. Personal browser profiles, sessions, settings and installed add-ons were not accessed or modified. No live external signup or provider operation was performed.

## CI-REVIEW-001 — What happens on GitHub

This is a review of active workflow definitions, not evidence that a remote GitHub Actions run passed. No workflow was dispatched, repository change pushed, or live branch-protection setting modified.

| Event                                                  | Configured browser work                                                                                                                                      | Conditions and limits                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Open/update/reopen a PR targeting main or master       | `pr-validation.yml`: native Firefox via Selenium/Xvfb; actual Chromium extension via Playwright/CDP; Chrome, Firefox and WebKit engine mirrors; WebKit smoke | Browser jobs depend on validate completing successfully. Changes only under docs/, docs-site/ or Markdown skip this heavy workflow. Tests execute on Ubuntu. |
| PR targeting main                                      | `web-demo.yml`: rebuilt website demo tested in Chromium, Firefox and WebKit                                                                                  | Separate workflow, without the heavy suite's docs-only path exclusion. Tests use demo APIs, not native extension permissions.                                |
| Direct push to main                                    | `web-demo.yml` runs the three-engine website-demo tests; `main-push-validation.yml` runs audit/typecheck/isolated unit tests                                 | The main-push workflow explicitly omits extension builds and native extension E2E. The demo build is a separate job/workflow.                                |
| Direct push to master                                  | Main-push audit/typecheck/isolated unit tests                                                                                                                | Website-demo push trigger is main only. No native extension browser suite is configured for a plain master push.                                             |
| Plain push to another branch without a qualifying PR   | None of the extension-validation browser jobs above                                                                                                          | A qualifying PR update can separately trigger the PR workflows.                                                                                              |
| v-prefixed tag / release dispatch                      | `release.yml` builds Chrome/Firefox/Safari and runs its static/unit checks                                                                                   | It does not run the native/mirror browser suites. Building a target is not browser behavior verification.                                                    |
| Safari smoke manual dispatch / weekly Monday 06:00 UTC | `safari-smoke.yml`: macOS packaging, Xcode build and wrapper-app boot                                                                                        | SCAFFOLD: the extension-enable/behavior assertion step is still a notice/warning. Native extension behavior is not asserted.                                 |

PR validate uses the Bun version declared by package.json, installs dependencies, runs audit/typecheck/isolated unit tests, and builds all three targets. The native Firefox job then rebuilds Firefox and invokes `xvfb-run --auto-servernum bun run test:e2e:firefox` with a 15-minute job budget. Chromium's budget is 30 minutes; the three engine-preview jobs each have 45 minutes; WebKit smoke has 25 minutes. There is no continue-on-error on these browser jobs. Matrix fail-fast=false allows other engines to finish after one fails; it does not turn that failure into success.

Native Firefox and engine-mirror reports upload with always(), including failures. Chromium uploads its Playwright report/results on failure. Web-demo evidence uploads with always(). The WebKit smoke job has no separate artifact-upload step. Rapid updates cancel older runs within the same configured concurrency group.

**Merge enforcement is separate.** Local branch-protection tooling defaults to requiring `PR Validation / validate`; extra E2E contexts and/or a required-workflow ruleset can be configured separately. Live repository settings were not queried. Do not promise that every browser job blocks merging merely because it is defined. No Windows-native Firefox job is currently present; this Windows regression was verified locally.

Evidence: complete `.github/workflows/pr-validation.yml`, `main-push-validation.yml`, `web-demo.yml`; Safari scaffold/trigger steps; release build/test commands; `DEFAULT_REQUIRED_CONTEXTS` and required-workflow configuration in `scripts/enforce-branch-protection.ts`. Cross-reference [Deployment specification](../04-engineering/Deployment-Specification.md) and [Branch Protection Policy](../04-engineering/Branch-Protection-Policy.md).

## Final validation

Typecheck: zero errors/warnings. Scoped format and repository check: passed. Audit: 28/28 gates. Chrome, Firefox and Safari builds: passed; generated manifest defaults verified. Six focused shortcut-default tests passed. Full isolated unit suite: **3,480 passed, zero failed, 19,392 assertions across 319 files**, in 70.38 seconds. Execution log: `.wxt/firefox-shortcut-units.log`.

Preservation: all 918 staged paths retain the identical staged binary-diff SHA-256 `55a37d9efa9c558c7a90abf464f53bc82f635e23fbac98c74dde441f7b9bd21e`. Unstaged diff blocks outside the five intentionally edited tracked files (`AGENTS.md`, `README.md`, `wxt.config.ts`, `scripts/e2e-firefox.ts`, `docs/firefox-devtools-mcp.md`) match the task-start snapshot. Prior hunks inside the edited files remain represented, including the web-demo build routing and native Firefox executable/profile setup. No files were staged or committed. The frozen reconstruction inventory SHA-256 remains `1a0801c9005cc4961b47095fe2c2ad194601a2b36a80aebfc6f051bcae492602`. All relative Markdown file targets across the 150 documents in docs-2 resolve; this file check does not validate fragment anchors or external websites.
