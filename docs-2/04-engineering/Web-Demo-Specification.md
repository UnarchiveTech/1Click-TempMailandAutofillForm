# Website demo — FEAT-035

Status: **IMPLEMENTED from inspected source**, with native-browser behavior explicitly outside this contract. This is a static website containing the current built extension UI, background script and content runtime, connected through an in-memory browser API adapter. It creates no external account and uses no real provider inbox. The extension's separate built-in demo mode and developer playground have additional owners; this document does not conflate them with the website.

## DEMO-001 — Build artifact and hosting

`build:web-demo` first builds the Chrome target with `WEB_DEMO_BUILD=1`. WXT uses output `.output/web-demo-extension`, with browser files beneath `chrome-mv3` and asset base `/1click/extension/`. The packager replaces its own `.output/web-demo` directory only after checking its parent is the expected `.output` directory. It copies the extension bundle to `1click/extension`, bundles bootstrap as IIFE and shell/sample as ESM, and emits static `index.html`, `sample.html`, CSS, copy and version JSON. Version metadata is package version plus `GITHUB_SHA`, falling back to local Git HEAD. The top-level index redirects to `./1click/`.

Bootstrap is injected immediately inside the body of popup/app/sidepanel documents, before application code. A background HTML document loads bootstrap followed by the built background script. The sample document loads bootstrap, its interaction module, and `content-runtime.js`. A demo-only selector hides the built-in demo-exit control.

The website shell's install link is `https://unarchive.tech`. It loads eight locale dictionaries reduced to the website's required keys; startup chooses the first supported language prefix matching `navigator.language`, otherwise English. Arabic sets RTL. The browser API adapter's browser-UI language remains English, independently of selected app language. Public fixture copy such as “Demo Shop” and the synthetic verification mail remains English.

Evidence: `scripts/build-web-demo.ts`, `wxt.config.ts`, `src/web-demo/shell.ts`.

## DEMO-002 — Layout and lifecycle

The shell has title/version/install link, notice, a fitted S-tier action row (Fill, Fill OTP, Reset), a live status paragraph, pane-switch controls, sample frame, extension frame and hidden background frame. Wide layout is `minmax(0, 1fr) 382px` with 16px gap. At viewport width 760px or below it becomes one column and exposes sample/extension buttons; only the selected pane is displayed. Buttons report selection with `aria-pressed`.

Outer page padding is 16px. Frames have 16px radius and 680px height; the narrow sample uses 700px. Extension frame logical width is `max(362, availableWidth)` and scales down by `min(1, availableWidth / logicalWidth)`, with top-left transform origin and adjusted containing height. This is a preview-specific scale, not extension zoom. Shared responsive button fitting applies to the outer action row.

Startup loads manifest, browser messages, website copy and version; creates the broker; loads the background frame; polls every 50ms for at least one background message listener, with 15s deadline; then loads popup and sample. Fill becomes enabled after initialization. A page-hide handler destroys the host and releases resize/fitting observers. Reset destroys the host and replaces the current URL with a new random `session` query value; reloading creates fresh state. No browser storage persistence is used by the broker.

## DEMO-003 — Fixture and data ownership

The broker owns independent `local`, `session` and `sync` objects, alarms/timers and a string clipboard. Initial local state contains one active demo inbox (`alex.demo@example.com`, ID `demo-inbox-1`, expiry now + 24h), one default Alex Morgan identity (`alex_morgan_demo`, US, generated password), empty mail/login stores, current-site OTP opt-in, completed onboarding, disabled notifications/sound/refresh, and smart autofill preferences. Human-like filling/timing and auto-submit are false; dry-run preview, smart OTP attachment and locale-aware data are true.

These are public synthetic fixtures, not a copied backup. Each workspace has its own state. Storage `get` supports all keys, single key, key array and object defaults. `set` clones values and emits old/new changes only when JSON representations differ. Remove/clear emit storage changes. Reported bytes are the whole area JSON's UTF-8 size; they are not a native storage accounting measurement.

## DEMO-004 — Browser adapter contracts

Calls carry `{method, args}` to the parent host. Only the three known same-origin frame windows can call it. Sender ID is a synthetic extension ID; sample sender URL is its page URL, extension/background sender URL is a synthetic extension popup URL. All refer to one active tab ID 1. Runtime calls from UI/sample reach background; background calls fan out to UI/sample and return the first defined result. Tab messages reach the sample only.

The adapter exposes both `chrome` and `browser` names. Callback and Promise styles share a transport; callback rejection supplies temporary `runtime.lastError`. Runtime dispatch accepts callback-based listeners (`true` keeps response open) and Promise listeners, returns the first answer, and times out after 10s. Non-message events are invoked synchronously without awaiting their return values.

| Capability                   | Website behavior                                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tabs                         | One sample tab; create accepts only URLs within the demo extension base and does not actually navigate/create a native tab; update returns the sample |
| Script injection             | Only the `content-runtime.js` file is allowed; it is already loaded once by the sample. Function injection is rejected                                |
| Clipboard                    | In-memory string; does not write the OS clipboard                                                                                                     |
| Permissions                  | Contains returns true; get-all reports storage and current origin; request/remove return false                                                        |
| Alarms                       | In-memory timeout, clamped to 1s–2,147,483,647ms; fires once and removes itself. A period field does not make this timer repeat automatically         |
| Notifications                | Permission denied; create returns a dummy ID; no desktop notification                                                                                 |
| Cookies/commands/DNR queries | Empty lists or null; mutation/display APIs may be no-ops                                                                                              |
| Platform                     | Linux/x86-64 fixture                                                                                                                                  |
| Chrome target                | Stub sidePanel and offscreen namespaces                                                                                                               |
| Firefox adapter target       | sidebarAction and getBrowserInfo hooks; the public website currently initializes target Chrome even when rendered by Firefox/WebKit                   |
| Unknown API                  | Reject with explicit unavailable-demo-API error                                                                                                       |

This allows the same application modules to render and handle synthetic interactions. It does not prove native storage quotas, alarms, cookies, permissions, OS clipboard, toolbar, sidebar or extension service-worker suspension behavior.

Evidence: `src/utils/browser/preview-api.ts`, `src/web-demo/broker.ts`, `bootstrap.ts`.

## DEMO-005 — Signup and verification interaction

1. Fill switches to sample and sends real runtime `startSignup` through `tabs.sendMessage`. A non-success response becomes a logged demo error and localized status failure.
2. Sample signup fields are first/last name, username, email, password; all required and correctly typed/autocompleted. Submission prevents navigation and uses native validity checks.
3. Broker generates a cryptographically random six-digit string between 100000 and 999999 and feeds a synthetic “expires in 10 minutes” email through the shared local OTP extractor. Failure to recognize the fixture rejects delivery.
4. Delivery prepends a mailbox record, caps the bag to 40 messages, writes metadata and latest-OTP cache, and emits storage changes. The sample removes the signup form, reveals a six-digit verification form, focuses it, reports pending and switches to the extension pane.
5. Fill OTP reads latest cache and sends `fillOTP` to the sample. A response without `handled` reports failure. This follows the current content listener; it is not direct assignment by the website action button.
6. Sample verification succeeds only when input exactly equals the generated code; it removes verification/title and reports localized verified. A mismatch sets custom validity until the next input event clears it.

The website performs an illustrative local verification. No provider request, account registration, incoming public email or external CAPTCHA is involved.

## DEMO-006 — Network and isolation

Bootstrap refuses top-level execution and requires the known same-origin parent host. It replaces fetch to reject cross-origin destinations and uses `redirect: error` for allowed fetches. Deployed CSP permits same-origin scripts/connect/frames, data images, local WASM and inline styles; denies objects, form actions and embedding by other origins. Additional headers: no-referrer, nosniff, camera/microphone/geolocation denied, and no-cache for `/1click/*`.

Local preview binds `127.0.0.1`, default port 3100 (override `DEMO_PORT`). It resolves real paths and rejects files escaping the output root, including symlinks; missing/invalid paths return 404. It serves generated CSP and nosniff. Local preview does not currently mirror every generated deployment header; hosting must apply `_headers` for the full deployed policy.

## DEMO-007 — CI and acceptance

Workflow builds on main push, main PR or dispatch. Bun 1.4.2, frozen install, typecheck, audit, demo build, all three Playwright engines, then website tests. Artifact `web-demo` contains the exact build; evidence artifact is uploaded even on failure. Deployment requires `CLOUDFLARE_PAGES_PROJECT` and trusted repository PR or non-PR run, uses the `web-demo` environment, account/project variables and API-token secret, and deploys the downloaded artifact with Wrangler 4. PR branch name is `pr-<number>`; otherwise ref name. No credential values belong in the specification.

| Test        | Preconditions and steps                                              | Expected                                                                                           |
| ----------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| AC-DEMO-001 | Fresh workspace; perform Fill and submit signup                      | Sample receives demo email and nonempty generated password; real UI displays verification mail     |
| AC-DEMO-002 | Deliver code; Fill OTP; submit verification                          | Six digits filled through content message; localized verified result                               |
| AC-DEMO-003 | After verification, Reset                                            | New empty signup input and no preceding verification message                                       |
| AC-DEMO-004 | Run above at 1280/375px in English/Arabic on Chromium/Firefox/WebKit | No page error, no outgoing nonlocal request, no horizontal document overflow; evidence screenshots |
| AC-DEMO-005 | Attempt external fetch/tab URL, unknown API or foreign caller        | Request rejected; no real external service/clipboard mutation                                      |

Existing `tests/web-demo/workspace.e2e.ts` declares the first four scenarios across 12 combinations. The negative boundary cases are reconstruction acceptance requirements derived from guards; do not claim they are existing test assertions. No website test or screenshot was executed during this documentation task.
