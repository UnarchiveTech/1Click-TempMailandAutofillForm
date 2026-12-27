# Technical specification

## TECH-001 — Runtime and toolchain

[Dependency Reconstruction](Dependency-Reconstruction.md) now supplies the complete package manifest and410-tuple lock graph, including alias/override/platform/integrity data. Declared ranges and exact resolved identities remain distinct; no installation/build success is inferred from exporting those public configuration records.

Product package: `1click-temp-mail-autofill-form`, version **3.0.0**, ESM, MIT, author UnarchiveTech. Three extension HTML surfaces share a Svelte application: popup, sidepanel, full app. WXT builds Manifest V3 targets Chrome, Firefox, Safari. These target names are build configurations, not proof of identical native browser support.

| Runtime dependency | Declared version | Role                                           |
| ------------------ | ---------------- | ---------------------------------------------- |
| Svelte             | ^5.57.2          | Runes, components, snippets, UI lifecycle      |
| svelte-i18n        | ^4.0.1           | Reactive in-app translation                    |
| DOMPurify          | ^3.4.17          | HTML sanitization                              |
| css-tree           | ^3.2.1           | Parsed CSS filtering                           |
| fflate             | ^0.8.3           | Compressed export/import paths                 |
| hash-wasm          | ^4.12.0          | Argon2id derivation, Argon2-only bundle import |
| qrcode             | ^1.5.4           | QR generation                                  |

Build stack: WXT ^0.21.4, WXT Svelte module ^2.0.5, Vite ^8.3.5, Svelte Vite plugin ^7.3.1 (override ^7.3.0), Tailwind+Vite plugin ^4.3.3, TypeScript6.0.3, native TypeScript alias7.0.2, svelte-check ^4.7.7. Quality/test stack: Biome ^2.6.2, Bun types ^1.4.4, Playwright ^1.64.1, jsdom ^30.1.3, Selenium ^4.51.0, Lefthook ^2.2.2, jsonc-parser ^3.3.1. These are declared ranges, not a lockfile-resolution claim. The package manager is pinned to Bun1.4.4; CI reads that pin from package.json. Preserve a lockfile for a reproducible rebuild. Earlier dependency exports are historical snapshots, superseded by these current declared versions.

Evidence: `package.json`, `bun.lock`, `wxt.config.ts`.

Observed lock-resolution checkpoint2026-10-18: jsdom30.1.3, svelte-check4.7.7, @asamuzakjp/css-color7.1.7, @asamuzakjp/dom-selector10.0.4, undici8.12.2 and undici-types8.12.2. These are current lock entries, not an installed-node_modules consistency check or new dependency test. A bun.lock hash change was detected during documentation review, inspected and reconciled into current inventory; original baseline retained, no lockfile edit/restoration by this task. Reconstruction should resolve/lock its declared dependency contract and verify behavior rather than assume a copied version range fixes all transitive resolutions forever.

## TECH-002 — Source and compilation boundaries

- `src/entrypoints`: WXT entry scripts/HTML, background, content gate/runtime, WebMCP page/bridge, user-agent script.
- `src/ui`: views, layout/navigation/overlays, dialogs, reusable composites/primitives/icons.
- `src/features`: behavior controllers for addresses/mail/autofill intelligence/identities/logins/settings/backups/automation/analytics/demo/navigation.
- `src/utils`: storage/locking/crypto/network/DSL/email/OTP/theme/i18n/UI mechanics.
- `src/config`: declarative provider/domain/field/detection inputs.
- `src/styles.css` and `src/styles`: Tailwind entry and shared theme/state/spacing/action CSS.
- `public`: public icons, browser locale messages, offscreen audio document and other static resources.
- `scripts`: generators, audit gates, docs/demo/build/release/browser probes.
- `tests`: unit/component/integration/e2e and engine preview lanes.

Use explicit imports; WXT auto-import scanning is disabled. `@` resolves to `/src`; TS aliases cover primitives/composites/blocks/views. TS targets ES2020 with ES2021.Intl and DOM libraries, bundler module resolution, strict checking, no emit. A separate TS-only program checks unused declarations because general Svelte compilation cannot reliably judge snippet consumers.

JSONC is transformed at build time using a pre-plugin that strips comments/trailing commas into a JSON module. A packed-locales plugin and an HTML-entry-only shared-i18n plugin avoid shipping full UI dictionaries into the background graph. Background/content translation sets are generated separately. No runtime CDN script loading is required for UI libraries.

Views are lazy-loaded; shared shell stays separate. Chunk warning threshold500KB; modulepreload is disabled to avoid content cross-world preload mismatch. Rollup plugin-timing diagnostic is disabled; this is not a disabled functional check. CSS is declared side-effectful so tree shaking retains it.

Evidence: `wxt.config.ts`; `tsconfig.json`; `tsconfig.ts-only.json`; `scripts/vite/packed-locales.ts`; `src/ui/blocks/layout/lazy-view.svelte.ts`.

## TECH-003 — Developer commands

Install dependencies with `bun install`; prepare runs WXT prepare and installs Lefthook. Development defaults to Chrome (`bun run dev`); explicit dev:chrome/dev:firefox/dev:safari choose targets. `build` builds Chrome and checks stale output; build:chrome/firefox/safari build individually. `build:all` builds all three then checks navbar flags and stale builds. Outputs are `.output/<browser>-mv3`; WEB_DEMO_BUILD=1 uses `.output/web-demo-extension` and base `/1click/extension/`.

Normal implementation verification sequence in repository guidance: typecheck → format → check → build. Locale edits additionally require translation and generated-locale checks. `bun run all` currently spells format → audit → typecheck → test → build (Chrome default). Do not confuse those two orders or claim all targets are built by `all`.

`typecheck` runs `svelte-check --tsgo-experimental-api --tsconfig ./tsconfig.json` followed by `bun check --no-script --project ./tsconfig.ts-only.json`. Bun's native TypeScript checker replaces only the second TS-only pass. The `--no-script` flag prevents the package's Biome `check` script from shadowing the built-in checker. Svelte component diagnostics still require svelte-check. TypeScript and the native compiler alias remain dependencies of that framework tooling.

`format` writes Biome formatting; `check` is read-only Biome check with errors on warnings. Bun1.4.4 also supplies native formatting, including Svelte, but this project retains its existing Biome format, import-order and lint contract; it does not run two competing formatters. `test` removes compiled component-test modules before isolated tests; it writes build/test artifacts. `clean` invokes WXT clean. These commands were subsequently executed during the implementation work; historical documentation-only statements do not describe current verification.

## TECH-004 — Environment inputs

`VERSION_OVERRIDE`: strips leadingv and overrides manifest build version. `WEB_DEMO_BUILD=1`: alternate output/base. `NODE_ENV`: controls dev localhost host permissions and dev-only storage lock assertions. `CI`: forbids focused Playwright tests and enables one retry. `PW_CHROMIUM_EXEC`: explicit native Chromium executable for test fixture. `E2E_MIRROR_RUN`: sanitized per-run evidence directory. Release/store credentials are environment secret inputs; only their names and roles may be documented, never values.

The app is primarily local extension execution plus configured services. There is no mandatory developer-hosted mailbox backend in this repository. Endpoint presence must not be mistaken for code implementing those external mail servers.

## TECH-005 — Reconstruction constraints

Preserve popup/sidepanel/app parity, message permission boundaries, ID-keyed mail persistence, current Argon2 formats, localization, and fitting/state-layer contracts. Framework versions may be substituted only if observable behavior is retained and compatibility verified. Exact visual/declarative inputs accompany this specification; large implementation function bodies are intentionally not reproduced.

## TECH-006 — Ambient declarations and tiny runtime entrypoints

Complete declaration-only owners were read. They describe compiler surfaces and emit no runtime polyfill or permission grant:

| Source                                     | Declared contract / reconstruction implication                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/global.d.ts`                          | Global browser **and chrome** both typed as WXT Browser; CSS imports; JSONC default export unknown. WXT imports:false still requires actual runtime imports. Type declaration does not create a global or make browser-specific methods cross-browser. JSONC transform is in WXT build config.                                                                                                                           |
| `src/utils/email/css-tree.d.ts`            | Minimal CssNode with type, optional name/property/important/prelude/block/value and children.toArray; parse contexts stylesheet/declarationList with positions/error callback, generate/walk and ident.decode. Not complete upstream AST/schema or runtime CSS safety guarantee.                                                                                                                                         |
| `src/utils/security/hash-wasm-argon2.d.ts` | Deep UMD-module specifier re-exports root package's argon2id type. Does not implement/initialize wasm, modify KDF policy or validate encrypted records.                                                                                                                                                                                                                                                                  |
| `scripts/selenium-webdriver.d.ts`          | Minimal Builder browser/version/options/service/build; ALT/SHIFT keys; chained pointer/keyboard Actions; ShadowRoot CSS lookup/WebElement rect-click; WebDriver navigate/executeScript/wait/actions/screenshot/quit. Two declarations of firefox.js merge Options/ServiceBuilder with Driver installAddon/setContext. Narrow local shim, not proof every imported runtime method exists or Firefox/Safari native parity. |
| `tests/e2e/pngjs.d.ts`                     | PNG.sync.read Buffer→width/height/data Buffer only. Actual decoder dependency/runtime and pixel-oracle limitations remain in native/glyph test owner.                                                                                                                                                                                                                                                                    |

Complete tiny entrypoints corroborated: `src/entrypoints/entrypoint.ts` defines an empty unlisted script; it performs no application startup. `src/entrypoints/content-runtime.unlisted.ts` defines the heavy unlisted script and synchronously invokes startContentRuntime from its callback. Eligibility/authorization/idempotence live in background injection and runtime owners, not in this wrapper. Do not register the heavy wrapper as an independent all-URLs static content script during reconstruction.

## TECH-007 — Selected public barrels are not feature initializers

Complete `src/ui/components/primitives/index.ts` re-exports exactly seven default components under named exports: Btn, Checkbox, Dropdown, IconButton, InputField, Radio and Toggle. Its “all shared primitive components” comment is broader than this actual export list: Avatar/Badge/FaviconImage and other primitives exist but are imported by their own modules. The barrel contains no local component, state or initialization logic. Current source consumers include settings, workspace and dialog owners; re-exporting does not create seven controls in every importer.

Complete `src/features/intelligence/index.ts` is a selected named/type re-export API. Its groups are accessibility classification; active inbox metadata/address usage; autofill planning; blocklist learning; conflict watchers; deep DOM queries; dry-run preview; selected field-map/timing/FormScore methods; freshness and identity routing; lifecycle/locale/notification/provider-health helpers; signup page detection; site outcome memory; selected site-rule/SmartAutofill/storage methods; primary submit actions; undo stack; wizard helpers; and all exports of its types module. Exported types include address usage, dry-run rows, field maps, freshness candidates, signup outcome/ref/progress, site rules, smart settings, undo and wizard contracts. Direct submodules have additional methods not re-exported here; a barrel omission is not evidence a feature is absent.

The intelligence barrel contains no own startup call, event registration, background handler or persistence action. Dependencies retain their independently documented initialization behavior when evaluated; actual bundler tree shaking/chunk inclusion must not be inferred solely from this file. An exact-root production import search found no current src consumer of this intelligence barrel; active source imports its submodules directly. Primitive-barrel usage is active. These are availability/wiring distinctions, not new product functionality or measured bundle-performance results.

## TECH-008 — Root configuration boundaries

Complete root configuration was corroborated at final review. `.gitattributes` declares text auto-normalization/LF and binary png/jpg/jpeg/gif/ico/webp/woff/woff2. Gitignore excludes dependency/build/cache/output/environment/scratch/browser-download directories, named old reports and `_old_flat.json`; tracked-but-ignored files remain outside the shared source lister through its no-index ignore check. The documentation snapshot's denominator is1,094 existing accepted files, not every file physically on disk. Biome independently excludes generated `tests/visual/preview-responsive-button-layout-module.js`; it is described through its generator rather than counted as an independently reviewed authored file.

Biome: Git integration enabled/useIgnoreFile, ignoreUnknown=false, maximum file size4,194,304; includes `**` with the generated-module exclusion. Formatting enabled, formatWithErrors=false, spaces2, line width100, LF; JS single quotes/JSX single quotes, as-needed property quotes, es5 trailing commas, semicolons always, arrow parentheses always, bracket spacing true, bracketSameLine=false, automatic attribute position. Global names browser/chrome are lint declarations, not API shims. Recommended linter preset and recommended a11y/complexity/correctness/performance/security/style/suspicious categories; explicit errors for unused variables, non-null assertions, explicit any and iterable callback return. Svelte overrides disable unused imports/variables because this tool does not resolve template uses; CSS overrides permit important declarations. CSS Modules parser false, Tailwind directives true. These settings do not imply source currently passes the linter.

General TS program uses target ES2020, module ESNext, libs ES2020/ES2021.Intl/DOM/DOM.Iterable, bundler resolution, resolveJsonModule/allowJs/isolatedModules/noEmit/esModuleInterop/skipLibCheck/strict true, checkJs false. Explicit strict flags cover implicit any/null/function types/bind-call/property initialization/this/alwaysStrict, consistent filename casing, types bun-types. Paths map @/_→src/_, @/ui/_→src/ui/_, @/primitives→its index, and primitive/composite/block/view wildcards to their folders. Includes src/**/*, tests/**/*, root _.config.ts, scripts/**/_; excludes node_modules/.output. TS-only extends it, enables noUnusedLocals/noUnusedParameters and narrows src/tests/scripts to .ts plus root config .ts. The complete independent compiler/test membership and parsing limits remain in [Audit/Version/Type Coverage](Audit-Version-and-Type-Coverage.md).

Tailwind's checked-in legacy-style config has content src svelte/js/ts, no configured plugins, a Roboto/system/emoji sans fallback stack, semantic type-variable aliases for xs/sm/base/lg/xl/2xl/3xl/label-sm/title-md/title-lg and Material role color variables. Actual Tailwind4 consumption is driven by the CSS/Vite entry; do not assume this old content glob alone defines active scan coverage. [Design tokens](../02-interface/Design-Tokens.json) and [Design System](../02-interface/Design-System.md) specify actual values. The no-op `bun.test.config.ts` contains comments only; real preload/isolation comes from bunfig plus runner flags. Lefthook runs commands in parallel, including the staged-file Biome write/fix/restage command; this documentation task never invoked it.
