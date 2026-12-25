# Deployment specification

Repository policy tooling is specified separately in [Branch Protection Policy](Branch-Protection-Policy.md). Its checker can skip with exit0 when verification is unavailable; its enforcer constructs classic/ruleset requests with the documented preservation and replacement limits. Source review does not establish current live GitHub settings.

## DEPLOY-001 — Extension artifacts

Standalone dependency inputs are supplied in [Dependency Reconstruction](Dependency-Reconstruction.md), including full manifest/lock data and installation-hook limits. This is configuration evidence; rebuilding/packaging the reconstructed application is a separate execution.

Build Chrome, Firefox and Safari separately or with build:all. Output `.output/chrome-mv3`, `.output/firefox-mv3`, `.output/safari-mv3`. Install the Chrome unpacked directory in developer mode; Firefox can use a temporary packaged add-on; Safari requires a native wrapper, not direct loading of the raw WXT directory. Archive commands zip one/all targets; Firefox additionally needs a rebuildable source archive for review. Safari store packaging is a separate `package:safari` command invoking its packager script.

Manifest version derives from VERSION_OVERRIDE (leadingv removed), then package.json, then development fallback. Sanitizer produces up to four nonnegative integer components, each capped65535; it appends the prerelease digit sequence when fewer than four valid core segments exist (not always into a fourth slot). This is a permissive mapping, not full SemVer/store validation. [Detailed mapping and parity checks](Audit-Version-and-Type-Coverage.md) specify exact edge cases and evidence limits. Tag version and package version must agree for tag releases. Browser-localized name/description/command labels come from generated public dictionaries. Full app/popup document title uses runtime localization, distinct from manifest substitution.

## DEPLOY-002 — PR validation

PRs against main/master and manual dispatch run validation; docs/docs-site/Markdown-only changes skip the heavy suite. Superseded same-PR runs cancel. Ubuntu validation installs the Bun version declared in package.json and dependencies, runs audit, typecheck, isolated tests, all-target build. Dependent jobs separately build/run native Firefox, native Chromium, three engine mirrors, and WebKit smoke. Native Safari remains a separate opt-in/weekly macOS packaging/app-boot scaffold without extension behavior assertions. [Verified workflow coverage](../05-traceability/Firefox-Shortcut-and-CI-Verification.md#ci-review-001--what-happens-on-github) distinguishes configured jobs from remote results and merge enforcement.

Evidence: `.github/workflows/pr-validation.yml`; package scripts. No CI execution is claimed in this documentation run.

## DEPLOY-003 — Tagged release

Release workflow runs on `v*` tags or manual dispatch; plain main pushes are not release triggers. Version job verifies tag/package agreement and sanitized manifest expectation. Build matrix Chrome/Firefox/Safari installs dependencies, runs Biome/typecheck/translations/isolated tests, builds with resolved VERSION_OVERRIDE, checks actual manifest version, and uploads browser archives. Firefox sources remain a workflow artifact rather than a GitHub Release asset.

Only a tag-triggered run creates/updates a GitHub Release. Hyphenated versions are prereleases. Existing release reruns replace browser archives; a new release generates notes. Edge uses the Chrome archive rather than a separate build artifact.

## DEPLOY-004 — Optional store submission

Store submission is manual workflow_dispatch. Default dry_run=true; default submit_review=false. Stable package version is required. Fresh Chrome/Firefox zips are built by this job. It is independent of the separate version/build job dependencies; do not assume the manual VERSION_OVERRIDE automatically changes this job's zip commands or package-version prerelease guard.

Chrome auth prefers service-account APIv2 when configured, otherwise client/secret/refresh-token credentials. Firefox uses extension ID and JWT issuer/secret. Optional Edge requires all of clientID/APIkey/productID when any is provided and submits Chrome zip. Dry run checks credentials without upload; non-dry upload defaults to draft unless review requested. These are workflow behaviors, not an instruction to publish during reconstruction.

Secret **names**, never values: CHROME_EXTENSION_ID; CHROME_CLIENT_ID/CLIENT_SECRET/REFRESH_TOKEN; CHROME_SERVICE_ACCOUNT_CLIENT_EMAIL/PRIVATE_KEY; CHROME_PUBLISHER_ID; FIREFOX_EXTENSION_ID/JWT_ISSUER/JWT_SECRET; EDGE_CLIENT_ID/API_KEY/PRODUCT_ID. The workflow token has job-scoped repository/action permissions. Safari publishing is not performed by this submit job.

Safari packager recursively includes all files from `.output/safari-mv3`, normalizes archive separators, requires manifest.json, and uses fflate ZIP level9. Output at repository root is `safari-extension-<VERSION_OVERRIDE without v or package version>.zip`; manifest.json sits at archive root, without a parent folder. This produces upload input for Apple's packager; it does not build/sign/notarize an App Store app itself. Native wrapper behavior remains the Safari workflow's separately qualified coverage.

Evidence: `.github/workflows/release.yml`; `src/utils/version-sanitize.ts`; `scripts/package-safari.ts`.

## DEPLOY-005 — Public docs and website demo

The repository contains separate docs-site generation/deployment and static website-demo workflows. [Website Demo Specification](Web-Demo-Specification.md) defines its exact build, adapter, fixture, network, local hosting, CI and Cloudflare deployment contracts. It is distinct from a native/store extension. Hosting credential values and existing deployed data must not be copied into docs-2. Both docs deployment/preview workflow sources are completely reviewed in DEPLOY-007 below; actual GitHub hosting/third-party action execution remains unverified.

The current docs builder reads docs-site/content Markdown into static dist pages, copies public assets/styles and emits .nojekyll. Default base path /1click/, overridable by DOCS_BASE_PATH. Index emits root index.html; other slugs emit `<slug>/index.html`. Curated order is Overview, Installation, Mailbox, Autofill, Automation, Settings, Privacy, WebMCP. Search index stores slug/label/title/href and first4000 plain-body characters. Embedded JSON escapes `<` with a JSON Unicode escape, not HTML entities. Theme screenshots carry data-light/data-dark URLs. Link checker checks href/src/**both theme attributes** whose URL starts at configured base; it does not validate remote destinations or fragment IDs. Local docs preview rebuilds with base /, serves on3000 using serve or Python fallback; rebuild with production base afterward. [Complete site text/style/glyph/image inputs](Documentation-Site-Content-and-Visual-Contract.md) now support standalone reconstruction, with source versus retained-image/native/deployment evidence explicitly distinguished.

## DEPLOY-006 — Main push and local fixture server

Main/master direct pushes and dispatch run a separate read-only Ubuntu workflow: install the package.json Bun version/dependencies, audit, typecheck, isolated tests. Markdown/docs-only paths skip heavy checks. It intentionally omits build:all and native extension E2E; PR and release workflows own compilation. A separate web-demo workflow runs three-engine demo tests on main pushes, but not master pushes. Same-ref concurrent runs cancel. Do not infer native extension testing from a green direct-push gate.

The older `dev:demo` server serves static demo fixtures on DEMO_PORT default5173, allowing wildcard CORS for extension tests; OPTIONS204. It decodes requested path before containment checks, removes optional /demo prefix, defaults index/root to signup-social.html, checks resolved relative containment and realpath containment to reject traversal/symlinks. Invalid encoding400, absent/escaped file404, file read exception500. Its listen call does not explicitly restrict the host to127.0.0.1, unlike the website preview server. It is a developer fixture server, not the isolated website backend or a mail provider.

## DEPLOY-007 — Documentation production and PR preview workflows

Complete .github/workflows/docs-deploy.yml triggers main push or workflow_dispatch. Push path filter includes docs-site/**, scripts/docs-*.ts, the docs-screenshots e2e source, src/**,public/**,package.json,bun.lock,wxt.config.ts and itself; a docs-2-only change does not match that production push filter. Workflow token permissions contents:write, concurrency group docs-deploy-main with cancel-in-progress:false. Single Ubuntu job uses checkout@v7, setup-bun@v2/latest, cache@v6 for ~/.bun/install/cache and node_modules keyed by runner OS plus all matching manifest/lock hashes (OS-bun fallback), frozen install, Playwright Chromium with dependencies, bun run build, then xvfb-run -a Playwright docs-screenshots with project extension-chrome. Only afterward build docs and check links. Native extension screenshot source specifies what that capture actually asserts; the workflow title is not fresh capture evidence.

Deploy delegates JamesIves/github-pages-deploy-action@v4 with branch gh-pages, folder docs-site/dist, clean:true, clean-exclude pr-preview/, cname docs.unarchive.tech. Those are exact authored parameters, not proof the DNS/Pages setting, external action implementation or deployed content currently matches. No independent job in this workflow runs the complete application audit/unit suite merely because screenshot/build succeeded. Its run/build script may contain their own named checks as specified elsewhere.

Complete docs-preview.yml triggers pull_request opened/reopened/synchronize/closed with the analogous path filter pointing at itself, or dispatch. Permissions contents:write and pull-requests:write. Group docs-preview-${PR number || run_id}, cancel-in-progress:true. Job condition permits dispatch or same-repository PR head; fork PR does not get this preview job. Checkout always runs. All setup/cache/install/Chromium/build/screenshot/docs-build/link-check/artifact steps are conditional on action!='closed'; close event still delegates the final preview action with action:auto rather than rebuilding.

Preview build/link-check both set DOCS_BASE_PATH=/pr-preview/pr-${github.event.number}/. Dispatch uses run_id fallback only in the concurrency group, **not** in this base-path expression; no explicit required PR-number input or separate dispatch base is declared. Do not invent a validated dispatch PR URL. After build/check, upload-artifact@v7 name1click-docs-preview, path docs-site/dist, missing files error. Final rossjrw/pr-preview-action@v1 gets source-dir docs-site/dist/, preview-branch gh-pages, umbrella-dir pr-preview, action:auto and wait-for-pages-deployment:true. The source delegates create/update/delete/comment/deployment waiting to that action; its behavior for manual/no-PR/closed events and live branch permissions is UNVERIFIED here. GitHub Pages enabling is an external prerequisite named by the source comment, not provisioned by an explicit step in these workflows.

These two workflows were read as configuration only, not executed or used to publish. Exact action version tags are part of reproducibility, but the referenced tag's remote implementation/availability is not vendored into docs-2 or certified immutable.

| ID               | Preconditions / action                                                   | Expected configured behavior                                                                                                       |
| ---------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| AC-DEPLOYDOC-001 | Main source/docs-site push versus docs-2-only push.                      | Exact production path filter/main branch; dispatch available, no automatic production trigger from docs-2 alone.                   |
| AC-DEPLOYDOC-002 | Production job follows successful install/build/capture.                 | Frozen install, Chromium/Xvfb capture, docs build/link check then delegated gh-pages clean preserving pr-preview/CNAME parameters. |
| AC-DEPLOYDOC-003 | Same-repo versus fork PR; close event.                                   | Job ownership condition; close skips build/artifact chain, final action:auto still invoked.                                        |
| AC-DEPLOYDOC-004 | Manual preview dispatch with no PR number.                               | Concurrency run_id fallback, but base path has no equivalent fallback/input; external action outcome unverified.                   |
| AC-DEPLOYDOC-005 | Preview artifact absent or final hosting action unavailable.             | Missing artifact is configured error; no guarantee external action/DNS/Pages/current branch succeeds.                              |
| AC-DEPLOYDOC-006 | Compare source-defined pipeline with actual repository release/CI state. | Source review only; no inferred fresh screenshot, full audit/test pass or deployment receipt.                                      |
