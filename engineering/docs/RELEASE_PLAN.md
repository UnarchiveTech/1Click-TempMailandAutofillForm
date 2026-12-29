# Release Plan

How a version ships from commit to stores. Decisions recorded 2026-09-03.

## Model (agreed)

- **A new version on main is a release** (changed 2026-12-30). Bump with
  `bun run bump-version <version>`, commit and push. CI (`release.yml`) builds, verifies
  manifest versions, creates the `v<version>` tag and the GitHub Release. A version with a
  `-` (for example `3.0.1-beta-1`) is a pre-release. It must be newer than every tag, or the
  run fails.
  Pushing a tag by hand still works but is not needed.
- **Betas number themselves.** Write `3.0.0-beta` (in `package.json`, or to
  `bump-version`); the commit hook or `bump-version` makes it `3.0.0-beta-001`, then `-002`.
- **A released version is never replaced**, force push or not. To fix a release, bump to the
  next version.
- **Chrome + Firefox store submissions are automated** via a manual `workflow_dispatch`
  `submit` job (dry-run first, then upload-only, then submit for review).
- **Safari is always a manual App Store Connect upload** (no public API exists).
  First upload happens this release cycle; later releases repeat the same upload click.
- **Edge is optional later** - Edge Add-ons accepts the Chrome zip, so there is no
  separate Edge artifact. The `submit` job already supports it via the Chrome zip once
  `EDGE_*` secrets exist.

## One release, end to end

```
bun run bump-version X.Y.Z, commit, git push origin main
        │
        ▼  ── CI/CD (100% automatic) ─────────────────────────────
        │  • checks + unit tests (every PR)
        │  • builds Chrome + Firefox + Safari
        │  • verifies each .output/<browser>-mv3/manifest.json version
        │  • Firefox sources zip → workflow artifact (Actions run, ~90 days)
        │  • GitHub Release page:
        │      chrome-extension-<version>.zip
        │      firefox-extension-<version>.zip
        │      safari-extension-<version>.zip
        ▼
┌──────────────────────────────────────────────────────────────┐
│  Store submission                                             │
│                                                               │
│  Chrome/Firefox: dispatch "Submit to stores" (wxt submit)     │
│    run 1: dry_run=true        (credentials check)             │
│    run 2: dry_run=false       (uploads drafts only)           │
│    run 3: submit_review=true  (push for store review)         │
│                                                               │
│  Safari (manual, per release):                                │
│    download safari-extension-<version>.zip → App Store        │
│    Connect → app → Xcode Cloud tab → Safari Web Extension     │
│    Packager → Upload → TestFlight → submit for review         │
└──────────────────────────────────────────────────────────────┘
```

## What is never automated

- Store account registration and first-time listings.
- Apple/AMO/CWS human reviews.
- The Safari packager upload (Apple web UI only).
- Bumping/releasing itself (intentionally manual).

## Activation checklist (one time per store)

### Chrome (Web Store API credentials)

1. Run `bun wxt submit init` locally and follow the prompts.
2. Save every value it prints as GitHub secrets (repo Settings → Secrets and
   variables → Actions). The job supports two auth styles:

   | Style                          | Secrets                                                                                                                   |
   | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
   | API v2 (preferred)             | `CHROME_EXTENSION_ID`, `CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL`, `CHROME_SERVICE_ACCOUNT_PRIVATE_KEY`, `CHROME_PUBLISHER_ID` |
   | API v1.1 (deprecated fallback) | `CHROME_CLIENT_ID`, `CHROME_CLIENT_SECRET`, `CHROME_REFRESH_TOKEN`                                                        |

3. Dispatch "Submit to stores" → keep `dry_run` true → confirm credentials pass.

### Firefox (AMO API keys)

1. Account exists; generate the API credentials at
   https://addons.mozilla.org/en-US/developers/addon/api/key/ (JWT issuer + secret).
2. Add secrets: `FIREFOX_EXTENSION_ID`, `FIREFOX_JWT_ISSUER`, `FIREFOX_JWT_SECRET`.
3. Dispatch with `dry_run` false (upload draft) → verify on AMO → rerun with
   `submit_review` true when ready.

### Safari (first upload, this cycle)

1. Prereqs done: Apple Developer Program enrolled; App Store Connect app record
   exists (macOS platform) with a bundle ID (e.g. `com.unarchivetech.1click-temp-mail`).
2. Build the store zip: `bun run package:safari` → `safari-extension-<version>.zip`
   (contents of `.output/safari-mv3`, `manifest.json` at archive root).
3. App Store Connect → your app → Xcode Cloud tab → Safari Web Extension Packager →
   Upload the zip. Packaging runs in the cloud (counts against the 25 h/month Xcode
   Cloud included with the Developer Program).
4. TestFlight → verify the extension in real Safari.
5. Submit the packaged build for App Store review.

### Edge (optional, later)

1. List once on Microsoft Edge Add-ons (submit the Chrome zip manually the first time).
2. Add secrets `EDGE_CLIENT_ID`, `EDGE_API_KEY`, `EDGE_PRODUCT_ID`.
3. The `submit` job then auto-includes Edge (reusing the Chrome zip). No separate
   artifact exists or is needed.

## Safety rules baked into release.yml

- `submit` job is `workflow_dispatch`-only: a release never publishes to a store.
- `dry_run` defaults to true; `submit_review` defaults to false (upload-only).
- Missing secrets fail the job with a message pointing at this file.
- The dispatch builds zips from the current HEAD - dispatch only when the
  `package.json` version is the one intended for the stores.

## Branch protection for `main` (GitHub UI checklist)

PR validation only protects the branch if its checks are **required**. Set this up once in repo Settings → Branches → Add rule for `main`:

- [ ] **Require a pull request before merging** - at least 1 approval.
- [ ] **Require status checks to pass before merging** - mark all of the following as required (use the exact names shown in the PR status list; they come from the job names in `pr-validation.yml`):
  - `validate` (audit + typecheck + unit tests + build all browsers)
  - `E2E Chrome (Playwright + Chromium)` (full Playwright/CDP suite)
  - `E2E Firefox (Selenium)` (Selenium smoke suite)
- [ ] Optionally: **Do not allow bypassing the above settings** - keep admins covered too, or the checks are easily skipped.
- [ ] Optionally: require **linear history** and/or **signed commits** if you want a stricter commit log.

Notes:

- The three checks run on every PR (including fork PRs - they need no secrets).
- **Docs/README-only PRs skip the whole suite** (`paths-ignore` in `pr-validation.yml` for `docs/**`, `docs-site/**`, `**/*.md`). With required checks enabled, such a PR can show a pending "Expected" check - approve/override it, or temporarily drop the requirement for tiny doc PRs.
- `docs-deploy` / `docs-preview` run after merge on `main`, not as PR checks.
- If a check is renamed later, re-select it in the branch rule - GitHub will warn about stale required checks on old PRs.
- Optional extra (start NOT required): `E2E WebKit (engine smoke)` runs the built Safari content scripts on a real WebKit engine (no macOS needed) - promote it to a required check once you have seen it stable across a few PRs.

## Local commands for manual fallback

```bash
bun run build:chrome     # Chrome only build
bun run package:safari   # Safari store zip (manifest at root)
bun run zip:firefox      # Firefox zip + sources zip (AMO manual path)
bun run build:all        # Chrome + Firefox + Safari
```
