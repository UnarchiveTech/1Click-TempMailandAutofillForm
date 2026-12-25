# Upstream issue drafts for 1Click

Updated 4 December 2026. These drafts describe observed behavior and feature
requests. They have not been submitted. Before filing, check the linked
discussions for changes and remove any project details you do not wish to share.

## 1. Bun feature request — configure per-file isolation in bunfig.toml

**Destination:** oven-sh/bun. Related report:
https://github.com/oven-sh/bun/issues/31316

**Title:** Support `[test] isolate = true` or warn when it is not recognized

### Context

Our suite shares module and global state across test files unless every
invocation includes `--isolate`. It is easy for an ad hoc test command to
omit the flag. We would like to configure the behavior once in the project
configuration or receive a warning for an unrecognized test option.

### Environment and reproduction

Windows, Bun `1.4.6-canary.1 (eb788fcfe)`. A `bun --version` invocation
prints `1.4.6`. The project has this configuration:

```toml
[test]
isolate = true
```

Use two test files that import a shared module:

```ts
// state.ts
export let count = 0;
export function mark() {
  count++;
}
```

```ts
// a.test.ts
import { expect, test } from 'bun:test';
import { count, mark } from './state';
test('file A starts fresh', () => {
  expect(count).toBe(0);
  mark();
});
```

```ts
// b.test.ts
import { expect, test } from 'bun:test';
import { count, mark } from './state';
test('file B starts fresh', () => {
  expect(count).toBe(0);
  mark();
});
```

In 1Click, our existing equivalent two-file probe records both module state
and a global property. `bun test tests/unit/harness/isolation-a.test.ts
tests/unit/harness/isolation-b.test.ts` reports one pass and one failure:
the second file sees `moduleState: 1` and `globalState: "A"`. Adding
`--isolate` produces two passes.

### Request

Please consider supporting the setting in `bunfig.toml`, or emitting a
warning for this unrecognized key. The current documentation describes
`--isolate`; it does not establish that `isolate` is a supported config
key. Therefore this is a configuration feature request, with silent handling
as a discoverability concern.

**Verification note:** The minimal example was also run in a separate
directory with its own bunfig and no preload. The config-only run failed
one of two tests, while the run with `--isolate` passed both.

## 2. WXT feature request — cross-browser extension testing example

**Destination:** wxt-dev/wxt-examples or WXT documentation.
Existing Playwright example:
https://github.com/wxt-dev/wxt-examples/tree/main/examples/vanilla-playwright

**Title:** Add a cross-browser extension testing example with clear native and preview boundaries

### Use case

Our WXT/Svelte extension targets Chromium, Firefox, and Safari. We run
native Chromium extension tests, a separate Firefox WebDriver runner that
loads the extension, and browser-engine previews that run built UI and
background bundles using a test API transport.

The browser preview catches layout and interaction differences, while native
testing is needed to exercise actual extension permissions, event-page
lifecycle, content-script injection, and browser API behavior. Maintaining
these lanes requires separate setup and careful reporting.

### Request

Extend the existing testing examples or documentation with a small matrix
showing:

- How to run the production WXT output in a native Chromium extension test.
- A maintained route for installing and testing a temporary Firefox add-on,
  including extension ID discovery and teardown.
- What can be tested with WebKit as a web preview and what requires Safari
  plus its native extension host.
- How to seed storage and exercise messaging without confusing mocked
  extension APIs with native browser verification.

A compact example and a list of platform prerequisites would be helpful.
We would be happy to compare it with the approach in our Firefox runner and
preview harness. This is a documentation and tooling request, not a claim
that WXT itself fails to load an extension.

### Evidence

Our project contains `scripts/e2e-firefox.ts` and
`tests/e2e/preview-harness.ts`. Its current verification uses separate
native and preview lanes. The existing WXT example demonstrates Playwright,
so an extension of that example may be a better fit than a new framework.

## 3. Comment on existing WXT Safari RFC

**Destination:** https://github.com/wxt-dev/wxt/issues/2776

We maintain a WXT extension that builds for Chromium, Firefox, and Safari.
The extension assets build on Windows, but the final Safari conversion,
signing, and publication need additional Apple tooling. We would benefit
from the documented pipeline proposed here, especially an explicit
distinction between the cross-platform extension asset build and the
macOS-only Xcode, signing, and upload stages.

For CI, it would help if the tooling reported which artifact is produced at
each step, checked that the expected manifest is present, and gave a clear
message when a step requires Xcode or signing credentials. We currently
maintain a separate Safari packaging script. We have not independently
confirmed whether its ZIP layout is required by every Apple distribution
workflow, so we do not want to assert that as a WXT defect.

We also built a small fixture with WXT 0.21.5 using `wxt zip --browser
safari` and inspected the resulting archive. It contains `manifest.json`
at the archive root. Our earlier assumption that WXT necessarily wraps the
extension in a parent directory was incorrect for this fixture. The test was
on Windows with the default Safari MV2 output and does not establish whether
the archive is accepted by Apple's upload workflow.

## 4. Comment on existing WXT auto-import configuration issue

**Destination:** https://github.com/wxt-dev/wxt/issues/2391

Our WXT/Svelte project migrated to explicit imports and now uses
`imports: false`. More granular control over scanning and a way to see
which directories and modules are scanned would help teams that want WXT
API auto-imports without scanning their own large source tree.

Our config contains a historical build CPU estimate for disabling scans.
We have not rerun a controlled benchmark for this comment, so we cannot
attribute a current percentage to WXT. If useful, we can provide a clean
profile with the same build, lockfile, machine, and warm/cold cache settings.

## 5. Svelte/Bun integration documentation request — conditional exports and component imports

**Destination:** discuss first with Svelte and Bun maintainers.

**Title:** Document a supported Bun + jsdom path for Svelte client component tests

### Observed behavior

With Bun `1.4.6-canary.1 (eb788fcfe)` and Svelte `5.59.2` on Windows:

```sh
bun -e 'import { mount } from "svelte"; console.log(String(mount))'
```

The resolved function reports `lifecycle_function_unavailable("mount")`.
Running the same probe with `bun --conditions=browser` resolves the client
mount implementation. The server default can be appropriate for Bun; this
request asks for a clearly documented choice in DOM tests.

A separate probe importing a `.svelte` file directly in Bun returned the
file path as a string. Our current harness compiles components with the
Svelte compiler and rewrites their client-runtime imports. We have not
established whether a standard Bun plugin or an existing supported test
integration removes the need for that custom harness.

### Request

Please document a recommended setup for running Svelte client component
tests with Bun and jsdom, including conditional exports, compiling
`.svelte` imports, and any supported plugins or framework-specific test
runner. If the recommended solution is a Vite-based runner, an example of
that boundary would also help.

## 6. WXT feature request — documented web preview boundary

**Destination:** wxt-dev/wxt, as a feature or documentation discussion.

**Title:** Document how to host extension UI as a website preview with an explicit API adapter

### Use case and observation

We build our extension's Svelte UI into a website where visitors can try the
interface. The extension and the website share the WXT build, while the website
supplies a browser API adapter and a background transport.

On Windows, with WXT 0.21.5 and Chromium 159.0.8154.6, we served the normal
production Chrome output from a local HTTP server and opened `popup.html` in
a regular browser tab without our adapter. The page reported
`Cannot read properties of undefined (reading 'getManifest')` and retained
the fallback title `__MSG_extName__`. The same assets operate inside an
extension context. This confirms an adapter is necessary for this project;
it does not establish that WXT promises ordinary website execution.

### Request

Could the documentation include an example of exposing an extension UI as a
website preview, with a clear boundary around mocked APIs, permissions,
background execution, content-script injection, localization, and asset
base paths? An optional adapter hook or example would be useful if maintainers
think this use case belongs in WXT. The preview should make clear which
capabilities remain dependent on browser extension APIs.

Related WXT documentation already discusses its fake browser for entrypoint
loading and testing: https://wxt.dev/guide/essentials/extension-apis

## 7. Cross-world preload investigation — hold for a reproducible warning

Our `wxt.config.ts` contains a historical comment about Chromium warning that
a preload is unused because of a cross-world extension resource mismatch.
We tested WXT 0.21.5, Vite 8.4.0 and Chromium 159.0.8154.6 on Windows.

First, we built a minimal MV3 extension twice with `modulePreload` enabled and
disabled. Its content script dynamically imported a local module and set a
DOM marker after it loaded. WXT bundled that import into the content script,
with no preload helper in the emitted script. Both variants set the marker
and produced no captured page-console messages or page errors.

Second, we built the current 1Click Chrome output with `modulePreload: true`
in a separate temporary output directory, loaded it in an isolated Chromium
profile, opened a local page containing email and password inputs, and opened
the extension popup. The popup title resolved and our page-console capture
reported no preload warnings or page errors during a 10-second observation.
The experiment did not exercise every lazy-loaded UI, content-script path,
or Chrome DevTools target. It does not prove the warning is impossible.

There is therefore no verified WXT bug to submit from this experiment. A
useful next reproduction would identify the triggering page, extension
action, exact Chromium version and console target, then reduce that case.
Another extension project independently documents a similar warning, but
that comment does not prove the 1Click case or establish WXT as its owner:
https://github.com/jestr-ai/jestr-apps/blob/main/vite.config.ts

## Candidates held back

- **WXT/Vite plugin type mismatch:** no current failure reproduced. WXT
  0.21.5 and the root project both resolve Vite 8.4.0 here. A direct
  `defineConfig({ vite: () => ({ plugins: [tailwindcss()] }) })` type
  probe passed. The existing config comment describes an earlier dependency
  layout. Do not file a current bug on this evidence.
- **deepmerge prototype handling:** our installed 4.3.1 has a local patch,
  and a local probe did not reproduce inherited `admin`. The upstream
  discussion already exists at https://github.com/TehShrike/deepmerge/issues/273.
  This review did not test an unpatched package or verify a security claim.
