# Codex change notes

## Toolbar popup startup size

Restored the 360 CSS pixel minimum for the toolbar popup. The popup document reserves its 360 × 600 CSS pixel size before the app mounts, addressing reports of the toolbar popup opening as a thin strip.

Headless Chromium measured the built document at 360 × 600 CSS pixels with JavaScript disabled. The browser preview showed the warning at 359 pixels and the full mailbox at 360, with QR dialog focus verified in normal and forced-color modes. The native toolbar popup size remains unverified because the isolated Edge launch request was declined.

Typecheck, formatting, Biome, the Chrome build, 4,258 isolated unit tests, and 29 local audit gates passed.

## Audit cache correctness

Changes to the manifest configuration invalidate the locale-message audit verdict. The audit now checks the repository again before accepting cached results or publishing passes, and fails with a retry instruction when files changed during the run. The cache version was advanced to discard earlier entries.

The cache and runner regression tests cover manifest changes and edits during a run. Typecheck, format, Biome, the Chrome build, and 48 focused tests passed. The audit took 21.2 seconds and passed 28 of 29 gates; the existing background locale artifacts are out of date. An earlier cold run in another change note recorded 13.7 seconds on a different tree, so the timings are not a controlled comparison. The additional final fingerprint adds a repository scan to cached and uncached audit runs.

## UX checklist fixes

Selected text keeps its native copy shortcut and failed address copies report an error. Onboarding can be closed for the current session. Address creation reads the provider's saved default domain, and collapsed mailbox actions retain a keyboard-accessible restore button. Navigation reset asks for confirmation and restores all four preferences. Toolbar switches have distinct accessible labels, developer-only zoom rows follow the settings toggle, and the import dialog reports a failed full-page handoff. Export confirmation, palette and navigation semantics, and narrow provider comparison were also adjusted.

The address pill already describes double-click copying in its tooltip. Its click delay remains in place to distinguish the two gestures. Diagnostics remains in page zoom because the About page exposes it outside developer settings.

The existing English background locale was regenerated from the user's current source locale, bringing the derived artifact back in sync. Focused tests cover clipboard selection, the saved-domain choice and fallback, and confirmation of the full navigation reset. Chromium preview checks cover failed clipboard copying, keyboard restoration of collapsed actions, onboarding dismissal, and onboarding layout in English, German, and Arabic. Native screen-reader and touch checks were not repeated.

Typecheck, formatting, Biome, the Chrome build, translation completeness, 45 focused unit tests, and all 29 audit gates passed. Chromium preview checks also passed for More-menu layering across popup, side panel and app, and for horizontal provider-table scrolling in all three sampled languages. The branch-protection query was skipped because no repository is configured.

## Follow-up UX race fixes

The demo-mode switch is disabled while its transition finishes. The full-page import action passes its request to the opened tab in its URL, so other extension surfaces cannot consume it. Address creation waits for its saved-domain lookup, and an explicit domain choice takes precedence over a delayed lookup. The command palette announces the highlighted command, and closing onboarding no longer starts the mailbox address tour before an address exists.

Typecheck, formatting, Biome, the Chrome build, 26 focused unit tests, five Chromium preview tests, and all 29 audit gates passed. The browser checks cover the delayed demo transition, the scoped and failed import handoffs, keyboard selection announcements, and the empty-mailbox tour. Native screen-reader speech was not tested. The remote branch-protection query was skipped because no repository is configured.

## Cross-surface demo transitions and announcements

Demo entry and exit now check their state inside the shared address, vault, and mailbox locks. A pending-entry marker permits retry after an interrupted entry, and completed exits retire their snapshots in the same write as the mode change. Repeated requests no longer reseed an active demo or repeat a completed exit. The marker is internal storage state and is cleared after exit.

The command palette announces result position and the visible context as well as the name, including for identically named workflows. A stalled saved-domain lookup now falls back after 1.5 seconds, and a late response cannot replace that fallback. Single-domain providers do not wait for a preference lookup.

Typecheck, formatting, Biome, the Chrome build, translation completeness, 53 focused unit tests, three Chromium preview tests, and all 29 audit gates passed. The audit ran without cached verdicts. The remote branch-protection query was skipped because no repository is configured. Native screen-reader speech was not tested.

## Documentation and demo deployment paths

The documentation and interactive demo now default to `/temp-mail/` and share the `SITE_SLUG` build setting, allowing a future path change without rewriting their asset and page links. The documentation deployment places its output under that path; the extension links point to the new default. Changing the slug later also requires updating those extension links and arranging redirects for old URLs.

## Brevo transport groundwork

A server-only Brevo transactional email transport prepares six-digit demo verification messages. It is not wired to the demo or a production endpoint; the existing demo still uses its simulated inbox and messages. No real email or provider integration has been verified.

The transport's mocked request and failure tests, typecheck, formatter, Biome, and Chrome build passed. No real Brevo request or end-to-end inbox flow was tested.

Typecheck and the Chrome build passed. The required formatter ran while preserving an unrelated untracked document; Biome remains blocked by that document's pre-existing formatting. Documentation builds and link checks passed for the default and a custom slug. Chromium signup and OTP checks passed in English and Arabic for both slugs; Firefox, WebKit and actual deployment were not tested.

## Stable site links and retired paths

Extension links now use stable site roots, which redirect to the configured path. The demo publishes redirects for retired slugs, and the docs deployment generates redirects for each documentation page. The built-in old paths are retained; additional retired slugs must remain in `SITE_PREVIOUS_SLUGS`. Documentation asset URLs are not redirected by GitHub Pages.

Typecheck, the Chrome build, focused slug and link tests, default and custom documentation link checks, and a custom-slug Chromium signup and OTP check passed. Generated docs redirects and demo redirect rules were inspected for a custom slug. The formatter preserved an unrelated untracked document whose existing formatting still blocks Biome. Live GitHub Pages and Cloudflare redirects, Firefox and WebKit were not verified.

## Starlight documentation

The public documentation now uses Astro Starlight with Svelte component support and standards-based Markdown rendering. Existing Markdown remains the source content; the build supplies generated frontmatter and rewrites the old link prefix for the selected deployment path. The existing redirect packaging is retained.

Typecheck, the Chrome extension build, focused Markdown and path tests, and default and custom-slug docs builds and link checks passed. A Chromium smoke check followed an old mailbox URL to the Starlight page at 360px. The docs search index required an unsandboxed build on Windows. Biome remains blocked by the existing formatting of an unrelated untracked document. Deployment and cross-browser visual testing were not verified. The old theme-specific screenshot swapping was not carried over; screenshots currently use their authored variants.

## Mailbox copy button label

Restored the short visible Copy label while retaining the descriptive accessible name and tooltip for the email address. Verified with typecheck, format, check, and Chrome build; no manual accessibility test was run.

## Website verification groundwork

Added server-side primitives for generating unbiased six-digit verification codes and checking challenge-bound keyed digests. They are not connected to the website yet: durable expiry, attempt limits and one-time consumption, real inboxes, delivery, and the hosted endpoint remain to be implemented. No real email or end-to-end verification has been tested.

The focused verification and Brevo tests, typecheck, formatter, Biome, and Chrome build passed.

## Real mail in the hosted demo

The hosted workspace now allocates a temporary inbox from the configured provider, polls it into the shared extension UI and sends sample signup and sign-in codes through Brevo. The server binds delivery to that workspace's inbox and checks codes against expiring, rate-limited, single-use state in D1. The static local preview continues to use its original fixtures for offline runs.

The included tests exercise the provider request, Brevo transport and verification against a local copy of the SQL schema. Magic links and codes share the same single-use challenge. A Chromium test covered signup, login and magic-link confirmation against the simulated hosted API. Typecheck, scoped formatting, Biome, both builds, and translation completeness passed. Production bindings, provider deliverability and live Brevo delivery require hosting verification. The separate installed-extension demo mode remains available.

### Live verification email test

Guerrilla Mail returned the Brevo message subject but supplied an empty body and raw source for both HTML and plain-text test messages. The demo now includes the short-lived OTP in the subject and decodes the raw MIME body when the provider supplies one. A live test against Guerrilla Mail and Brevo, using the handler with a local SQLite store, received the OTP and verified it once. Replay was rejected. The body-only magic link remains unverified on Guerrilla Mail, and the live Cloudflare deployment was not exercised.

## Demo mailbox magic links

The hosted mailbox displays its existing verification action when the server sees a delivered Brevo message with the current challenge's code. The sender check covers the configured From address and the Brevo bounce-address format observed in Guerrilla Mail. The action opens the original one-time confirmation URL even when the provider omits the body. The link and OTP consume the same server challenge.

Typecheck, scoped formatting, Biome, the Chrome extension and web-demo builds, seven unit tests, and all fifteen demo regressions across Chromium, Firefox, and WebKit passed. Live delivery confirmed Guerrilla Mail's envelope sender format. The post-fix live test was blocked when Brevo rejected the runner IP. No Cloudflare deployment was exercised.

## Real inboxes in the local website preview

The website and its standard local preview now always allocate inboxes through the mail worker. The browser build no longer creates a fallback address or verifies a generated code locally. It also leaves the installed extension's simulated mode disabled inside the website. Browser tests supply their fixtures at the API boundary. The sample form fills only an OTP backed by the worker's active challenge, while the mailbox displays the original sender.

The local preview uses the built Pages worker with an in-memory SQLite store. Typecheck, scoped formatting, Biome, both builds, translation completeness, seven unit tests, and eighteen browser regressions across Chromium, Firefox, and WebKit passed. The rebuilt preview allocated a real inbox during a browser smoke test. Brevo rejected the runner IP, so the full live signup and sign-in were not verified. Cloudflare deployment was not exercised.

## Website inbox creation

The website broker allocates additional provider inboxes and polls each inbox independently. Signup verification follows the selected address. Typecheck, scoped formatting, Biome, the extension and demo builds, seven unit tests and a Chromium regression with two simulated provider inboxes passed. Provider support is currently limited to the website mail adapter and live delivery to multiple inboxes was not verified.

## Shared provider configuration in the website demo

The demo worker uses the extension's provider configuration and request mappings. It tries the configured endpoints during automatic allocation and honors explicit choices from the address form. Allocation and polling use the same endpoint and keep provider credentials on the server. Existing inbox sessions can still poll after the update. Inbox creation and polling can run without a Brevo key. Sample signup and sign-in emails still use Brevo.

Typecheck, scoped formatting, Biome, both builds, and eight unit tests passed. Twenty browser scenarios passed across Chromium, Firefox, and WebKit in the parallel run. One Firefox scenario timed out in that run and passed in isolation. The final local worker created and polled live Guerrilla Mail and Burner.kiwi inboxes. Burner.kiwi returned an empty inbox. Delivery of an external message to Burner.kiwi and operation on the deployed subdomain were not verified.

## Demo website source and newsletter

Moved the website source to `demo/` and repointed its build, local preview, SQL schema, and unit tests. Relocated the four former HTML pages to `tests/fixtures/demo-pages/` because extension tests and the existing demo-mode showcase still use them. Added a session-scoped newsletter subscription form that sends a Brevo verification message and accepts the same one-time OTP or magic link as the sample signup, without creating a login.

Typecheck, scoped formatting, Biome, the Chrome build, web-demo build, translation checks, nine unit tests, and 24 browser scenarios across Chromium, Firefox, and WebKit passed. The relocated extension fixture was served successfully. Browser scenarios used a stubbed mail API. Live newsletter email delivery and Cloudflare deployment were not verified.

The newsletter flow was subsequently exercised in Chromium with two real Guerrilla Mail inboxes and Brevo. OTP and magic-link verification each succeeded, updated the sample subscription status, and rejected replay. The test ran the built worker with local SQLite; the Cloudflare deployment was not exercised. Typecheck, scoped formatting, Biome, the Chrome build, translation checks, nine unit tests, and the newsletter browser scenario in Chromium, Firefox, and WebKit passed.

## Demo website appearance

The demo website and sample forms now use a warm paper palette, ink outlines, flat offset shadows, and editorial typography. The current extension remains embedded in its original interface. The layout supports narrow screens and right-to-left scaling.

Scoped formatting, Biome, the Chrome and website builds passed. The first typecheck passed; a later run encountered type errors in the unrelated untracked row-focus-fallback test. A final Biome run found unrelated formatting in `docs/NAMING_AUDIT.md`. The demo suite passed 21 of 24 tests before an RTL mobile overflow fix, and all six mobile scenarios passed after that fix across Chromium, Firefox, and WebKit. Screenshots were inspected at desktop and mobile widths. The display fonts use locally available fallbacks when the named fonts are unavailable. Live email delivery and the deployed site were not retested.

## Keyboard focus on older Firefox

Rows retain a visible focus outline when the browser lacks :has(), including Firefox 115–120. The regression test checks the guarded and fallback rules. Firefox 117 verified a 2 px keyboard-focus outline in an isolated page using the production stylesheet. Native assistive technology and the full extension on Firefox 117 were not tested.

## Demo website browser links

The demo header shows the app icon, product name, and build version. Chrome links to its published listing. The Safari, Firefox, and Edge links bring visitors to the interactive demo controls in the same page.

Typecheck, scoped formatting and Biome, both builds, translation completeness, and 12 workspace scenarios passed. The browser tests covered the link destinations and layouts in English and Arabic across Chromium, Firefox, and WebKit. Repository-wide Biome still reports existing formatting in `docs/NAMING_AUDIT.md`.

## Browse tab in the website demo

The workspace can display an external HTTPS site alongside the existing extension. The preview uses a sandboxed frame with a separate origin. Open in new tab stays available for HTTP sites and sites that restrict embedding. Browse also works when the demo inbox is unavailable.

The preview server applies the generated CSP for each route. The browser suite can use a separate `DEMO_PORT` to test a fresh build while a developer preview stays running. External sites in the browser tests use controlled fixtures. The deployed Cloudflare site was not verified.

All 30 browser scenarios passed across Chromium, Firefox, and WebKit. The full run passed 29 scenarios, and the remaining Chromium mobile Browse scenario passed on an isolated rerun after a loopback timeout. Typecheck, scoped formatting and Biome, the extension and website builds, translation completeness, the change-note check, and 12 unit tests passed. Repository-wide Biome reports existing formatting in `docs/NAMING_AUDIT.md`.

## Floating extension and sample forms

The demo header uses the product name and browser icons. Extension builds mark the demo origin so its install links can be hidden. The full-width Sample and Browse views share a collapsible 360 × 600 px floating panel that fits smaller viewports. Sample forms offer inline autofill and verification, and Log out after sign-in starts a fresh demo session. Browse links open external sites in a new tab for installed-extension autofill. Browser icons are from the [gilbarbara/logos collection](https://github.com/gilbarbara/logos).

Typecheck, scoped formatting and Biome, both builds, translation checks, and nine unit tests passed. The 30-scenario demo suite passed across Chromium, Firefox, and WebKit, and six sign-in and newsletter scenarios passed again after the inline email autofill update. A Chromium smoke test loaded the built extension and verified that it hid the install links. Repository-wide Biome still flags existing formatting in `docs/NAMING_AUDIT.md`. The deployed site and live mail delivery were outside this verification.

## Responsive button fitting during startup

Batch button direction reads once per fitting evaluation to avoid repeating computed-style reads between fitting writes. In a two-button forced-overflow fixture, direction reads fell from 30 to 2. Native Chromium popup traces still recorded long tasks after the change, so the broader startup performance issue remains under investigation. Regression and verification results are reported in the accompanying audit.

Checks: typecheck, 13 targeted unit tests, pinned-Bun generated-module check, and 24-panel visual checks in Chromium, Firefox and WebKit passed. The isolated Chrome build passed. Repository-wide Biome check failed on existing formatting in docs/NAMING_AUDIT.md. Native popup traces after the change still showed tasks over 50 ms; the fixture count is not an end-to-end speed measurement.

## Responsive fitting remeasurement

Reuse the widths from the successful compression step instead of measuring the same fitted state again. In a two-button regression fixture, final-state measurements fell from two per button to one. Five native Chromium popup samples before and after showed median ready times of 780 ms and 1060 ms respectively, and long tasks in four and three runs; the small sequential sample is inconclusive and does not establish a startup speed improvement. Typecheck and 24-panel Chromium, Firefox and WebKit layout checks passed. Repository-wide Biome remains blocked by the pre-existing docs/NAMING_AUDIT.md formatting error. The Chrome build was isolated to preserve shared build output.

## Address pill layout scheduling

Coalesce same-frame address-pill layout requests from resize, state and font readiness while retaining a follow-up settling frame and cancelling work on teardown. A simulated simultaneous resize, state and font sequence now performs two layout passes rather than four. Five source-mapped native Chromium popup-and-command-palette profiles recorded six tasks over 50 ms before and four after; the maximum rose from 81 ms to 115 ms, so these small samples do not establish an overall improvement or resolution of startup long tasks. Typecheck, repository Biome check, targeted unit tests, the Chromium sidebar language and address-picker test, and an isolated Chrome build passed. Native Firefox, Safari and screen readers were not checked for this change.

### Popup-only startup profile follow-up

Five fresh native Chromium profiles of the seeded mailbox recorded no Long Tasks API entries over 50 ms through the search control becoming visible and a further 500 ms. Unlike the earlier samples, this run did not open the command palette; it is not a before/after comparison and does not rule out long tasks with other data, machines, or interactions. Earlier profiles combining startup and the palette did record long tasks, including samples in mailbox mounting and footer measurement, so those results cannot all be attributed to popup startup. No additional product-code change was made without a reproducible startup bottleneck.

The two existing scheduling and fitting regression tests, typecheck, scoped formatting verification, repository Biome check, and an isolated Chrome build passed. Repository-wide `format --write` and the shared-output build were not run, to preserve unrelated working-tree changes and build output. The initial sandboxed browser launch failed in Chromium's crash handler; the isolated browser profiles passed outside that environment. No new before/after timing or cross-browser performance measurement was made.

### Command palette interaction profiling

The seeded native Chromium popup was profiled through the first command-palette opening in two scenarios: immediately after the mailbox search control became visible and after waiting another second. Eight runs of each scenario recorded no Long Tasks API entries (50 ms or longer) from the start of profiling through 500 ms after the palette became visible. Measured shortcut-to-visible medians were 112 ms and 89 ms respectively; those include automation and are not before/after measurements. Sampling showed work in the temporary loading dialog, its focus cleanup, palette mounting, and footer geometry, but did not establish any of those as the cause of a reproducible long task. This result does not exclude long tasks under other loads, with other data, or on other machines. No product-code change or new regression test was made without a reproducible bottleneck.

Typecheck, a scoped formatting check, repository-wide Biome, an isolated Chrome build, and the existing palette-close keyboard tests for popup, sidepanel, and app passed. Global write-format and the shared-output build were not run to preserve other working-tree changes and build output. Profiling required the isolated browser to run outside the restricted environment after Chromium's crash handler failed inside it.

# Offline demo mail

The loopback demo server supports an opt-in local inbox and verification
delivery transport. This lets signup, OTP, magic-link, and newsletter flows
run without the external mail provider or Brevo. The in-memory inboxes expire
with the server process, and cannot receive mail from external websites.

Typecheck, scoped formatting, repository Biome, the Chrome and demo builds,
the change-note gate, and ten web-demo unit tests passed. Offline signup,
OTP, and magic-link login passed in Chromium, Firefox, and WebKit using the
real local worker. Live delivery and Cloudflare deployment were not tested.

## Offline inbox review fixes

The address selector keeps the actual inbox domain when it is outside the
provider's configured aliases. Local inboxes are removed after their 30-minute
lifetime and checked on use. Demo CI also runs the offline signup and
verification browser scenario.

Typecheck, scoped formatting, repository-wide Biome, both builds, the
change-note check, and 12 web-demo unit tests passed. The offline signup,
OTP, and magic-link test passed in Chromium, Firefox, and WebKit. An earlier
parallel run reached WebKit before its autofill listener was ready. The
browser test now waits for that listener before clicking. Live delivery and
the deployed Cloudflare site were not tested.

## Readable local inbox addresses

Local inboxes use a shorter random identifier with collision detection so the
complete address fits the floating extension's account bar. The offline browser
test checks the rendered widths of both address parts.

Typecheck, scoped formatting, repository-wide Biome, both builds, the
change-note check, 12 web-demo unit tests, and offline browser scenarios in
Chromium, Firefox, and WebKit passed. Live delivery and Cloudflare deployment
were not tested.

## Branded address QR

The address QR includes the same SVG glyph as the extension header in its generated canvas, including copied and downloaded images. It uses a black-on-white code, a quiet zone and high error correction for scanning, removes the surrounding decorative box and enlarges the address label. The encoded value remains the plain address. The logo and code are rendered on a staging canvas so a stale request cannot overwrite a newer address.

Verification is recorded after the checks below. Physical phone scanning and every possible address length are not verified.

Typecheck, scoped formatting, four QR generation unit tests, and an isolated Chrome build passed. Repository-wide Biome failed on formatting in the pre-existing `freebuff.md` change note, which was left untouched. The standard write-format and shared-output build were not run to preserve other work. Physical scanner and copied-image decoding were not verified.

An isolated native Chromium smoke test also opened the dialog and confirmed the branded canvas became export-ready. The browser did not expose a QR decoder, so that smoke test did not verify scanning.

## Themed QR logo

Restored the QR's Material primary and surface colors and used them for the larger, heavier header logo. The logo occupies 18% of the image width, with high error correction retained. The plain email remains the encoded content. Scanner compatibility across themes, custom colors, address lengths, and physical devices remains unverified.

Typecheck, scoped formatting, four QR regression tests, an isolated Chrome build, and a Chromium rendering smoke test passed. Repository-wide Biome remains blocked by pre-existing formatting in `freebuff.md`. The shared build and repository-wide write formatter were not run. The test browser had no QR decoder, and no phone scan was performed.

## Transparent address QR

Removed the QR's background, including behind the centered logo, so the dialog surface shows through. The QR retains its quiet-zone margin, theme-colored modules, logo, and plain-address content; copied and downloaded images are transparent too. Scanner behavior on varying themes and on other backgrounds is not verified, and contrast is not guaranteed by the theme alone.

Typecheck, scoped formatting, repository-wide Biome, four QR unit tests, and an isolated Chrome build passed. The full write formatter and shared-output build were not run to preserve other work. No rendered or physical-scanner test was performed for this change.

## QR logo placement

Moved the header logo above the complete QR image instead of clearing and covering its center. The visible, copied, and downloaded image retain transparent backgrounds and the logo; the QR's encoded modules and quiet-zone margin are untouched. Scanning on physical devices and across themes remains unverified.

Four QR unit tests, typecheck, scoped formatting, repository-wide Biome and an isolated Chrome build passed. The standard write formatter and shared-output build were not run to preserve other work. No physical scan or rendered browser check was performed for this change.

## Centered QR branding

Returned the logo to the center of the QR and cleared a larger transparent area beneath it, leaving a gap between the glyph and nearby modules. The code uses high error correction, but the cleared area removes encoded modules; physical scanning and behavior across custom colors and address lengths remain unverified.

Four QR unit tests, typecheck, scoped formatting, repository-wide Biome and an isolated Chrome build passed. The standard write formatter and shared-output build were not run to preserve other work. No physical scan or rendered browser check was performed for this change.

## QR logo clearance

Aligned the center cutout to the QR module grid and inset the logo by one module on each side. Codes with a required pattern inside that cutout keep the entire symbol and omit the logo. The output retains the theme color and transparent background.

Five focused QR tests, typecheck, scoped formatting, Biome, and an isolated Chrome build passed. A decoder read the displayed email address from the rendered Chromium popup. Physical cameras and other themes were outside this check.

## Share address

The mailbox Share action opens the existing QR dialog and offers native address sharing when the browser exposes it. Copying the address briefly shows a checkmark after success. Native share targets depend on the browser and operating system, and a dismissed share is not reported as an error.

Typecheck, scoped formatting, Biome, translation completeness, icon and locale reference checks, seven QR/share unit tests, an isolated Chrome build, and a native Chromium popup focus/forced-colors test passed. Headless Chromium, Firefox and WebKit did not expose `navigator.share` on the secure test page. Native OS share sheets and Safari/Firefox extension builds were not verified. The shared build and repository-wide write formatter were not run to preserve other work.

## Share from Copy

The mailbox Copy button keeps its checkmark feedback and adds an arrow for native address sharing. The menu explains when native sharing is unavailable. The separate QR button opens the QR dialog directly, with its existing image download and copy actions.

Verification covered six focused unit tests, three Chromium popup tests, typecheck, scoped formatting and Biome, translations and locale references, the generated layout preview, the change-note check, and an isolated Chrome build. The sharing tests stub the native API and verify the address and user gesture passed to it. The OS share sheet was not exercised. Repository-wide Biome reported a formatting issue in the unrelated `freebuff.md` change note.

## QR, mailbox, and address detail refinements

The QR dialog puts the branded code and address beside a compact stack of icon-first actions. Share QR image appears when the browser accepts PNG files for native sharing. The mailbox keeps QR separate and uses two adjacent controls for Copy and its sharing menu. The chevron shows the open state with motion that respects reduced-motion settings.

The mailbox uses Verify in the strip, places Attachment Library after the tags, and puts the list layout button at the end of the status row. The layout menu can be toggled repeatedly. The split-pane tab picker appears when its tabs overflow. Address details put Recent emails before Lifecycle and offer View all in the section header. OTP detection excludes bit and byte quantities while still finding a separate verification code.

The standard light accent is `#ba1a1a`, and the default dark and contrast palettes derive from the same seed. The app, toolbar, and generated store listing metadata use Temp Mail & Autofill Form by 1Click. The provisional Apple app name remains documented separately.

Typecheck, scoped formatting, translation and generated locale checks, icon and layer checks, the Chrome build, 79 focused unit tests, and six Chromium cases passed. The browser cases exercised address and QR sharing with a stubbed share API, list layout toggling, View all, and detail tabs in English and Arabic. The OS share sheet, physical QR scanning, Firefox, and Safari were outside these checks. The repository-wide Biome check reports pre-existing formatting in `freebuff.md`. The store listing generator reports existing screenshot size warnings for Edge and AMO.

## Demo website guidance and layout

The demo now shows startup progress and retry, identifies browser demo links, keeps sign-in visible, and explains the Browse preview and autofill limits. Verification delivery presents an Open inbox action, and the expanded panel moves into the page flow on narrow screens so the sample form remains reachable. The extension UI is unchanged.

Typecheck, scoped formatting, the Chrome extension and demo builds, and seven Chrome browser cases passed, including English and Arabic desktop/mobile layouts and offline OTP and magic-link verification. Repository-wide Biome still reports pre-existing formatting in freebuff.md; that agent's notes were preserved. Firefox and WebKit were not verified.

## Sidebar management dialogs

Organize and Automation now open over the current workspace from the wide sidebar or icon rail. Their tabs, create actions, editors, and usage details stay inside a single dialog. Back restores list state, and the dialog guards unsaved edits before leaving the editor. A mailbox message can open the sender-prefilled rule editor directly.

Typecheck, scoped Biome, translation completeness, locale references, and the Chrome build passed. Six Chromium tests covered compact and wide rule editor layouts, filter creation, inline label editing, retaining a draft across a resize, and returning from the prefilled editor to the source message. The repository-wide Biome check still reports the existing formatting in `freebuff.md`. Firefox, WebKit, and the bottom-sheet preference were not exercised in this pass.

## Modifier KeyTips, sidebar footer, and label cards

- Holding Alt or Ctrl reveals keyboard access codes for visible controls across the extension shell. An active dialog scopes the hints to its own controls. Release the modifier to dismiss them.
- The expanded sidebar groups the language picker, existing theme control, and icon-only collapse button. Organize uses tinted label cards with separate usage, rename, and delete actions.
- Scoped search presets save named queries for the shared search bars outside Settings and Mailbox. The Automation search accepts Active and Inactive filters and searches rule names. Space on a focused rule row toggles whether the rule is enabled.

Typecheck, scoped Biome, locale references, hardcoded-English checks, and the Chrome build passed. Eight native Chromium cases passed across modifier hints, dialog scoping, rule status filters and presets, narrow and wide rule layouts, and management navigation. Repository-wide Biome still flags the existing `freebuff.md` formatting. Firefox and Safari were outside this run. Browser-reserved shortcuts may intercept Alt or Ctrl combinations before the extension receives them.

The search presets save query terms. Existing refinements stored separately from the query still use their respective page controls. Scheduled creation, automatic address tagging, multi-term message matching, and label/tag rule entry points remain outside this change.

## Scheduled addresses, rule actions and saved refinements

Automation can schedule a one-time batch of up to ten addresses using the active provider at execution time. Tag automation matches any of a comma-separated set of terms, applies to existing addresses when saved and to new addresses when adopted. Mailbox rules can opt into comma-separated alternatives. The R shortcut on a focused enabled label rule and the equivalent button apply its label to retained mail only.

Addresses, Identities and Saved Logins presets capture their filter controls as well as the search query. Sites adds preset-compatible filters for sites with saved logins or identities.

Activity, the address picker, Attachment Library and Related Messages also preserve their refinement controls. Typecheck, scoped Biome, translation and background locale checks, the Chrome build, and 84 focused unit tests passed. Chromium verified scheduling and cancellation, tag-rule creation, and label-rule keyboard execution. The provider calls were stubbed for scheduled execution. Repository-wide Biome still reports the existing formatting in `freebuff.md`.

## Message detail pills and mailbox address copy

Message details use a single ordered pill row with a visible Links label and destination favicon stack. Media opens the media gallery, Attachments jumps to the download section, and Show Media reveals blocked inline images for the selected message through the existing loading policy. The text selection toolbar uses compact controls. Double-tapping the address progress pill's padding copies the address without opening the address list.

Nine focused unit tests and seven Chromium cases passed, including the 360px reader layout. Typecheck, locale checks, scoped Biome and the Chrome build passed. Repository-wide Biome reports existing formatting in the content runtime and shadow DOM files. Physical touchscreen gestures were not verified.

## Mailbox control placement and empty message bodies

Create Address sits beside the address pill, Refresh uses the contextual action slot, and Notifications sits beside Auto-renew in the collapsible row. The reader toolbar uses Star in the former Create rule slot. Empty body markup shows a localized notice.

Verified the collapsed row and its keyboard expansion at 360px in English and Arabic, and confirmed that an empty HTML fixture can be starred from the reader toolbar. Typecheck, Biome, translation checks, the Chrome build, and 11 focused unit tests passed. The original EML was unavailable.

## Mailbox and site automation

Mailbox rules support combined text conditions, exceptions and detected message types. Create rule opens from a message with its sender and recipient. Apply to stored mail previews matches before applying selected labels or archive schedules. Rules can continue through lower priorities, report outcomes in Activity and set what happens after a verification code is copied or filled.

Site rules support ordered preferences for OTP autofill, notifications and address reuse. A site notification preference applies when an inbox has exactly one associated website and the matching mailbox rules leave the notification mode unspecified. New inbox creation uses the existing user interaction flow.

Typecheck, scoped formatting, repository-wide Biome, locale and messaging checks, the Chrome build, and 240 focused unit tests passed. Seven Chromium cases covered rule creation, preview and application, site settings, and editor behavior in English and Arabic. Live provider creation and native notification rendering were outside the browser checks.

## Mailbox controls, provider tabs and identity strip

The mailbox rule editor exposes the scheduled address form alongside the rule fields. The mailbox Copy buttons use the shared corner radius, its Share Address menu fits its contents, and the + control opens a viewport-clamped provider picker. The address label fills its slot so a single click opens the selector, while a double click keeps the copy action. Addresses lists show provider and instance tabs with counts and display full instance URLs in filters. Identity items omit zero-use badges, newly generated identities use the Sample Identity name, and the default picker shares its strip with Download and the Import placeholder.

Typecheck, Biome, translation completeness, locale references, and the Chrome build passed. The 69 focused unit tests passed. Chromium verified scheduling and cancellation, single-click address selection, clipboard error handling, the 360px provider picker and identity strip, provider filtering, saved presets, and content-sized Share Address menus. Firefox and Safari were not exercised.

## Provider settings organization

The provider selector now owns the provider settings below it. Capability badges, expandable provider details, individual provider and instance checks, check timestamps, and instance URLs make configuration and connectivity easier to inspect. The blocked-sites list is collapsible. Checking all providers loads each provider's own instances before probing.

Typecheck, Biome, translation and locale-reference checks, the Chrome build, nine ping-service unit tests, and one 360px Chromium test passed. The expanded health comparison, custom instance edit/remove controls, and broader Firefox, Safari, and split-pane testing remain unfinished.

## Provider comparison and instance maintenance

The health section leads with the selected provider, labels its recorded measurements, and lets users expand the other providers. Custom instances can be edited or removed from their rows. Edits keep the instance ID and pool settings. Removal checks that the pool still has an enabled instance and clears the removed ID from the disabled list.

Typecheck, Biome, locale checks, and all three builds passed. Eighteen unit tests passed. The 360px provider popup, the mailbox split pane, and the custom-instance editor and removal were checked in native Chromium and in the Firefox and Safari build previews. The Safari preview ran in WebKit on Windows. Native Firefox and Safari installation were outside these checks.

## Minimal and Extended modes

Fresh installs open in Minimal with addresses, mailbox actions, manual verification, sharing, and backups. Settings → General offers Extended with five independently selectable features, all on by default. Existing installs without a saved mode use Extended. Switching preserves mail, addresses, saved credentials, rules, and feature choices. Automation suspends incoming rules and scheduled actions while off. Pending actions keep their deadlines.

Automatic website integration requires a separate browser grant. Turning Autofill off unregisters its site scripts and stops injected controls while keeping the browser grant available for future use. Existing users can grant website access through Settings if their browser requires it after the update.

Typecheck, scoped formatting, repository-wide Biome, locale checks, and Chrome, Firefox and Safari builds passed. All 151 focused unit tests passed. Three Chromium cases covered the 360 px mode switch, settings access with Autofill off, and website autofill with review. The native permission dialog and native Firefox and Safari use were outside the verification.

## Website access and concurrent mode changes

Firefox declares website access through the optional-permission field supported by Firefox 115–127. The separate compatibility build loads on those versions, whose manifest parser rejects the newer Gecko data-disclosure field. The standard AMO build retains the disclosure. Revoking the browser grant unregisters future injections, removes existing controls, and restores field padding. Independent Settings edits merge with the current saved mode so a second window can save its own checkbox without undoing the first window's changes.

The 147 focused unit tests and three Chromium cases passed. Native Firefox 127.0.2 and 160.0.1 exercised both choices in the permission prompt and verified that revocation restored an open signup page without navigation. Typecheck, formatting, Biome and the relevant locale checks passed. Safari verification covered the build.

## Addresses, message media, and extension preferences

Address provider filters show Mailbox-style pills and provider avatars. Instance filters keep the original URL for matching and display the configured name. Dynamic renewal uses creation and renewal measurements from the same provider instance, including onboarding preparation, with a custom lead-time option. OTP detection distinguishes durations and retail offer codes from verification codes.

Remote images start blocked. The message header offers Display Media with a one-time global preference prompt, then per-domain choices when applicable. Language and animation preferences update open extension surfaces. Minimal hides Activity and offers read-only previews for Autofill, Organize, and Automation. If the browser dismisses the popup, it offers the unfinished choice on reopening.

Typecheck, scoped formatting, Biome, locale gates, the 413 focused unit tests, five native Chromium checks, and Chrome, Firefox, and Safari builds passed. Both supplied promotional emails yielded six offer codes and zero OTP candidates from their HTML and plain-text parts. The Chromium checks covered the provider filter and avatar, wider sidebar rail, media approval, Minimal preview recovery, and live preferences across all three surfaces.

## List actions, sidebar, and message detection

Horizontal scrolling acts on the row under the pointer once per gesture. Settings → Input and navigation lets users assign Archive, Delete, or None independently for each direction. The lists use their existing row actions, including confirmations where applicable. Credential deletion via a wheel gesture asks for confirmation.

The sidebar starts in its compact layout at 60 px on desktop and 64 px with a coarse pointer. Hovering expands it temporarily. Activity, Settings, About, Automation, and Organize share a responsive lower group. Automation and Organize keep their tabs in their own surfaces. The Select Theme card places Contrast directly below the theme selector. Tag and label duplication opens a blank-name draft with the source color, existing address selections for tags, and icon for labels. The 4.0 theme plan covers presets and importing themes.

Alphac now uses `alphac.qd.je`. Requests for existing addresses using the old endpoint use the configured replacement. OTP detection rejects transaction identifiers. Magic-link detection skips headline-length labels and recognizes concise authentication and account-creation actions.

Typecheck, scoped formatting, full Biome, translation checks, and Chrome, Firefox, and Safari builds passed. All 379 focused unit tests and 15 Chromium browser tests passed. The browser tests exercised the sidebar, management tabs, contrast placement, wheel settings, and duplicate drafts. A broader browser run reported failures in older shortcut, tab-scroll, and toast cases.

The full audit still reported eight failing gates in the existing working tree. These cover storage documentation, overlay and pressed-state styling, vocabulary declarations, unused locale keys, message checks, a lint suppression, and a stale generated responsive-button preview. The preview was confirmed stale with the pinned Bun version. The Alphac provider tests used fixtures. The new host could not be resolved during the live check.

## Audit cleanup and Alphac connectivity

Documented storage namespaces, applied shared elevation and pressed-state tokens, typed feature gates against registered views, and pruned unused translations. The content runtime registers a named listener that the message audit can trace and removes that same listener on teardown. Provider instance settings send the typed add or update action. Minimal previews retain a keyboard-focusable scroll region with visible focus. Regenerated the responsive-button preview with the pinned Bun release.

An unrestricted Windows DNS lookup and Cloudflare both returned an IPv4 record for `alphac.qd.je`. Its unsigned inbox GET returned HTTP 200 with the expected JSON envelope. The old `alphac.qzz.io` returned NXDOMAIN. The earlier resolver error came from the restricted environment. The configured hostname stays the same.

Typecheck, scoped formatting, Biome, and the Chrome, Firefox, and Safari builds passed. The audit reported 29/29 gates with Bun 1.4.4. Its remote branch-protection check skipped because the checkout has no configured remote. All 305 focused unit tests and four native Chromium tests passed, including keyboard focus in the read-only preview, concurrent Settings edits, website-access revocation, and custom-provider controls. The live Alphac check covered DNS and the public HTTPS read endpoint.

## Verification ordering and mailbox processing

Compare verification dates in milliseconds so older millisecond timestamps cannot outrank newer second timestamps. The latest-code scan skips archived and deleted messages. Mail readers and verification lists reject headline-only link labels, including cached ones, and keep a later concise action when it links to the same URL.

Removed full-message serialization from OTP debug logging and counted unread messages without building a temporary array. Five alternating Bun runs using one 2 MiB message measured a median of 43.29 ms before and 0.20 ms after for 100 latest-OTP lookups. This benchmark covers the lookup only.

The 116 focused unit tests, typecheck, scoped formatting, Biome, Chrome build, and all 29 audit gates passed. The audit skipped the remote branch-protection lookup because the checkout has no configured remote. Browser timing and cross-browser interaction checks were outside this pass.

## Verification cache review and popup startup

Reject a cached OTP when its matching local message is archived, deleted, or expired. Apply the same message checks to sender-filtered retrieval and compare receipt times in milliseconds. The cache can still arrive before its source message, so entries without a matching row retain the existing inbox and freshness checks.

Recover original verification labels for both percent-encoded URLs and the once-decoded URLs produced by local detection. Keep stored URLs intact and invalidate display hints created before this label check.

Popup startup profiles showed repeated absolute timestamp formatter construction on a seeded 70-message inbox. Reuse the formatters by locale and hour cycle. The formatter converts each timestamp using the device's offset at the message time, so local time remains correct across daylight-saving transitions and device time-zone changes.

Chromium measured four runs per build and inbox size, using a fresh page at 360 × 640 and recording the first message row plus 500 ms. With 70 messages, the median first-row time moved from 918 ms to 801 ms, sampled absolute formatter self-time from 14.4 ms to 0.6 ms, and tasks at or above 50 ms from six to five. With one message, the first-row median moved from 693 ms to 617 ms and each build recorded one long task. These small sequential samples measure navigation to the popup document and do not include browser startup or the toolbar click. Long tasks remain in the larger inbox.

All 270 focused unit tests and both Chromium verification-history tests passed. Typecheck, scoped formatting, Biome, the Chrome build, and the 29-gate Bun audit passed. The audit skipped the remote branch-protection lookup because the checkout has no configured remote. Two mailbox browser checks failed identically on the stable before and after builds, one while clearing the full-text search and one at the unchanged poll-delta assertion.

## Mailbox browser checks and popup rendering

The search check now verifies that typing an empty query restores the in-scope results while the search screen is open, then closes search and checks the main mailbox. The poll-delta check uses a local demo mailbox and the production revision helper. It verifies unchanged, changed, and full replies without a live provider rewriting the fixture.

The startup profiles attributed work to initial list row mounting and synchronous fitting of the address action buttons. Keep four extra rows mounted at the top of the virtual list and keep the existing eight-row buffer once scrolling starts. The address action group uses its existing visibility-based fitting path. Its buttons remain mounted and keyboard focus or pointer input triggers fitting immediately.

Chromium also sampled about 26 ms in OTP month-vocabulary initialization during an early long task. The parser now prepares that vocabulary at the first date check. The calendar regression verifies zero formatter constructions on parser import and checks the same localized month forms after initialization.

In three interleaved Chromium runs per build with 70 seeded messages at 360 × 640, the first-row median was 782 ms before and 747 ms after. Tasks of at least 50 ms through the first row plus 500 ms fell from three to one, with the longest falling from 95 ms to 52 ms. Source-mapped samples in the remaining task still included row mounting and address selector work. This measures navigation to the popup document, and the small sample includes an updated run that took 1,106 ms to show the first row.

The 190 focused unit tests and eight Chromium regression tests passed, including both repaired checks and scrolling to the end of the virtualized mailbox. Typecheck, scoped formatting, Biome, the Chrome build, and all 29 audit gates passed. The audit skipped the remote branch-protection lookup because the checkout has no configured remote.

## Popup startup follow-up

The previous mailbox search and poll-delta checks continue to exercise the separate search-clear and close actions, virtualization, and full versus changed local replies.

The 52 ms trace included mailbox row mounting, address selector work, and relative timestamp formatting. Reuse the two locale-specific relative formatters. Initial mailbox hydration now projects each message in batches without keeping source and result copies for a future pass. The selection-and-refresh path keeps its scoped reuse. Startup checks whether a tour is pending before reading its completion and address state.

The 1.1 s run reported no task of at least 50 ms. A startup probe reproduced a 1.04 s run, with DOM interactive at 529 ms and the application mount marker at 710 ms. In the 707 ms run, those markers were at 349 ms and 474 ms. The slower run also spent 88 ms from address and theme readiness to the active mailbox read, compared with 40 ms in the faster run. The profiles did not identify a single blocking application task for the outlier.

Three interleaved 70-message runs per build put the median preference/locale phase at 22 ms before and 8 ms after, and the median active-mailbox read-to-mapped phase at 35 ms and 29 ms. Tasks of at least 50 ms fell from three to two and the longest fell from 70 ms to 58 ms. First-row median rose from 735 ms to 772 ms. One updated run spent 199 ms between reading and publishing the mailbox, with renderer sampling showing about 31 ms in the mapper and other application work in the same interval. The sample supports less repeated work in the targeted paths. It does not establish a faster popup overall. These profiles navigate to the popup document in isolated Chromium profiles at 360 × 640.

The display-evidence regression now checks the active persisted version instead of hardcoding an obsolete version number.

Typecheck, scoped formatting, Biome, and the Chrome build passed. All 66 focused unit tests and six Chromium regression tests passed. The browser checks covered search clearing and closing, virtual scrolling, poll deltas, and onboarding and Settings behavior.

## Mailbox gestures, address shortcuts, and reader media

Mailbox rows move with horizontal wheel swipes and settle back below the action
threshold. The message pills stay on one independently scrollable row. Starred
messages show a small star on the sender avatar. The two parts of the Copy
control share squared inner corners. Keytips omit redundant row controls during
selection and show Del for the selection Delete action.

The provider picker starts a temporary address per enabled provider or
instance when it opens. It commits just the chosen address and cleans up unused
drafts where the provider supports it. If preparation is unavailable, the
picker can still create an address on demand. A ready draft avoids waiting for
address creation after the click, and providers still determine network timing.

Addresses can open their mailbox from the expanded actions. The sender avatars
precede the provider name, and the popup tabs and list share the shell's 8px
gutters as overflow changes. Display Media is now the last reader pill. Guarded
loading asks permission for the eligible image hosts, and the body warning was
removed. With guarded loading enabled, Display Media remains available to retry
blocked images.

Typecheck, scoped formatting, Biome, the Chrome build, and the translation,
locale reference, background locale, icon reference and change-note checks
passed. Ten focused unit tests and eleven Chromium regressions passed, including
wide email tables in the popup and side panel. Two Organize tab-scrolling tests
did not change tabs in Chromium. The separate EmailBody table component test
failed in its Svelte DOM harness during mount. Provider preparation used
simulated providers, and guarded image display used a simulated permission grant
and image response. Native Firefox and Safari were not verified.

## Form discovery and mailbox filtering efficiency

Reuse progressive-form parent text and input counts only within one discovery scan, and count collected heading characters without repeatedly joining accumulated text. Mailbox search constructs label text only when other fields do not match, skips date conversion without a date filter, and sorts its already-new filtered array. Focused tests cover form rediscovery, heading limits, label matching, date ranges and input array preservation.

In sequential Bun microbenchmarks (15 samples after five warmups), a jsdom progressive form with 16 fields changed from 42.433 ms to 17.158 ms median per scan. Filtering 3,000 synthetic messages with a subject match changed from 4.527 ms to 1.989 ms, and filtering without a search changed from 1.169 ms to 0.899 ms. These are synthetic local measurements, not browser or popup startup timings; real-world gains remain unverified.

The 56 focused form and mailbox tests, typecheck, scoped formatting and repository-wide Biome check passed. Repository-wide formatting was not run because it could alter unrelated working-tree changes. Native Firefox and Safari performance were not measured.
The Chrome production build and stale-build check passed.

## Organize scroll and Svelte harness verification

The Organize wheel tests now dismiss the tour in the active language and
confirm that the tab row overflows before scrolling. The message-tab test uses
a narrower app window to exercise actual overflow. The Svelte harness keys
compiled components by compiler version so a Svelte upgrade cannot reuse
components generated for an older runtime.

Typecheck, scoped formatting, Biome, and current Chrome, Firefox and Safari
builds passed. Eight focused unit tests passed, including the EmailBody table
test. The broader component run reported 25 other failures. Chromium passed
the tab regressions, and the Firefox and WebKit previews covered the tab,
mailbox, address, KeyTip, and reader cases. The two Firefox preview tests
interrupted by a rebuild passed on retry. The native Firefox smoke runner
could not start a Marionette session. Native Safari requires a macOS runner.

## Component suite and native Firefox startup

The component harness now compiles Svelte rune modules after stripping
TypeScript. The address fixture provides the storage change event API, and
the message-reader test exercises the current Star button and storage removal.

GeckoDriver tracing showed Firefox shutting down before the Marionette session
was created because the cached browser installations were missing resources.
The native test runner skips incomplete cache entries and can use an existing
Playwright Firefox installation. The fallback still runs the GeckoDriver
suite with the extension installed in a temporary Firefox profile.

All 213 component and harness tests and all six native Firefox smoke checks
passed. The native run exercised automatic fallback without an explicit
Firefox binary override. Typecheck, scoped formatting, Biome, the Chrome build,
the Firefox stale-build check, and the change-note check passed.

## First automation rule slice

Mailbox rules can match an exact sender address or domain, text in one
attachment filename, or an exact MIME type. Rules can add or remove one label
while preserving list order. The first rule to claim a label decides between
add and remove when multiple rules match.

The stored-mail preview reports the number of actual label changes and does
not write to storage. Applying it rechecks rule order and label eligibility.
A label-only run offers Undo, guarded by the label storage revision. Restored
rules still start disabled. The current trigger paths, archive timing and OTP
behavior remain in use. Durable triggers and cross-entity actions are later
phases.

Typecheck, scoped formatting, repository-wide Biome, the Chrome build,
localization checks and 201 focused unit tests passed. The new Chromium
preview, label removal and undo regression passed. Four adjacent Chromium
checks passed across the initial run and an isolated retry. The retry passed
after the first-run tour intercepted the Addresses preset check.

## Durable mailbox read rules

A mailbox rule can apply its label when a message is marked read or unread. The
read state and queued event share a storage commit. The label mutation and
its acknowledgement also share a commit, so an interrupted attempt can
resume without replaying the completed change. Read-state transitions and
event identifiers suppress duplicates. Label effects do not emit either trigger.
The worker resumes queued work on startup and schedules a recovery alarm
only while work is pending. Changed rules, superseded read states, deleted messages, and events older
than seven days are discarded.

Read rules can delay each label action by up to one day, while preserving
the priority of conflicting operations on the same label. Address tag rules
can be restricted to a provider, and additional mailbox conditions can use
any-of matching while exceptions still veto. Existing arrival rules and
site policy lookup keep their trigger paths. The saved-rule preview and undo
remain available for explicit stored-mail applications.

Typecheck, scoped formatting, Biome, Chrome build, locale checks and the
stale-cache check passed. The focused automation and backup suites passed
231 tests, including interrupted commits, duplicate queue entries, rule
edits, unread transitions, delayed actions and unchanged receipt behavior.
Chromium passed the read and unread trigger test and the stored-mail label
preview and undo regression.

## Recurring mailbox automation and local actions

Mailbox rules can react to manual archive, restore, delete, and star transitions.
Daily and weekly rules use UTC. Each occurrence scans up to 100 retained
messages in one selected inbox. After downtime the worker picks up the most
recent missed occurrence. Delays, overnight active windows, cooldowns, and hourly caps carry through
worker restarts. Rule changes invalidate queued work.

Nested condition groups use all, any, or none against the existing typed
mailbox fields and message age. Deferred rules can add or remove an inbox tag or queue an
existing account workflow for explicit review. A rule can give a new label
assignment an expiry date. Renaming the label keeps that assignment's
deadline. Removing and reapplying it clears the deadline. A combined backup import and rule execution
now acquire the rule and label locks in the same order.

The broader catalog still includes additional trigger families, field
operators, label catalog and activity features. Expiry belongs to a rule-created assignment. Neither existing assignments nor
a manual label action inherit a timer from a rule. The schedule runs in UTC throughout the year.

Bun 1.4.4 passed typecheck, scoped formatting, Biome, the Chrome build and
freshness check, and all 29 local audit gates. The focused regression suite
passed 481 unit tests. Three native Chromium popup tests passed, including
the 360px recurring rule and workflow review. Remote branch protection was
skipped because the local checkout has no configured repository for that
check. Firefox and Safari were not tested in this run.

## Automation run recovery, address rules and catalog expiry

Mailbox rules now react to provider content changes, newly detected codes, and
explicit single or bulk message-label edits. Journal entries are scoped to an
inbox and a message. Repeated polls and automation label writes do not publish
another event for the same change.

Address rules can add or remove a tag on creation, archive, restore, renewal,
approaching expiry, provider rejection, a successful provider check, confirmed signup, or confirmed email verification. Tag
rules can scope matching by provider and address or domain. Signup rules can match the verified website
domain and modify only the inbox tied to the saved account. The expiry alarm
wakes for matching rules even when desktop notifications are off.

Label definitions can set a one- to 365-day lifetime for assignments across
the catalog. Enabling or changing a policy starts that duration for existing
assignments. A rename preserves the current deadline. Rule-specific assignment
deadlines take precedence over the catalog default.

Activity lists recent deferred mailbox runs. A failed commit can be retried
from its preserved pending events. Label-only runs can be undone while their
label revision and prior deadlines are still current. Undo receipts are size
limited, and runs that also changed an inbox tag or queued a workflow have no
undo action.

Site visits, autofill completion, OTP usage, verification warning, batch and threshold
triggers remain open, as do address actions beyond tags and Activity undo
for multi-entity effects.

With Bun 1.4.4, typecheck, scoped formatting, Biome, the Chrome build and all
29 local audit gates passed. The focused suite passed 630 unit tests. Four
native Chromium popup tests passed, including Activity undo at 360px. The
audit skipped remote branch protection because this checkout has no configured
repository for that check. Firefox and Safari were not run.

## Site and verification triggers, address actions and multi-entity undo

Rules can react to copied and filled verification codes and to a warning two
minutes before a newly detected code expires. Duplicate use events are
suppressed within the journal retention window. Address rules can respond to
visits to a saved website, successful autofill, manual tag membership edits,
and the completion of scheduled address batches. Site rules require an
existing site profile whose inbox ID and address still agree.

Address rules can set a nickname or change the automatic renewal preference.
Enabling renewal requires an active inbox, an authentication token and a
provider configuration with a renewal method. Scheduled batch actions apply
to the inboxes created by the batch.

Activity can undo message labels, inbox tags and unopened workflow review
requests from one deferred mailbox run in a single commit. It checks the
current label revision, inbox identity and tags, and review status before
changing anything. Opened or dismissed reviews and later conflicting edits
make the undo unavailable.

Hard-deletion, saved-search and threshold triggers remain open, along with
the broader address and cross-entity adapters in the plan.

With Bun 1.4.4, typecheck, scoped formatting, Biome, the Chrome build and the
29 local audit gates passed. The focused suite passed 637 unit tests. Nine
Chromium regressions passed across the browser run and the rerun of the
updated address-rule fixture. Coverage includes the 360px multi-entity undo
and saving an inbox nickname. Firefox and Safari were not run. The audit
skipped remote branch protection because no repository was configured for it.

## Saved searches, threshold triggers and reviewed address actions

Permanent inbox and archived-message deletion can queue a workflow review.
The review joins the deletion commit and carries record IDs without retaining
deleted message content. Saved-search rules match newly received mail against
the saved criteria. Editing or deleting the criteria invalidates a pending
match. Per-inbox counters react when the number of matching messages crosses
the hourly threshold. Activity thresholds use retained events attributed to
the same inbox and can queue workflow reviews.

Address rules can pin inboxes or propose archive, deletion, renewal, or
scheduled creation of a batch. Each proposal is bound to the target address
and live rule and requires explicit review. A confirmed batch preserves
another batch already scheduled. Backup imports discard pending address
proposals.

Queued mailbox rules use a shared UTC quiet interval and can run once per
inbox per UTC day, or once per message within seven days. Receipt-time
notifications retain their existing settings. Rules that require new
observations have their stored-mail apply controls disabled.

Address notes and automated sharing remain open. The review queue uses the
existing lifecycle handlers and their confirmation requirements.

Verification passed for typechecking, scoped formatting, repository-wide Biome,
the Chrome build, translation completeness, all 29 audit gates, 656 focused
unit tests, and 10 native Chromium tests. The browser suite saved and reopened
quiet hours at 360px and covered rule execution, workflow review, and Activity
undo. The remote branch-protection check was skipped because no repository was
configured. Firefox and Safari were not exercised.

## Address notes, reviewed sharing, and inherited labels

Address rules can save vault-encrypted notes to matching inboxes and propose
copying or sharing the exact address. Opening a proposal does not touch the
clipboard or share sheet. Users see the address again before the final click.
Device key rotation covers stored inbox notes and the rule templates.

The shared UTC quiet window suppresses mail alerts and OTP-copy confirmations.
Ingestion and verification delivery continue. Mailbox rules add explicit
case-insensitive comparisons, asterisk wildcards, attachment counts when known,
and UTC received-date comparisons. Inbox tags are shown as derived labels in
the list and reader and can be searched without changing saved label memberships.
Message properties such as unread state, attachments, and verification codes
can also be used as live filters and rule conditions.

Typecheck, scoped formatting, repository-wide Biome, translation completeness,
the Chrome build, and all 29 audit gates passed. The focused unit run passed
746 tests, and a separate vault run passed 76 tests. Native Chromium covered
11 distinct browser scenarios, including note display, inherited labels,
quiet hours at 360px, and both reviewed address actions. The address-action
tests used simulated clipboard and share destinations. Firefox, Safari, and
the OS share sheet were not exercised. Remote branch protection was skipped
because the working copy has no configured repository.

Unrestricted regular expressions and first-contact labels across mailbox
history remain proposals.

## Safe regex, first contact, and provider fallback

Mailbox rules evaluate regular expressions with a non-backtracking engine.
Patterns are case-insensitive and bounded to two per rule, 160 characters and
512 instructions per pattern, and 16,384 characters per candidate value.
Lookaround and backreferences are unavailable.

The First contact filter and condition identify the earliest retained
delivery from each sender across all local active and archived inboxes.
The filter does not store additional message memberships. Purging the
oldest retained message may make a later delivery the first contact.

A reviewed fallback action atomically changes the default provider for new
addresses. The original inbox keeps its provider and history. A removed or
changed rule invalidates its outstanding proposal.

Typecheck, scoped formatting, repository-wide Biome, translations, the
Chrome build, and all 29 audit gates passed. The regression runs passed
736 focused tests and 12 native Chromium tests. Chromium verified the
regex editor, First contact filter, and review of the fallback destination
at 360px. No live provider calls were needed for the switch test. Firefox
and Safari were not exercised. The remote branch-protection check was
skipped because the working copy has no configured repository.

The reported Chrome build size went from 4.71 MB to 5.02 MB with the bundled
regex engine. The background script went from 678.80 kB to 831.98 kB.

## Automation review follow-up

Regex exclusions require a definite non-match when text or attachment data
exceeds the regex work limit. Mailbox rules without a first-contact condition
continue when history cannot be loaded. Rules that require that history skip
the affected evaluation. A fallback to the inbox's current provider leaves
the review available to the next eligible rule.

Verification passed for 740 focused unit tests, two native Firefox checks,
five Firefox preview scenarios, and five Safari-build scenarios in WebKit.
Typecheck, scoped formatting, repository-wide Biome, translation completeness,
the Chrome, Firefox, and Safari builds, build freshness, and the local audit
also passed. The audit skipped remote branch protection because the working
copy has no configured repository.

## Automation previews, rule controls, and label groups

Stored-mail previews show before-and-after label memberships and affected
inboxes with their projected archive deadlines. Previewing a draft lists
its configured actions, including actions reserved for a future trigger.
Applying a preview rechecks the exact label changes and inbox identities.

Mailbox conditions support presence, negative text comparison, list
membership, and inclusive date and attachment-count ranges. Address rules
can test instance URLs, status, and existing tags. The once-per-sender
limit applies across inboxes within a UTC day.

Labels can share a group and its derived color. Applying an exclusive
label replaces other exclusive labels from that group on the message.
Queued rules can stop after one run, snooze after running, and enqueue a
dedicated chained rule subject to a four-link limit and cycle checks.
Recurring rules can save a local match-count report for each scheduled
run. A reviewed account workflow can confirm a prepared email change
after the user selects the exact task and attests that the site changed it.

Optional numeric fields in the rule editor can remain empty. A browser
regression exercises a stop-only rule from preview through its first run.

Verification passed for 771 focused tests, 18 Chromium scenarios,
typecheck, scoped formatting, Biome, translations, the Chrome build, and
all 29 audit gates. The full suite reported 4,443 passes and 18 failures.
On isolated rerun, the three scanner timeouts cleared. Fifteen assertions
still failed in storage read coalescing, UI density, provider DNS behavior,
and duration localization. Firefox and Safari were not exercised here.

## Automation follow-up verification

Updated the storage coalescing regressions to count the reads they cover
while checking policy reads and denied OTP access separately. The tests also
verify that changing the feature mode invalidates cached site preferences.
The sidebar defaults to the icon rail for unsupported density values, and
the provider DNS tests cover both the current and retired bundled endpoints.
The language-switch test now stores and reads the selected locale as the
extension does. Native Firefox coverage checks the stored-mail preview and
applies its label change through the installed extension.

The full suite passed 4,462 tests. All seven native Firefox checks and all
18 Safari WebKit preview scenarios passed. The Firefox preview run passed
17 scenarios, and the share scenario passed by itself after the first run
timed out during browser cleanup. The WebKit run used the Safari-target
bundle with the preview API bridge. Typecheck, scoped formatting, Biome,
translations, Chrome/Firefox/Safari builds, and all 29 audit gates passed.

## Event preview, stored-mail safeguards, and expiry undo

Stored-mail apply rechecks whether a rule stopped after its first run.
Preview conditions use local read flags, and Undo restores original label
deadlines in the same write as the restored labels. An expiry that passed
before Undo is not restored. The coalescing regression sends identical
key sets from both audiences and checks that their payloads remain separate.

The rule editor previews event-only triggers using current local samples,
including saved searches, counters, inbox deletion, and chains. Each sample
is independent. Results include rule priority, policy limits, the next
eligibility check, and prospective local changes. The preview does not
record events, open sites, copy codes, or update the mailbox.
Organize previews address-rule changes and review actions using the same
matcher as the background, without processing or disclosing note contents.

All 4,468 tests passed with a 20-second per-test allowance for repository
scanners. All 14 Chromium scenarios passed. Typecheck, scoped formatting,
Biome, translations, the Chrome build, and all 29 audit gates passed.

## Automation catalog conditions and queued actions

Mailbox, site, and address rules now pass through a shared ordered evaluator.
The current editors and backups use scoped storage adapters. Mailbox and
address rules can query retained inbox message counts, read-state counts,
recent code counts, inbox age, and days to expiry. Mail rules also support
additional message text and number fields and explicit label replacement.

Recurring mailbox rules can notify a summary, run the configured automatic
WebDAV backup, or remove sufficiently old archived mail from the selected
inbox. Queued mailbox actions can change local read, star, and archive or
Bin state. An effect is claimed durably and retries separately. The worker
rechecks the rule revision and inbox identity before applying queued work.
Forwarding introductions and encrypted address notes support bounded
substitutions. Forwarding opens a draft for the user.

All 4,475 tests and 15 native Chromium scenarios passed. Typecheck, scoped
formatting, Biome, translations, the Chrome build, and all 29 audit gates
passed. The backup retry test uses a stand-in for WebDAV. Firefox and Safari
were outside this verification run.

## Unified rule storage and mailbox delivery actions

The runtime stores mailbox, site, and address rules in one versioned record.
It adopts existing rule lists at startup and during the first write. The
portable backup format still exposes separate mailbox and site categories.
Vault rotation replaces encrypted address-rule notes in the same commit as
the vault configuration.

Mailbox action conditions use the same condition tree and preview as the
parent rule. Site and address actions can be gated by host scope and
address text respectively. A digest groups notification counts by inbox, rule, and UTC
window. Export writes retained EML files into a named subfolder under
`Downloads/1Click`. Saved-search actions open a separate mailbox tab and
reuse it while it remains open. Webhook forwarding stays deferred.

All 4,483 tests, 18 native Chromium scenarios across the suite and its
focused rerun, and all 29 audit gates passed. Typecheck, scoped formatting,
Biome, translation completeness, and the Chrome build passed. The export
regression checks the EML bytes and browser download request with a stand-in.
Firefox and Safari were outside this run.

## Nested site and address action conditions

Site and address actions accept nested All, Any, and None groups for their
Only if and Unless conditions. Previously saved single conditions still
work. The editors and execution paths use the same condition validation.

Portable backups include an Address rules category. Import merges by tag
and trigger or replaces the category, preserves other rule families, and
restores rules disabled. Missing tags are added to Organize so the restored
rules can be enabled there. Encrypted notes participate in protected backup
key wrapping and are stripped when excluding secrets. Webhook forwarding
remains deferred.

All 4,490 repository tests, 12 Firefox and Safari WebKit browser scenarios,
seven native Firefox checks, and 29 audit gates passed. Typecheck, scoped
formatting, Biome, translations, and fresh Chrome, Firefox, and Safari builds
passed. The Safari build was exercised in Playwright WebKit on Windows.

## Provider quota, polling pauses, and saved-search drafts

Rules can compare recent provider-reported remaining quota and provider
failure counts over a rolling 30-minute window. Missing or stale quota is
unknown. A provider-failure address rule can postpone automatic polling
for its inbox without shortening the provider retry deadline. The pause
survives a worker restart and clears on a successful refresh.

A saved-search match can queue a forwarding draft. The worker rechecks
the filter revision and original message before handing off to the mail
client. The action opens a draft for the user and sends no email. Webhook
forwarding remains deferred.

All 4,494 repository tests, four focused Firefox and Safari WebKit editor
scenarios, seven native Firefox checks, and 29 audit gates passed. Typecheck,
scoped formatting, Biome, translations, and all three browser builds passed.
Provider quota and the draft handoff were tested with fixtures. Safari was
verified through Playwright WebKit on Windows.

## Automation predicates and execution windows

Mailbox rules can compare existing labels, stars, archive and Bin state,
reminders, OTP format, coupon code, and declared message language. New numeric
fields cover thread size, discount percentage, server expiry, last-message
age, note presence, and renewal state. Thread size counts retained messages
in one inbox with the same normalized subject and sender. Address rules
can also compare nicknames and recent provider poll status.

Scheduled mailbox rules can recur monthly in UTC. Days beyond the end of
the month use that month's final day. Active windows can use local time,
weekdays, and date bounds. Overnight windows belong to their starting day.
Rules can limit execution once per sender or inbox for the current rule
revision, or once per UTC day across inboxes. Site rules can disable autofill
on a matched host, including form scanning and OTP, and preview that action.

Webhook forwarding remains deferred. The wider catalog is still in progress.
Language is read from message declarations. Development builds record
evaluation timing. No before-and-after performance benchmark was run.

The repository suite passed 4,500 tests. The added portable-backup round-trip
passed its focused run. Four editor scenarios passed across Firefox and Safari
WebKit, and the native Firefox extension suite passed. Typecheck, scoped format,
Biome, translations, all 29 audit gates, and fresh Chrome, Firefox, and Safari
build checks passed. Safari was exercised through Playwright WebKit on Windows.

## Ordering and execution limits for queued mailbox actions

Mailbox rules can reorder scheduled summary, backup, and cleanup actions.
Other deferred mailbox rules can reorder queued message changes, exports,
and forwarding drafts. The next action waits while an earlier action retries.
The stop-on-error option cancels later actions in the same sequence while
keeping the failing action eligible for its normal retry. Existing unordered
rules keep their independent retries.

The durable mailbox journal reserves up to 1,000 actions per rule and 100
deferred address-tag changes across rules per hour. Reservations survive a
worker restart. Reaching a cap stops the current rule revision and displays
the reason in the rule list. The budget covers durable mailbox actions.
Minute buckets retain usage conservatively through the hour boundary.
The last queued action outcome appears separately from the last match.
The common mailbox model reports the same ordering as the editor and worker.
Webhooks remain deferred.

Verification passed for all 4,507 repository tests, four Firefox and Safari
WebKit editor scenarios, the native Firefox extension suite, and all 29 audit
gates. Typecheck, scoped formatting, Biome, translations, and fresh Chrome,
Firefox, and Safari builds passed. Safari browser testing used WebKit on
Windows. A CSS audit test passed in isolation and in the full rerun after
the builds completed.

## Shared automation budget for immediate actions

Incoming mailbox actions, verification cleanup, site preference selection,
and address lifecycle rules reserve actions through the durable journal's
shared executor. Site privacy opt-outs remain authoritative. A capped rule
yields to lower eligible rules, and the current revision shows a stopped
status and sends a notification when notifications are enabled. Address
mutations share the budget with deferred mailbox tag changes.
Reservations happen before immediate effects, so an interrupted operation
can consume a reservation without completing an effect. Preview remains
read-only.

Mailbox and address numeric fields can compare strictly above or below a
threshold. Mailbox rules can distinguish OTP and magic-link verification,
including messages that contain both. Webhooks remain deferred.

Verification passed for all 4,512 repository tests, six Firefox and Safari
WebKit editor scenarios, and the native Firefox suite. Typecheck, scoped
formatting, Biome, translation checks, all 29 audit gates, and fresh Chrome,
Firefox, and Safari build checks passed. Safari testing used WebKit on
Windows.

## Ordered rule records and verification activity

New rule writes store an ordered action list for mailbox, site, and address
rules. Readers still accept existing rule records. Backups keep their rule
categories and secret handling. The shared runner applies action guards and
dispatches address changes in saved order, while mailbox effect handlers
retain their durable retry policy.

Verification expiry warnings include detected magic links and use the earliest
live verification deadline. Journal entries carry a revision marker. Activity
lists the triggers evaluated by each durable run. Scheduled inbox archiving
dispatches address archive automation after the archive commits. Webhooks
remain deferred.

Scheduled archive follow-up runs after the address commit and currently has
no separate restart recovery. Scope-specific transaction handling remains
in place.

All 4,516 repository tests passed. Ten Firefox and Safari WebKit scenarios
and the native Firefox extension suite passed. Typecheck, scoped formatting,
Biome, translations, 29 audit gates, and clean builds for Chrome, Firefox,
and Safari passed. Safari browser testing used WebKit on Windows.

## Restart-safe scheduled archives and action reporting

Scheduled inbox archives now commit the archive, its address-rule changes,
budget, and run summary in a single write. Pending archive alarms are
restored on worker startup. If acknowledging the schedule fails after
the commit, recovery consumes the schedule without replaying the action.

The queued mailbox dispatcher distinguishes completed, skipped, and failed
effects. Activity reports the number of planned actions, including scheduled
archive actions. Mailbox and address rules can compare the device's current
local hour and weekday. An address rule can request one earlier inbox check
while automatic polling is enabled. Existing retry deadlines take precedence
and completing an attempt consumes the request. Site rules support first
names, last names, and username overrides for the matching site, independently
of credential secrets. The override respects existing autofill and blocklist
settings. Webhooks remain deferred.

All 4,522 repository tests passed, including simulated interruption before
the archive commit and before schedule acknowledgement. Four scenarios
passed in Firefox and again in Safari WebKit, and the native Firefox
extension suite passed. Typecheck, scoped formatting, Biome, translations,
the audit gates, and build checks for Chrome, Firefox, and Safari passed.
Safari browser testing used WebKit on Windows. Immediate-rule reporting,
full action ordering across scopes, and the outstanding catalog items in
the automation plan remain open.

## Immediate action order and Activity receipts

Incoming mailbox rules follow their saved action order, including after action
conditions are applied. They can stop after an action fails. The mailbox and
address editors can reorder their immediate actions, and the mailbox preview
shows configured actions in their saved order. Queued mailbox actions read the
same canonical ordering while keeping their existing retry policy.

Activity records planned, completed, and failed immediate actions. Address edits
that use the shared transaction commit their changes, execution budget, and
receipt together. Site lookups record the selection without including the domain
or the returned value. Immediate failures have no journal retry because an
external side effect may already have happened. Webhooks remain deferred.

All 4,525 repository tests passed. Seven automation scenarios passed in
Firefox and again in Safari WebKit on Windows. The native Firefox extension
suite, typecheck, scoped formatting, Biome, translations, 29 local audit
gates, and Chrome, Firefox, and Safari build checks passed. The broader
automation plan still tracks missing catalog actions and ordering between
immediate and queued action groups.

## Incoming rule handoff and catalog actions

Queued receipt actions wait for immediate processing and use the delivery
actions it approved. Guards evaluate against the original incoming rule
snapshot. A stop-on-error run suppresses its deliveries. An interrupted
handoff expires without replaying possibly completed external actions.

Incoming rules can append encrypted workspace notes for a configured website,
record an Activity message, and display an informational or warning toast in
a visible extension surface. Site visit rules can add or remove the matched
host's blocklist entry. Removing a host preserves separate parent-domain
entries. Attachment metadata changes can trigger mail updates, and
verification lifetime conditions read advertised code and magic-link
deadlines. Webhooks remain deferred.

All 4,532 repository tests passed. Five automation scenarios passed in
Firefox and again in Safari WebKit on Windows, and the native Firefox
extension suite passed. Typecheck, scoped formatting, Biome, translations,
29 local audit gates, and Chrome, Firefox, and Safari build checks passed.
Incoming and queued effects keep their stage boundary. Form type, workspace
change status, and more complete trigger payloads remain open in the plan.

## Receipt priority and scoped trigger facts

Incoming mailbox rules can place an EML export or saved-search navigation
before an immediate action. The delivery is claimed in the existing
durable effects queue. Successors wait for its browser API attempt and
respect stop-on-error. Restart recovery does not replay a claimed receipt
delivery. Digest actions keep their aggregation window.

Address rules can match autofilled form type, workspace email-change
status, the size or duration of the triggering poll, the requested or
completed batch count, and exact tag additions and removals. The executor
receives these facts from the originating operation. Workspace transitions
and their address rule changes commit together. Preview uses a user-supplied
sample event value. Webhook forwarding remains deferred.

All 4,536 repository tests passed. Five scenarios passed in Firefox and
again in Safari WebKit on Windows. The native Firefox suite, typecheck,
scoped formatting, Biome, translations, 29 local audit gates, and Chrome,
Firefox, and Safari build checks passed. The automation plan records the
remaining work on durable multi-step runs, cross-scope trigger coverage,
catalog actions, and playbook resume.

## Resume account workflows

Account workflows save completed steps and the selected inbox locally.
Manual launches and rule reviews keep separate progress. Closing the
popup or panel lets the user resume without replaying a completed step.
Website review completion can be checkpointed after the popup closes.
Workflow edits, stale rule reviews, and concurrent clicks cannot reuse
the same progress to launch a step twice.

Closing or restarting the browser invalidates the old tab binding. The
website must be reopened explicitly when needed, and an existing live
inbox can be reused. An interrupted inbox creation with an unknown outcome
requires a manual check before restarting the workflow. Final account
confirmation still requires fresh attestation. Runs expire from history
after seven days and are excluded from portable backups.

All 4,543 repository tests passed. Resume and keyboard workflow scenarios
passed in Firefox and Safari WebKit on Windows. Native Firefox, typecheck,
scoped formatting, Biome, translations, the 29 local audit gates, and all
three browser builds passed.

## Recover interrupted automation and review more playbook triggers

Queued mailbox updates and scheduled mail cleanup commit with their
execution cursor. An interrupted
external action with an unknown result is recorded in Activity, and
dependent actions are stopped. An explicitly reported execution failure
can still use the action's retry policy. An abandoned mail receipt
handoff is recorded without replaying its immediate actions.

Website visits, completed autofill, confirmed signup and confirmed email
verification can queue a playbook review. The review is bound to the
website, rule revision and playbook revision. Repeated events share one
review during retention, including after dismissal. These events create
review entries without opening tabs or running playbook steps.

Mailbox conditions can match the local status of a replacement-email
task when exactly one task matches the inbox, sender hostname and time.
Missing or ambiguous context stays unknown in preview and execution.
The status comes from the local task and does not establish sender
authenticity or confirm an account change.

All 4,550 repository tests passed. The final workspace editor, site
playbook review and resume scenarios passed in Firefox and Safari
WebKit on Windows. Native Firefox, typecheck, scoped formatting, Biome,
translations, all 29 local audit gates, and the Chrome, Firefox and
Safari builds passed. Safari verification used WebKit on Windows.
The plan still tracks the shared cursor for immediate actions, ambiguous
provider results and the remaining catalog and scenario coverage.
Webhooks remain deferred.

## Recover mail intake and automated inbox creation

New mail and its automation checkpoint are saved together. Startup
recovers messages whose actions had yet to start, using the same mailbox,
content marker and rule revision. An interrupted message already claimed
for execution is reported without replaying its actions. Recovery does
not repeat the receipt-time OTP copy or OS notification.

Scheduled batches save their progress and playbooks reconcile inbox
creation against an exact record stored with the inbox. When the provider
result is unknown, automatic retries and failover stop. An adopted inbox
can still be recognized after losing the reply, and a scheduled batch can
continue with the next inbox. The receipts are device-local.

Mailbox conditions can match edits to the subject, sender, body and
attachments, or an exact added or removed label. The rule editor can
simulate those changes without writing mail state. Journals store field
names and label membership changes without storing message content or
verification secrets in those facts.

Signup and email-verification playbook reviews now commit with the accepted
login transition. A failed save leaves both available for a retry, and
the review remains tied to the website and current workflow revision.

All 4,557 repository tests passed, including interruption and lost-reply
regressions with simulated provider responses. Eight browser scenarios
passed across Firefox and Safari WebKit on Windows. Native Firefox,
typecheck, scoped formatting, Biome, translations, all 29 local audit
gates, and the Chrome, Firefox and Safari builds passed. Recovery remains
at the message boundary for immediate mail, and provider reconciliation
uses local inbox adoption as the evidence of successful creation.

Webhooks remain deferred.

### Resume incoming rule actions and extend automation context

Incoming rules checkpoint individual actions and commit label and inbox tag
changes with their checkpoint. Restart recovery resumes local work in order
and stops at an external effect whose outcome is unknown. Recovery discards
pending receipts without a matching inbox creation timestamp. Automatic
inbox renewal records an unconfirmed outcome after an interrupted request and
avoids retrying that request. Provider-side confirmation requires a status
lookup or idempotency contract that the current providers do not expose.

Mailbox rules can match verification status, code or link age, explicit
offer deadlines, and the trusted website observed on an OTP-fill event.
Site rules can opt in to matching a registrable domain. Address rules can
match a signup identity and queue an inbox-specific playbook review. Incoming
mail can tag its exact inbox. Deferred rules can append workspace notes,
write Activity entries, and show toasts for a retained source message.
Scheduled reports include the rule's failed-action count at the report slot.

Regression coverage includes interrupted intake, replacement inboxes,
unknown renewal outcomes, registrable-domain boundaries, playbook review
identity, exact deferred message matching, repeated threads, explicit offer
dates, and report deduplication.

All 4,569 repository tests passed. Type checking, scoped formatting, Biome,
translation checks, all 29 audit gates, navigation checks, and fresh Chrome,
Firefox and Safari builds passed. All 56 automation and workspace browser
scenarios passed in Firefox and Safari WebKit before the final inbox
incarnation guard. Native Firefox and 12 targeted Firefox and Safari WebKit
scenarios passed on the final builds. Native Safari was unavailable on
Windows. Provider interruption tests used simulated responses.

The original plan's completion checklist records remaining catalog and
acceptance coverage. Webhooks remain deferred.

### Archive and star at receipt, resume claimed steps, and report rule health

Incoming mail can be archived, starred or unstarred, and can queue a
playbook for review. These actions commit with their receipt checkpoint.
Queued message changes verify the retained message and inbox before
writing. Opening a verification link tied to a signup, or filling an OTP
whose source and website were validated, can also queue a site playbook
for review. Review creation leaves account changes to the existing
approval flow.

Receipt rules, queued effects, account playbooks, and scheduled inbox
batches share the step claim and restart policy. Each keeps its durable
record with the action it owns. A new queued attempt cannot be acknowledged
by a stale result, and an ambiguous provider operation still requires a
receipt or provider evidence. Scheduled mailbox reports list failed action
counts across saved mailbox rules at the report slot.

All 4,574 repository tests passed, including the receipt, replacement
target, report, and verification-link regressions. Type checking, scoped
formatting, Biome, translations, all 29 audit gates, and the Chrome, Firefox
and Safari builds passed. Native Firefox and six scenarios each in Firefox
and Safari WebKit passed. The Firefox workflow case passed on an isolated
rerun after the initial run timed out during browser teardown. Native
Safari was unavailable on Windows. The plan records gallery examples
that still need independent coverage or implementation.

Webhooks remain deferred.

### Exercise more automation gallery recipes with retained mail

Mailbox rules can detect an earlier retained message with the same sender
and normalized subject across inboxes, including archived mail. Rules can
also count retained deliveries from the same sender in the hour ending at
the candidate's receipt. Repeated active and archived representations of
the same delivery count once. Messages in the bin and later deliveries
do not contribute. These conditions use local history and cannot recover
messages removed by retention.

Added gallery tests for cross-inbox duplicates, sender volume, aging
magic links, coupon triage, deal and attachment thresholds, PDF export,
security-rule priority, survey archiving, and overnight notification
silence with a verification-code exception. The popup test previews the
cross-inbox duplicate and saves its condition at 360 pixels. The component
harness now exposes the DOM custom-element registry required by the current
Svelte runtime.

All 4,584 repository tests passed, along with type checking, scoped
formatting and lint, translation and build checks, and Chrome, Firefox and
Safari builds. Native Firefox passed. Five scenarios each in Firefox and
Safari WebKit passed, including the playbook review on a rerun after
waiting for the editor to close. Native Safari was unavailable on Windows.
The repository-wide Biome gate still reports 11 pre-existing selector
specificity warnings in four stylesheets. The other 28 audit gates passed.
Part G still contains unimplemented recipe variants. Webhooks remain deferred.

### Detect checkout, route unlabeled mail, and alert on inbox inactivity

Visible form fields publish signup, login, or checkout context before
autofill. A signup form can request an earlier check of the inbox remembered
for that site. Site rules can disable OTP filling on checkout while allowing
it on other forms. Navigation still runs rules that do not need form context.

Mailbox language conditions fall back to a bounded offline detector when
the message lacks language metadata. Short and ambiguous evidence stays
unknown. Scheduled summaries can alert for an inbox with no new mail,
including an empty inbox, with an optional required tag. The action checks
retained mail and the saved last-delivery time again before notifying.

All 4,590 repository tests passed. Type checking, scoped formatting and
lint, translations, and fresh Chrome, Firefox, and Safari builds passed.
Five scenarios each passed in Firefox and Safari WebKit. Native Firefox
passed after the test reacquired the autofill button during startup. Native
Safari was unavailable on Windows. The other 28 audit gates passed.
Repository-wide Biome still flags the same 11 existing CSS specificity
warnings. Webhooks remain deferred.

## Automation gallery variants 41, 44, 50–52, and 56

Added pending-signup verification page opening, configurable sender history
windows, failure-only rule reports, age-and-match retirement, address creation
thresholds for WebDAV backups, and explicit sender protection from promotional
cleanup. The verification destination must use HTTPS and match the signup
domain. Backup progress is committed with address writes. An interrupted
upload is treated as having an unknown outcome. Sender protection is local to
promotional cleanup. Webhook forwarding stays deferred.

All 4,596 repository tests and 14 browser scenarios passed. Native Firefox
smoke tests passed on rerun. Safari coverage used WebKit on Windows. The WebDAV
regression uses a simulated upload. Type checking, scoped formatting and
lint, translations, and fresh Chrome, Firefox, and Safari builds passed.
Repository-wide Biome still reports 11 existing CSS specificity warnings.
The other 28 audit gates passed.

## Automation trigger and schedule coverage

OTP detection can queue a configured verification page and clipboard action.
The queue validates the exact inbox, message revision, and OTP age at
execution. Copy and fill rules can now schedule an archive for the originating
inbox. Tagged inactivity schedules can check all matching inboxes. Scheduled
cleanup can apply a separate promotional retention period with the existing
global opt-in and Not Spam protection.

Failure-only scheduled summaries notify on failing mailbox rules. Mailbox
rules can match the learned Not Spam sender list, and sender windows now
exclude retained messages that fail the rule's other conditions. Address
rule previews show backup threshold progress. Existing provider and account
confirmation requirements and the webhook deferment still apply.

The full suite passed on rerun with 4,601 tests. All 12 Firefox and WebKit
browser scenarios and the native Firefox smoke suite passed. Safari coverage
used WebKit on Windows. Type checking, scoped formatting and lint,
translations, and fresh Chrome, Firefox, and Safari builds passed. The
existing 11 CSS specificity warnings still fail repository-wide Biome.
The other 28 audit gates passed.

## Recorded sender matches and automation run receipts

Receipt rules can count recorded qualifying deliveries for their current
revision. The observations commit with the intake cursor. Preview can
inspect a hypothetical receipt without writing an observation. The shared
execution transaction records local outcomes and their budget together.
Scheduled health reports include recent attributed site and address
failures. Mail preview shows eligible actions in rule order. Activity
can undo supported local address and site settings changes and queued read
and star changes, with a check against the current target. Provider
mutations and account confirmations retain their review requirements.
Webhooks stay deferred.

All 4,607 repository tests and 12 Firefox and WebKit scenarios passed.
The native Firefox smoke suite passed. Safari coverage used WebKit on
Windows. Type checking, scoped formatting and lint, translations, and
fresh Chrome, Firefox, and Safari builds passed. The existing 11 CSS
specificity warnings still fail repository-wide Biome. The other 28
audit gates passed.

## Shared automation timing and local archive undo

Mailbox receipt, site, and address rule editors expose the same rolling
quota, cooldown and active-window controls. Synchronous rules skip events
outside their limits while deferred mailbox rules retain their existing
scheduler. Successful admissions and their timing counters commit with
the action budget. The preview checks these limits without charging them.

Receipt label and star changes and local message archives now publish undo
with the action receipt. An archive undo requires the same inbox, delivery,
and archive revision. Scheduled mailbox rules can match receipts from the
UTC calendar day of the schedule slot. Existing review and confirmation
boundaries continue to apply.

All 4,620 repository tests passed, including 199 focused automation tests.
Type checking, scoped formatting and lint, translations, fresh Chrome,
Firefox and Safari builds, and the native Firefox smoke suite passed.
Seven browser scenarios passed in each of Firefox and WebKit on Windows.
Two WebKit timeouts cleared on a serial rerun after the provider test
activated the sidebar destination by keyboard. Native Safari was unavailable.
Repository-wide Biome still reports 11 existing CSS specificity warnings.
The other 28 audit gates passed.

The gallery gained regression coverage for 11 scenarios. The original
checklist records the remaining gaps in shared delay and once-per policies,
per-action previews, multi-effect undo, and gallery acceptance coverage.

## Daily rule admission, delayed address rules, and combined receipt undo

Immediate rules can limit admission to once per UTC day. Site
lookups track this per effect so selecting an identity can still be
followed by selecting a provider. Delayed address effects keep their
target and rule revision in the recovery schedule. Delayed site playbooks
queue a review after revalidating the saved workflow. Mailbox previews show
eligible and skipped actions in configured order. Local receipt labels,
stars, archives, inbox tags, and unopened reviews share one guarded undo
record.

The focused automation suite passed 204 tests. The full repository suite
passed 4,625 tests. Five browser scenarios passed in Firefox and five in
WebKit on Windows. The native Firefox smoke suite passed. Native Safari
was unavailable. Type checking, scoped formatting and lint, translation
checks, and current Chrome, Firefox, and Safari builds passed. The existing
11 CSS specificity warnings still fail repository-wide Biome. The other 28
audit gates passed.

The original checklist records incomplete gallery acceptance coverage,
broader once-per scopes, and full site and address action previews.

## Site and inbox once limits and action previews

Site and address rules can limit an effect per target per UTC day, per
target until the rule is edited, or once for its saved revision. Claims
publish with the existing execution transaction. Site and address previews
show actions in configured order with their admission, review, or delay
outcome. Mailbox conditions can match inherited inbox tags, so a copied code
can schedule retirement for a tagged inbox without changing the message
labels. Regression coverage includes the tagged OTP, stale-code sweep, and
the newsletter recipe's 60-minute digest window.

Receipt rules can hand off a chain through the durable journal. The child
rechecks the inbox incarnation and receipt content. OTP copy rules can
match a site when retained evidence identifies a single pending signup.
Replacement inboxes created by signup autofill pass the selected, saved
identity into address creation rules.
Existing workflow and provider confirmations still apply.

Before verification was stopped, 210 focused tests, type checking,
translations, and the browser builds passed. The full suite reported one
locale-reference finding in the site preview. The reference was corrected
after the user asked to stop verification. Later changes have no test run.
Repository-wide Biome also reported 11 existing CSS specificity warnings.
Acceptance coverage remains incomplete for the original gallery.

## OTP notifications, weekly digests, and address recurrence

OTP-detected rules can send browser alerts through the durable effect queue.
Alerts use the global notification and quiet-hours settings, revalidate the
exact code, and omit the code from the notification. Successful copy and fill
events suppress alerts still pending for that code. Weekly digests group
deliveries by inbox and UTC calendar slot. Closed windows prevent a delayed
delivery from triggering a duplicate digest.

Address batches can repeat monthly and stop recurring when provider
completion is ambiguous. Delete reviews can require an empty retained inbox,
and confirmation rechecks that requirement. Address creation rules expose
the signup identity condition. Delayed reviews can wait up to seven days.
Existing account and provider confirmations still apply. Webhooks remain
deferred.

Tests and CI/CD were skipped at the user's request. Gallery gaps include
the full fleet-cap and provider-quota workflows, event-specific site
preferences, and the zero-match condition for recurring address batches.
Type checking, scoped Biome, and the Chrome build passed. The full Biome
check still reports 11 existing CSS specificity warnings.

## Fleet, quota, signup, and monthly batch gallery recipes

Address-creation rules can use the number of non-deleted addresses as a
condition. The fleet action shows a warning on an open extension surface
and stops the current rule revision in the same storage update that saves
the address. Editing the rule re-enables it. Address creation still follows
the existing provider flow.

An opt-in quota threshold silences new-mail alerts and sounds for a
provider instance while its latest reported quota is below the threshold
and less than five minutes old. Receiving mail and using OTPs continue.
The quota alert is limited to the low-quota period and UTC day for each
instance, and a fresh recovery observation re-arms it. Providers without a
quota observation cannot trigger the policy.

Site rules can activate an address-reuse preference on a completed signup
for later signup forms on the same host. Site rules can also leave
submission manual after filling a login with a saved identity. Existing
review, provider, and submission consent still apply.

A monthly address batch can require zero new recorded matches from a
selected mailbox rule. A rule edit skips the affected cycle and establishes
a new baseline. A disabled or deleted rule ends the recurrence. Restart
recovery can finish a batch that already started. Webhooks remain deferred.

Type checking, scoped Biome, translation completeness, and the Chrome
build passed. Repository-wide Biome still reports 11 existing CSS
specificity warnings. Tests, browser acceptance runs, and CI/CD were skipped
at the user's request.

## Verification events in automation rules

OTP copies and fills emit separate events. Successful automatic copies
also record the code as used, which can suppress a pending OTP alert.
Fill rules can match the observed signup, login, or checkout form. The
form stays unknown when the page provides insufficient evidence.

Opening a current HTTPS verification link can trigger mailbox and address
rules and queue a site playbook review. The link must belong to a retained
message and an unambiguous pending signup on the same site. The mailbox
journal pins the inbox and message revisions and retains a digest of the
links. Account confirmation still follows the existing approval flow.

Type checking, formatting, scoped Biome, and the Chrome build passed.
Repository-wide Biome still reports 11 existing CSS specificity warnings.
Tests, browser acceptance runs, and CI/CD were skipped at the user's request.

## Inbox profile automation and scheduled Bin maintenance

Mailbox rules can set the nickname and pin state of the inbox that owns a
matching message. Receipt actions commit the change with the restart cursor.
Deferred actions commit it with the event acknowledgement. Preview shows
whether the inbox would change, and Activity can undo the changed fields
when the inbox and its recorded state still match.

Scheduled Bin cleanup requires explicit confirmation when saving the rule.
It scopes removal to the selected inbox and the time each message entered
the Bin. The global Bin retention period sets a minimum. Indefinite Bin
retention and missing deletion times leave the message eligible for manual
review only. Preview counts eligible messages at the next slot. The cleanup
acknowledgement commits with the local change. Imported rules stay disabled.

Type checking, formatting, scoped Biome, translation completeness, and the
Chrome build passed. Repository-wide Biome still reports 11 existing CSS
specificity warnings. Tests, browser acceptance runs, and CI/CD were skipped
at the user's request.

## Automation labels and the shared organization catalog

Mailbox rules can add or remove up to eight labels in a single action.
Existing one-label rules retain their behavior. Preview, receipt handling,
deferred processing, and application to retained mail use the same label
list. Exclusive groups, guarded undo, and configured expiry continue to apply.

Address and mailbox rules can set a colored inbox label independently of
the nickname, pin, and address tags. The label appears in the address list
and details. Activity can undo the local change while the recorded inbox
state still matches.

Message labels and address tags share one stored catalog. The upgrade keeps
existing assignments, resolved tag colors, and label metadata. A name used
as both a message label and an address tag keeps its existing appearance in
both places. Catalog edits preserve the other usage, and backups carry both
roles. Imported automation continues to require enabling after review.

Type checking, formatting, scoped Biome, translation completeness, and the
Chrome build passed. Repository-wide Biome still reports 11 existing CSS
specificity warnings. Tests and CI/CD were skipped at the user's request.

## Sender colors, label policies, and confirmed verification

Labels without a chosen color or group use the message sender's domain for
their color. Existing custom colors and group colors retain priority.
The label editor can switch to sender coloring and save descriptions and
explicit exclusions. An exclusion works in both directions and applies
to manual assignments, automation, and previews. Address rules can match
the text of a colored inbox label.

Mailbox rules can react to confirmed verification when a trusted fill or a
fresh signup link identified the exact retained message. The action event
commits with the existing confirmation. The queue rechecks the inbox and
message revisions, and stores neither the passcode nor the link URL.

Type checking, scoped Biome, translation completeness, and the Chrome
build passed. Repository-wide Biome still reports 11 existing CSS
specificity warnings. Tests and CI/CD were skipped at the user's request.

## Automation checklist follow-up

Receipt rules can start a chain without a match condition when a destination
is selected. Backups keep the chain, and the existing journal checks the
destination, rule revisions, and chain depth before running it.

Provider failure rules can match an observed HTTP status such as 401 or 429
and optionally notify when a new switch proposal is saved. Alerts honor
notification settings and automation quiet hours. A switch still requires
confirmation and changes the default provider for future address creation.

Signup rules can write an inbox note immediately and make an archive proposal
available on a later date. The date survives restart. The address list and
preview show when the proposal is available, and the confirmation handler
rejects an early or expired claim.

Address rules can use a trusted OTP fill to match the exact inbox and its
workspace status. The editor exposes OTP fill and verification-link events.
The account-change workflow still requires user attestation. Mailbox rules
show the recorded duration of the last completed or failed background action.

The catalog still has scope-specific condition models. Mailbox rules support
nested match conditions, while site and address rules use scope-specific
matches and per-action conditions. A provider operation without a recoverable
receipt still requires review. Webhook forwarding remains deferred.

Type checking, formatting, scoped Biome, translation completeness, locale
references, generated background locales, and the Chrome build passed.
Repository-wide Biome reports 11 existing CSS specificity warnings. The
recipe acceptance suite, browser runs, and CI/CD were deferred at the user's
request.

## Nested match conditions for site and address rules

Both rule editors support nested Match all, Match any, and Match none groups.
Site conditions refine the existing domain scope with domain patterns, exact
hosts, and root domains. Address groups combine address attributes, providers,
inbox metrics, and values supplied by the selected trigger. Groups combine
with any existing match criteria. Missing event values stay unknown so they
cannot satisfy a negative condition on their own.

Previews and live execution use the same matching logic, and backups retain
condition trees while keeping imported rules disabled. Condition changes
invalidate stale address review proposals and site archive schedules.
Approval and provider review requirements still apply. Webhooks remain
deferred.

Type checking, formatting, scoped Biome, localization checks, and the Chrome
build passed. Repository-wide Biome reports 11 existing CSS specificity
warnings. Tests, browser verification, and CI/CD were skipped as requested.

## Label automation preview details

The label rule dialog now shows the shared preview's sample outcomes,
action details, and skipped examples with their match explanations. This
helps users understand why a matching message will or will not be labeled.

Type checking, scoped formatting and Biome, locale key references, and the
Chrome build passed. Repository-wide Biome reports 11 existing CSS specificity
warnings. Tests, browser verification, and CI/CD were skipped as requested.

## Automation retry, run details, and undo

Queued work for a rule revision waits behind that revision's retry deadline.
Other rule revisions can keep running. Completed, skipped, exhausted, and
interrupted effects record their outcome in Activity. Local message and
cleanup effects record their outcome with the state change. An interrupted
external effect still requires review when its outcome cannot be established.

Mailbox, site, and address rules show recent matched events, completed and
failed actions, and the last recorded duration. Activity names the rule
when available and distinguishes an interrupted attempt, a failed commit,
and exhausted retries. These recent totals use the existing bounded run
history. Scheduled failure reports also include recent interrupted mailbox
effects.

Missing raw headers, attachment details, language, or timestamps remain
unknown in negative mailbox match groups. Reversible address runs can restore
an earlier encrypted note with their other changes. Undo validates the
recorded fields and target before applying any change. Approvals and provider
review requirements still apply. Webhooks remain deferred.

Type checking, formatting, scoped Biome, locale checks, and the Chrome
build passed. Repository-wide Biome reports 11 existing CSS specificity
warnings outside the automation changes. Tests, browser runs, and CI/CD
were skipped as requested.

## OTP alerts, sender-list import, and scheduled maintenance

An OTP-copy rule can dismiss the individual message notification after a
recorded copy. The queued action checks the inbox, message, and code
revision. Shared digest notifications remain separate.

The mailbox rule editor can import a JSON array of up to 50 sender
addresses or domains. It merges valid entries into the current draft.
The saved rule uses the imported entries, and later file edits require
another import.

An inbox can run archive and promotional cleanup on a schedule without a
message-matching condition. Archive and promotional ages are independent.
An unconditional promotional schedule takes precedence over the default
24-hour sweep for its inbox and honors the existing opt-in and sender
protections. Preview displays the eligible cleanup count.

Admitted deferred matches now commit with the journal, including matches
that leave existing state unchanged. Monthly zero-match batches and
age-based retirement read the corrected count. An explicitly scheduled
batch accepts a zero-minute initial delay. Confirmations and provider
reviews stay in place, and webhooks remain deferred.

Type checking, formatting, scoped Biome, localization and generated
background locale checks, the Chrome build, and the whitespace check
passed. Repository-wide Biome reports 11 existing CSS specificity
warnings. Tests, browser runs, and CI/CD were skipped as requested.

## Automation match explanations and local undo

Rule Preview shows passed conditions, failed conditions, and missing
evidence. It includes the conditions for guarded actions and keeps the
existing review and scheduling outcomes. Mailbox and address previews
can show up to five matching samples and three skipped samples. The
explanations show configured values and omit the observed message or
event values that were checked.

Site and address actions accept the same typed conditions as their rule
editors. Existing text conditions retain their meaning. Address action
conditions can use numeric and event data available for the selected
trigger.

Activity offers local undo when a mailbox or address run also queues an
effect, schedules more work, or changes execution controls. Undo still
validates the saved state and leaves those effects and approvals in
place. Activity identifies a completed partial undo as local changes
undone.

Type checking, scoped formatting and Biome, translation completeness,
locale key references, hardcoded English and background locale checks,
the Chrome build, and the whitespace check passed. Repository-wide
Biome reported 11 existing CSS specificity warnings. Tests, browser
runs, and CI/CD were skipped as requested. Webhooks remain deferred.

## Automation preview approval and changes

Address-rule preview names the action that requires approval, including the
selected provider for a switch. Workflow reviews retain their own action
label. Preview keeps the existing approval and execution policies.

The action list now offers expandable before-and-after details for message
location, read and star state, inbox profile, auto-renewal, and provider poll
timing. The site preview shows both the exact blocklist entry and whether the
effective block matches, so removing a subdomain entry under a blocked parent
does not suggest that autofill has been unblocked.

Type checking, scoped formatting and Biome, translation completeness, locale
references, hardcoded English, background locale verification, and the Chrome
build passed. Repository-wide Biome reports 11 existing CSS specificity
warnings. Tests, browser verification, and CI/CD were skipped as requested.

## Popup startup and mailbox layout

The toolbar popup loads the stored theme, contrast, and accent before
mounting. The address pill measures the complete address with the rendered
font before falling back to separate username and domain ellipses. Address
rows share the mailbox padding, and the selector uses one 8 px horizontal
inset. The mailbox aligns the star with the subject and preview rows and
starts the badge row at the avatar midpoint.

A favicon candidate must decode before it can end the guarded fallback
sequence. The sidebar utility grid follows the saved order left to right on
every row. Scrollable tabs use their label widths, keep descriptions in
tooltips, and expose a scrollbar
as a fallback for vertical wheel and keyboard input. The language menu pairs
native names with their translated names when the two differ.

The message reader shows adjacent message subjects in the navigation tips
and displays sender and dates on separate rows. New Bin entries record
manual, rule, or retention causes. Older entries with no cause display that
the reason is unavailable. The reader requires a confirmed provider deletion
timestamp to report provider removal. OTP matching rejects greetings such as
"Hi uat11," while retaining separately labelled verification codes.

Verification passed for 166 focused unit and component tests and seven
Chromium extension tests, including first-render theme, the selector gutters,
measured star and badge alignment at 360 px, and sidebar ordering in Arabic.
Type checking, scoped Biome,
localization, and the Chrome build passed. Repository-wide Biome reports 11
existing CSS specificity warnings. The request folder contained the written
alignment instructions and had no reference image for visual comparison.

### Popup startup and mailbox follow-up

The popup resolves the selected inbox's accent before rendering. The mailbox
keeps its selected status when scrolling past the status tabs into the label
filters. Bin cleanup gives records with missing deletion times a separate
retention grace period. The reader shows a local deletion date when the
record has a confirmed timestamp and cause. A corrupt cached favicon is
evicted and still honors the existing retry cooldown.

The browser suites respect the demo fixture server's configured port. The
default stays at 5173, and local runners can select another port when Windows
blocks that port. The obsolete archived-mail cleanup warning was removed
from the dictionaries because the rule editor already uses its replacement.
The native Firefox suite now measures the Autofill All control in viewport
coordinates before sending a trusted pointer click. Its seven checks passed.

Local verification passed the 29 audit gates, type checking, the three
extension builds, the docs build and link check, and the web demo build.
The full unit run recorded 4,634 passes and nine timing failures. The
isolated rerun passed 123 tests, including the nine failures and the
scrolling, Bin timestamp, and favicon regressions. The first-render accent passed at
360 px in Chromium, Firefox, and Safari WebKit. Safari WebKit also passed
the three engine smoke tests. All 33 standard demo browser checks passed,
as did all three offline OTP and magic-link checks. The broader native
Chromium and engine-preview matrices encountered timeouts on Windows and
were stopped to isolate failures. Verification used automated assertions.

### Windows browser verification

Engine previews reuse one browser process per worker and create a fresh context
for each scenario. The harness seeds storage in the extension background,
then opens the popup or side panel once and waits for the shell controls.
Tests that need custom Chromium launch flags still get a dedicated process.
The ordinary workspace fixture marks page guides as visited. The first-visit
guide scenario clears that history and checks that dismissal persists.
The browser context closes its pages as a group, avoiding an extra per-page
wait that timed out during Firefox teardown. The Activity performance tests
open the Activity route directly, and the narrow layout test waits for the
same label widths it already asserted while responsive fitting settles.
The custom Playwright contexts now set separate action and navigation
deadlines, so a missing control produces a locator error before the whole
scenario times out. Settings and identity tests open their documented views
directly. Split-pane navigation uses the sidebar's destination identifiers.
The Addresses sort test opens Filters before selecting an order. The Sites
search test clicks the filtered result without sending the app-wide Escape
shortcut that closes its view.
If a preview context stops responding during teardown, its worker retires the
browser and opens a fresh one for the next scenario.

The browser suites accept `E2E_SCREENSHOTS=off`. That mode retains the functional
and layout assertions and omits the documentation captures and pixel-only
geometry specs.

The saved-password regression seeds a credential encrypted by the extension and
uses one isolated clipboard across Saved Logins and Mailbox. It checks the
configured purge delay, verifies that the Mailbox countdown hides the value,
and confirms that disabling auto-clear removes the countdown. It passed in
native Chromium and all three engine previews.

The Windows runs and targeted resumptions accounted for all 1,576 scheduled
cases across native Chromium and Chromium, Firefox, and WebKit previews. The
latest result for each case totals 1,217 passed, 341 failed, and 18 skipped.
The final 90-case Firefox resume recorded zero context teardown timeouts.
Browser failures still include Activity action labels clipping in Spanish and
wide side-panel split-pane assertions. No image or video artifacts were created.
Type checking, the scoped formatter, Biome, the Chrome build, the targeted
harness and startup unit tests, and the 29 audit gates passed.

## Browser regression repair

Activity event actions wrap according to the space in their card. Long
translations stay readable at popup width. Closing Related Messages returns
keyboard focus to its saved-login row because the original trigger was in the
login details dialog that Related Messages replaced. The provider chooser
starts focus management when its controls mount and accepts Escape while its
initial viewport measurement is still pending.
The expanded app restores its selected view without refreshing an already
active inbox first. Saving an address automation rule snapshots its nested
conditions before storage so native Chromium preserves the child arrays.

Browser tests now read persisted messages through the mailbox record reader,
seed encrypted credentials through the extension, and use current sidebar,
address action, and verification controls. Protected ZIP checks distinguish the
empty, public key-derivation marker from the encrypted files. WebMCP uses an
explicit grant scoped to the test inbox and an intercepted local fixture page.
The rendered accessibility inventory uses protocol inspection in Chromium and
Playwright accessibility snapshots in Firefox and WebKit.
The dialog layout regression enters Organize and Automation through the wide
sidebar and checks that Escape returns from an editor to the same manager.
The open-shadow signup regression keeps the native Chromium deadline and
checks whether the idle probe actually fired in browser previews, where
extension messages travel through the test harness.
The undo-guard scan reads local files synchronously to avoid one asynchronous
read per file on Windows. The live-tree unit test hit its 15-second deadline
with the browser suites running. With the same suites active, the revised scan
finished in 6.5 seconds and passed the same baseline assertions.

The native test fixture can use the full bundled Chromium in headless mode
with `E2E_NATIVE_HEADLESS=1`. The headed run hit a 150-second teardown timeout.
The headless smoke run exercised the extension's real service worker.
The Chromium preview replay passed the eight-language Activity layout case,
all compact gutter cases, address action previews and protected ZIP restore.
Verification uses `E2E_SCREENSHOTS=off` for all browser lanes.
The first complete replay covered 1,576 scheduled cases across all four lanes
and reported 1,461 passed, 97 failed, and 18 skipped. The browser evidence
directories contained no image or video captures.

The second complete run reported 1,528 passed, 30 failed, and 18 skipped.
Every failure passed its subsequent replay. The latest results across the
same 1,576 cases are 1,558 passed, zero failed, and 18 skipped. The last
mailbox and Settings changes passed in all four lanes. Three mailbox
transaction tests allow 15 seconds for storage writes and record hashing
after intermittent Windows timeouts. The default `bun run test` command
passed all 4,642 unit and component tests in 82.5 seconds. Type checking,
scoped formatting, Biome, all three browser builds and their freshness checks,
and the 29 audit gates passed.

## First-attempt browser verification

The previous full matrix recorded six native Chromium, eight Firefox preview,
and sixteen WebKit preview failures. The native results included a short-list
fixture that still overflowed after collapse, a provider poll clearing the
injected health error, and strict locators finding both Settings instances
during expansion. Several Firefox and WebKit cases hit setup and navigation
deadlines close together while four suites shared the host. Other failures
involved transient toasts, focus handoff, or preview tab navigation.

The engine previews request production build assets directly from the local
fixture server. The adapter continues to supply extension APIs and the tests
can still block individual imports. The mailbox storage regression stages
records with the production writer and pauses provider polling for that inbox.
Menu tests wait for the controls' expanded state, and the demo mail test records
the toast when it appears so its normal expiry cannot invalidate the check.
The gutter cases measure the named dialog after its controls are ready, including
the command palette's focus handoff. Firefox samples the settled dialog in one
DOM evaluation. The backup audit permits the loopback fixture host while keeping
other hosts blocked.

The scheduled-address editor leaves its fields disabled until the pending
batch loads. The earlier editor allowed entries that the saved defaults could
overwrite. A component test holds the storage read open and checks that the
controls enable with the loaded count. The schedule and cancel browser scenario
still checks the stored count and cleans up the scheduled batch.

Follow-up runs found timing gaps in the browser assertions. The floating
navigation check waits for loaded fonts and the selected destination at 360px.
The OTP corpus uses the reader's keyboard Back action and waits for the reader
to close between messages. The create-address dialog measurements target that
dialog's own surface, and the button style check waits for the control to render.
The export recovery component test waits for the retry button and the success
state so a delayed progress update cannot make a successful retry fail the test.
The storage test uses the offline provider and holds the browser's mailbox lock
while staging and publishing its manifest. It checks the saved message directly
after a reload before checking the list. The split-pane tab test closes each
tab by keyboard and verifies its removal before moving to the next one. It
uses the offline provider so a failed live refresh cannot obscure Select All.
The workspace rule test waits for the mailbox before opening Organize from the
sidebar.

The two OTP journal scenarios use the existing mailbox transaction deadline
after timing out during the full Windows run. They passed in isolation, and
the subsequent full unit and component run passed all 4,644 tests in 106.4
seconds. Type checking, scoped formatting, Biome, and the three build and
freshness checks passed.

The earlier concurrent runs took 63.6 minutes for Chromium preview and 112.2
minutes for WebKit. The new full passes took 22.9 and 42.2 minutes respectively.
Those elapsed times reflect both the fixture transport change and fewer browser
suites sharing the host.

The four full reports contained 1,558 passes and 18 expected skips, with zero
failures or retries. Native Chromium passed 392, Chromium preview passed 390,
Firefox preview passed 388, and Safari WebKit preview passed 388. The native
and Firefox reruns took 40.8 and 61.7 minutes. Later test-only changes were also
checked in Chromium and WebKit previews. All 29 audit gates passed. Browser
checks used DOM and storage evidence with screenshots disabled.

## Repository mirrors

GitHub can fan out `main` and tags to GitLab and Codeberg. Each mirror can
return approved branch changes and ordinary tags with the same Git runner.
Return jobs default to off. Review mode uses a separate GitHub import branch,
and reverse release tags require a maintainer. The runner checks exact refs and
annotated tag objects, skips matching revisions, and reports divergent history
without rewriting it. See the repository mirroring plan for the rollout steps.

Six local bare-repository tests passed. Actionlint checked the GitHub workflow,
and all three workflows passed YAML and shell syntax checks. Type checking,
scoped formatting, Biome, the Chrome build and freshness check, and all 29
audit gates passed. Hosted runner access, authentication, and branch and tag
rules still need verification during rollout.

## Settings auto-archive after OTP copy

Auto-archive starts off. The first eligible verification code copy in the
extension shows a strip with explicit enable and keep-off choices. The opt-in
affects subsequent copies. Previously stored values that could have come from
the old default require a fresh choice. The Settings toggle and the strip
share one write lock so a stale prompt cannot override a newer Settings change.

Three consent unit tests and seven browser regressions per engine passed in
native Chromium, Firefox preview, and Safari WebKit preview. Browser verification
used zero retries and screenshots disabled. Type checking, scoped formatting,
Biome, all three builds and freshness checks, locale checks, and all 29 audit
gates passed.

## Mailbox retention, reader stability, and compact layout

Mail remains available according to the configured retention action and age.
Ingestion, mailbox archiving, and periodic hygiene no longer discard stored
messages to hit fixed counts or a soft size target. At quota, ingestion can
omit derived display data, apply configured retention, and report a failed
write while preserving the last committed mailbox.

Message tabs ignore transient mail projections on startup and focus. Late
restoration respects navigation after the original handoff. Address actions
fit before their first frame, and message avatars center on the sender, subject,
and preview. The language picker preserves both spaces around its separator.

Email links exclude stylesheets and other markup assets. Direct favicon
requests require an existing host grant and can fall through to the existing
icon proxy. OTP classification rejects data quantities and greeting names
while accepting independently labelled codes.

The supplied EML was reproduced locally. Its stylesheet and greeting are
covered by reduced regression fixtures. The full unit suite passed 4,613
tests. Twelve browser regressions passed in each of native Chromium, Firefox
preview, and Safari WebKit preview with zero retries and screenshots disabled.
Type checking, scoped formatting, Biome, all three builds and freshness checks,
and all 29 audit gates passed. The retention change protects future writes and
cleanup. Earlier evictions can only be recovered from another saved copy.

## Workspace header

The full-width header appears with the expanded sidebar or collapsed rail.
It brings together the logo, mailbox search and filters, language, theme,
and notifications. Searching keeps the sidebar visible. The bell opens a
panel with the Receive notifications switch and the current inbox's snooze
controls. Compact surfaces keep their existing header and omit the bell.

Verified with 23 focused unit tests and 13 browser checks each in native
Chromium, Firefox preview, and Safari WebKit preview. Browser checks used
zero retries and screenshots disabled. Type checking, scoped formatting,
Biome, translation completeness, all three builds and freshness checks,
and all 29 audit gates passed.

## Sharded PR browser validation

PR validation builds Chrome, Firefox, and Safari once each in parallel,
down from nine builds across the workflow. Browser tests reuse the build
artifacts from the same run. Native Chromium and each of the three engine
previews run four shards with separate reports. The native Firefox and
WebKit smoke jobs reuse the artifacts as well. The existing required
validation check still requires the audit, type checking, Bun tests, and
successful navigation and freshness checks for the browser builds.

Actionlint, type checking, scoped formatting, the change-note check, 22
focused Bun tests, and all three local builds with navigation and freshness
checks passed. Playwright discovery matched all 404 scenarios in each of
the four sharded suites without duplication. The Firefox runner rejected a
missing artifact and used a present fixture without rebuilding. A
Chromium startup smoke against a copy of the build passed on a second
separate run after the first timed out. Biome passed with the existing
`.bunext` cache excluded. The GitHub-hosted run and elapsed-time savings
remain unverified.

## Earlier browser feedback and focused local verification

The PR audit, type check, unit tests, and build matrix now run independently.
Browser jobs can start once the build artifacts are available. The required
`PR Validation / validate` result still requires all four prerequisites.
The same native and preview browser suites still run, including mirror Chrome.
Agents can use `bun run verify:changed` during edits to check touched files and
focused tests before the full verification.

Actionlint and the local required-check probe passed, including failure,
skip, and cancellation for each prerequisite. Type checking, scoped
formatting, 27 focused unit tests, and all three builds with navigation and
freshness checks passed. The new command also passed 12 clipboard unit
tests and five native Chromium checks. Biome passed with the existing
`.bunext` cache excluded. Hosted job scheduling and time savings remain
unverified.

## Demo deployment validation and docs preview screenshots

Automatic web-demo runs reuse the PR or main-push validation of the same
revision. Manual runs still audit and type-check before building. All paths
retain demo browser tests, offline mail verification, and artifact checks
before deployment.

Docs previews use checked-in screenshots for ordinary documentation changes.
Only screenshot-spec changes or a manual screenshot refresh run Chromium
capture. Unrelated PRs skip the preview build, and closing a PR still cleans
up its preview. Production docs deployments continue to capture fresh images.

Actionlint passed on the changed workflows, and a local Git probe verified
preview routing for code, docs, screenshot, and manual runs. The docs preview
passed link validation for nine pages and included all 38 checked-in images.
Type checking, the Chrome build, 33 focused tests, Playwright discovery, and
the offline OTP and magic-link tests in Chromium, Firefox, and WebKit passed.
Biome passed with the existing `.bunext` cache excluded. Hosted deployment
and timing were not exercised.

## Production docs custom domain

The docs deployment package now writes `CNAME` at the root of the
`gh-pages` publishing folder to carry `docs.unarchive.tech`. The docs
workflow uses the packaged file instead of the unsupported deployment
action input. The site slug, redirects, and pre-deployment checks stay
in place.

Repository-wide Actionlint, type checking, the Chrome build, nine-page docs
link validation, and five focused tests passed. The local publishing folder
had the exact domain in its root `CNAME`, a `.nojekyll` file, and working
redirect targets for the root and legacy paths. Biome passed with the
existing `.bunext` cache excluded. No live deployment was run.

## Localized listings, mailbox, and address refinements

Localized the header descriptors and extension display name in all eight languages.
The listing checks now verify the Firefox, Edge, and Safari artifacts alongside Chrome.
The App Store metadata uses the 1Click name with a localized subtitle, description,
and search keywords. Store dashboards and artwork were outside this change. Existing
360 × 600 artwork still triggers Edge upload and Firefox sizing warnings.

The navigation shows a single overflow destination directly. Mailbox puts the Extended,
retention cleanup, and OTP auto-archive suggestions into the existing strip. The OTP
offer remains pending across reopening until the user makes a choice. The message body owns
the vertical scroll region between the fixed header and toolbar, and existing labels
can be selected only once. Address rows share the mailbox spacing, provider tabs
require at least two sources, and empty states show relevant renewal and creation actions.

Type checking, scoped formatting, the full Biome check, all 29 local audit gates,
translation and listing validation, all three browser builds, and 88 focused unit tests
passed. The audit skipped the remote branch protection lookup because the repository
has no configured GitHub remote.

Ten Chromium extension scenarios and eleven scenarios each in the Firefox and Safari
WebKit previews passed across the runs. The checks covered the 360 px popup, wide
tables in the side panel, and left-to-right and right-to-left split panes. Chromium
OTP and retention checks passed serially after a disk-space interruption. The split-pane
check now waits for every opened tab and passed in both preview engines. Screenshots
were disabled.

## Floating Mailbox controls

The Mailbox now groups Search, Filter, Layout, and a notification bell in a floating
row above the notification dock. The bell hides or reveals the entire dock and keeps
the existing saved collapse preference and selected tab. The first-use dock starts
closed, with a dot on the bell when a strip is available. Search opens the existing
mailbox search view. The workspace header still provides its shared controls, and its
notification button continues to manage notification preferences.

Type checking, Biome, all 29 local audit gates, and the Chrome, Firefox, and Safari
builds passed. Focused tests passed in native Chromium and the Firefox and WebKit
previews. They covered 360 px popup and side-panel geometry, the full app, RTL,
keyboard navigation, search, menu placement, and the saved visibility preference.
The layout-location and search-scope assertions were updated and passed on replay.
Screenshots were disabled.

## Focused verification and browser timing

Changed-file verification now follows literal imports transitively to find unit tests
whose names differ from their dependencies, and prints why they were selected. It
retains the full isolated suite for shared, deleted, unmatched, and broad inputs.
Dynamic or otherwise non-literal imports are outside the graph, so focused selection
still needs the related regression checks chosen by the developer.

Chrome and engine-preview shards print their slowest files and publish per-attempt
timings. In one local Chromium sample, a single passing attempt took 3.6 seconds
within a 23.9-second run. No comparable pre-change timing or full CI duration has
been measured, so a pipeline speedup is not yet established.

## Browser shard planning

The PR workflow builds one shared four-shard plan for native Chrome and each
preview engine. It uses successful first-attempt timing history when available,
falls back to test counts for new files, and assigns complete files once per
project. Complete successful runs save timing history for later cache restores.
Cache availability follows GitHub Actions branch scoping, so a fresh branch can
start without a prior timing history. Whole files retain their existing test order.

Fourteen focused planner, fixture, and workflow tests passed. A local discovery
planned 89 files per project, and a second discovery read one historical attempt.
Actionlint, type checking, scoped formatting, Biome, and the Chrome build passed.
The planned native Chromium and Firefox preview smoke files were run separately.
Full CI timing and shard wall-clock improvement have not been measured. The preview
fixture already reuses one browser per worker with isolated contexts. Native Chrome
still starts a separate persistent profile per test to retain extension isolation,
so this change does not reduce native browser launches.

Fourteen focused unit and workflow tests, type checking, scoped formatting, the
repository-wide Biome check, Actionlint, and the Chrome build passed. One native
Chromium and one Firefox preview scenario each generated a timing report. CI itself
and the complete browser suites were not run for this tooling change.

## Inactive address renewal guidance

The Live empty state counts only inactive addresses with provider renewal support
and the token required for renewal. Eligible rows expose a direct Renew action
in their action menu using the existing bulk-renewal path. Provider availability
and the success of an individual renewal still depend on the mail service.

Type checking, read-only formatting, Biome, translation completeness, and 19
related unit tests passed. The browser regression was added but could not run:
Chromium failed during startup in the local environment. A build was not run
because it would replace the shared extension output in this side conversation.

## Address recovery guidance

Inactive address action rows explain a known unsupported provider or missing token
using existing translated messages. An address search with no
matches offers a clear-filters action. The explanation is keyboard focusable.
Scoped Biome, locale-reference checks, and 19 related unit tests passed. The new
browser assertions were listed but not run because local Chromium failed startup.
Repository-wide checks encountered concurrent mailbox changes in progress; no
build was run so the shared extension output remains untouched.

## Native Chromium test concurrency

The shard runner accepts E2E_NATIVE_WORKERS for two reviewed native browser test
files. Each case still uses its own persistent Chromium profile. Tests within
one file retain their existing order. The runner rejects parallel execution when
an unreviewed file is in the plan, because some browser tests use the system
clipboard. The CI default remains one worker while broader resource isolation is
unverified. This overlaps browser startup rather than reducing the launch count.

A local six-test comparison across the reviewed files took 59.0 seconds with one
worker and 49.4 seconds with two workers. These are single samples on this machine,
not CI-wide measurements. A separate six-test fully parallel experiment measured
53.6 versus 32.5 seconds, but the shipped runner keeps file-level ordering.

Type checking, scoped formatting, Biome, the Chrome build, Actionlint, and 15
focused unit and workflow tests passed. Eight native Chromium cases passed with
two workers against a stable copy of the extension build. One earlier run overlapped
a rebuild and failed while starting a browser. The full browser suites and CI were
not run. Clipboard isolation for unreviewed files remains future work.

## Native Chromium clipboard isolation

Native CI workers use separate Xvfb displays and fresh extension profiles so
that concurrent Chromium processes do not share the X11 clipboard. Parallel
native shards require headed Linux and explicit clipboard isolation. The CI job
runs a real two-display clipboard regression before the parallel suite. Other
platforms retain the reviewed-file restriction for multiple native workers.

The Windows native OTP clipboard cases and focused worker/display tests passed.
The Linux two-display case could not run locally because Ubuntu lacks Chromium
and its X11 display tools. The regression remains a CI preflight, and a full CI
run is required to establish cross-display behavior and parallel performance.
No pipeline speedup is claimed without that run.

Type checking, scoped formatting, Biome, Actionlint, the Chrome build, and 16
focused unit tests passed. Both native Windows OTP clipboard cases passed. The
Linux-only isolation scenario was discovered but skipped on Windows.

### Activity test navigation and Firefox screenshot controls

The Activity browser regression now identifies the saved-logins search by its
accessible name, so the mailbox search in a wide split view cannot be mistaken
for the navigation destination. Native Firefox browser checks honor
`E2E_SCREENSHOTS=off` on both successful and failing paths, while keeping their
functional assertions and JSON coverage evidence.

The Activity navigation and two-display clipboard regressions passed in Linux
Chromium. Linux type checking and all three extension builds passed. Native
Firefox passed six checks and failed automation preview because an overlay
obscured a control; screenshot capture was disabled. Full browser and unit runs
also reported failures; consult the verification report for their results.
Linux audit remains blocked by the unavailable pinned Bun 1.4.6 release and an
unrelated existing formatting issue. Browser timings from this environment are
not a historical pipeline comparison.

A focused Linux Chromium run of eight scenarios took 59.4 seconds with one
worker and 29.9 seconds with two, with all eight passing in each run. The
one-worker run followed a Linux restart; this is not a controlled full-pipeline
or historical before/after measurement.

The completed no-screenshot Linux runs used four local shards per browser:
native Chromium 399 passed / 9 failed / 2 skipped in 919 seconds; Chromium
preview 400 / 5 / 5 in 1,242 seconds; Firefox preview 399 / 4 / 7 in 1,593
seconds; and WebKit preview 394 / 9 / 7 in 1,234 seconds. WebKit smoke passed
three tests. Native Firefox passed six checks and failed one. These timings are
local sequential suite measurements, not a hosted CI before/after comparison.

### Browser CI distribution

The automation action browser scenarios are split into four independent files
so the timing planner can distribute their existing cases across shards. Chrome,
Firefox and Safari builds now unblock their own browser lanes independently;
the required validation job still requires all three builds.

The original file accounted for 294 seconds of summed test time in the prior
local native Chromium run. An equivalent after-change hosted CI measurement is
not available yet, so no end-to-end speedup is claimed. Playwright discovery,
shard-planner and workflow dependency tests, type checking and Actionlint were
run; the Windows browser attempt could not start its extension context. The
repository-wide Biome check encountered existing unsupported profile reparse
points. Scoped formatting was used to preserve unrelated working-tree changes.

### Ignore generated browser-profile sockets in Biome

Biome prunes the already gitignored WXT output directory before traversing
browser-profile socket links, avoiding Windows reparse-point errors without
excluding additional tracked source. The shared source-file regression confirms
that such profiles remain ignored. The Windows browser cache requires the
Playwright-managed Chromium revision and the sandbox may restrict its startup.

Type checking and the source-file tests passed. Repository-wide Biome progressed
past the reparse points but still reported unrelated existing formatting issues.

### Linux test regressions and dialog focus

The dialog focus trap explicitly advances among visible controls, including
buttons skipped by Safari's native Tab sequence. Added a unit regression and
verified the nested color picker in WebKit. Updated browser and unit test
fixtures to account for the current header, responsive spacing, mocked storage
APIs and Linux Bun matcher behavior. Native Firefox's automation preview waits
until the rule control is unobscured; its seven checks pass without screenshots.

The full Linux unit suite passed 4,703 tests before the focus-trap change;
focused focus-trap and browser regressions passed afterward. A complete browser
rerun after all changes and the outstanding WebKit autofill case remain to be
verified.

Follow-up verification: native Firefox now passes all seven checks with
screenshots disabled. Focused Chromium, Firefox and WebKit preview replays passed
for the updated sharing, language, address-selector and navbar assertions;
the WebKit keyboard focus and in-field autofill regressions also passed. The
previous full Linux unit run passed 4,703 tests; final broad checks are pending.

The 30 split Chromium scenarios passed on Windows in 9.1 minutes with one
worker. Summed per-file test times were 20.2, 58.8, 64.9 and 23.1 seconds.
This is a different platform and workload from the earlier Linux run, so those
numbers do not establish a before/after CI speedup. Chromium 1255 was installed
in the project browser cache; Playwright removed obsolete cached browser
revisions during its first installation attempt.
