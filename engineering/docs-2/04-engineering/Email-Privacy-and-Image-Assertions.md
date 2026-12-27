# Email privacy, image and HTML assertion boundaries

This continuation maps **114 existing test bodies**: 45 sanitizer, 40 favicon utility, 1 favicon transport, 4 MIME normalization, 4 mounted FaviconImage, 14 HTML scanner, 5 navigation icon variant, and 1 browser email-image capture. All eight files were read completely. Application algorithms remain owned by [security](../03-architecture/Security-Specification.md), [mail presentation](../03-architecture/Mail-Presentation-and-Print.md), [favicon/avatar behavior](../02-interface/Favicon-and-Avatar-Behavior.md) and [design](../02-interface/Design-System.md). Named current CSS, MIME, tier and component declarations were corroborated. **No test, browser capture, network request or application build was executed.**

## IMAGEASSERT-001 — Sanitizer initialization and HTML regression cases

`tests/unit/utils/sanitize-html.test.ts` mocks extension storage with a mutable object and a no-op change-listener registration. The file imports the sanitizer, tests its pre-initialization fallback, then calls `initSanitize` in a test before the initialized cases. Later groups reuse module initialization; the file does not create a fresh sanitizer instance for each body. It restores module mocks after all tests.

The pre-initialization fixture expects tags stripped, visible Hello/World retained, and script/style bodies and remote resource text removed. `escapeHtmlText` checks escaping brackets, ampersand and double quotes in one hostile string. Initialized HTML assertions cover ordinary paragraph/strong retention and script removal; default image removal; document-level stylesheet/link/wrapper removal; overlay-style property removal while retaining color/content; default class/id removal; and forced `noopener noreferrer` plus `_blank` on a normal link. They compare returned strings, rather than mounting every payload into a browser.

Four proxy-image bodies cover Guerrilla Mail absolute and relative proxy URLs, encoded versus raw ampersands, refusal of quote/tag breakouts, refusal of entity-hidden quote breakouts in mixed encoded HTML, and a safe query string serialized with `&amp;`. Rejected breakout assertions check absence of event handlers and the count of `<img>` tags; they do not assert every original unsafe URL attribute is removed. Mixed raw/entity tags decode once; double-encoded tag text stays text. Safe inline styles survive by default while style blocks do not. Opted-in style blocks retain a normalized responsive media rule.

## IMAGEASSERT-002 — CSS resource and layout coverage

The inline privacy fixture combines `image-set` with a quoted remote string, ordinary `url`, and escaped CSS identifier `u\\72 l`; all remote-origin text must disappear while color, padding and margin survive. The block fixture covers `image-set`, `-webkit-image-set` and `cross-fade` with nested URL; safe declarations remain. A separate legacy table `background` attribute fixture must remove both attribute and origin.

The current implementation corroborated beside these assertions uses the CSS parser/token tree, decodes identifiers, normalizes supported vendor prefixes, and rejects URL nodes and named functions `url`, `image-set`, `cross-fade`, `image`, `src` and `expression`. It also rejects custom property declarations, behavior and forbidden overlay properties. These are actual source rules; the test's three image forms are not an exhaustive corpus for every CSS grammar/function/prefix or parser recovery case.

Style-block tests further cover removal of import/font-face/keyframes, URL declarations, overlay-only empty rules, :host/:root selectors and custom definitions; preservation of safe ordinary rules, important layout declarations, media/supports nesting and comment removal; expression/behavior removal; empty results; and dark-mode normalization inside an ordinary and a media rule. The `var(--local)` expectation is an exact retained-string assertion, not a proof of every inherited custom-property/fallback scenario.

Dark-mode HTML cases check white/light fills become transparent; dark text becomes inherit; named/rgb forms; preservation of a selected dark fill/light text; removal of selected bgcolor/font-color attributes; neutralization of a leading shorthand color while retaining layout; and no normalization by default. There is no exhaustive color-space/alpha/contrast or visual readability assertion here.

Three style-breakout tests require escaped `</style` text, including uppercase input, exactly one emitted real closing tag, and retained ordinary CSS. They inspect serialization, not browser parsing of every malformed close tag. Two plain-text tests exclude script/style body text while preserving surrounding visible words.

## IMAGEASSERT-003 — Optional frame/form boundaries

The final sanitizer group explicitly enables iframe/object/form settings through the real settings saver against mocked storage, runs its assertion, and restores defaults in `finally`. It checks a rendered form has no action/formaction/method/name/value and no attacker origin; and iframe srcdoc/data/javascript payloads lose their script-bearing text while an iframe element survives.

The CSP body reads **source text** from `wxt.config.ts` and checks presence of `content_security_policy`, `default-src 'self'`, `object-src 'none'` and `script-src 'self'`. It does not parse the effective manifest, disallow a later override such as another frame directive, attempt a remote iframe/object load, or verify browser CSP enforcement. Its title/comment claiming blocked remote frame loads is therefore stronger than its assertion evidence. The actual extension policy is specified separately; neither that source setting nor this body is a new native verification result.

## IMAGEASSERT-004 — Browser capture: exact experiment and limits

`tests/e2e/email-image-privacy.e2e.ts` uses the Chromium extension fixture's context but navigates a new ordinary page to a routed `https://mail-capture.test/message`. The route returns a minimal HTML document. An `https://evil.example/**` route records requests and aborts them before external delivery. An unsanitized `<img>` control is inserted first; the test waits for its request and polls the capture list to prove that origin's resource interception works. It then empties the list.

The sanitizer is initialized and called in the **test process**, not through the installed extension's message reader. The returned markup is asserted free of `evil.example`, then assigned to a new open shadow root in the page. Payloads cover inline URL, inline quoted image-set, two CSS block forms and a legacy background attribute. After a fixed **750 ms** wait, the capture list must be empty.

The block selectors `.block-url` and `.block-image-set` have no matching elements in the supplied markup. The string-removal assertion still tests removal, but those two CSS rules do not independently demonstrate that a matching browser element would otherwise load each image. The single `<img>` control proves interception for that control, not all attack forms. The negative result is limited to the routed origin, selected payloads, timing window and browser project. It does not cover every origin, deferred interaction, real received mail, installed sanitizer bundle, Firefox/Safari or all external load vectors. No screenshot/pixel assertion is present. This experiment was **not run** during this review.

## IMAGEASSERT-005 — Favicon utility and MIME assertions

`tests/unit/utils/favicon.test.ts` registers in-memory storage before a dynamic import, makes background sends return failure, and resets both storage and the module's memory mirror before each body. Its 40 cases are:

| Group                   | Bodies | Exact coverage                                                                                                                                       |
| ----------------------- | -----: | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email domain            |      5 | Normal/subdomain/display-name uppercase normalization, absent @, empty local part                                                                    |
| Registrable root        |     12 | Ordinary/deep/dashed domains and selected co.uk/com.br/co.jp/com.au/gov.uk cases                                                                     |
| Stripped domain         |      3 | First hyphen-prefix removal, no-hyphen identity, multiple hyphens                                                                                    |
| URL builders            |      5 | Direct favicon/empty input; Google origin/default 32/custom 64 size; whole query-value encoding                                                      |
| Stored cache/statistics |      6 | Empty/absent/error cache; parsed stored entry; empty size 2; three-entry count and positive size                                                     |
| Constants               |      2 | 24-hour duration and 64-lowercase-hex default hash shape                                                                                             |
| Memory mirror           |      7 | Cold/warm lookup, retaining stale entry, rejecting legacy remote URLs, WebP-only entry, write coherence, domain clear, preference/absence resolution |

The root-domain fixtures do not establish a complete public suffix list. Hash **shape** is not equality to an independently fetched default image. The write-coherence body awaits the cache write and then peeks; it does not assert visibility before promise settlement. The stale hydration test checks retained data, not refresh scheduling. The statistics test only requires positive size for populated entries; no Unicode byte-accuracy assertion is present. Storage change listeners do nothing, so cross-context coherence is not exercised. There are no provider permissions, DNS/redirect guard, size deadline, retry/fallback ordering, cache-cap eviction, conversion, quota-denial, failure backoff or real image decode assertions in this file.

The one transport test in `favicon-background-fetch.test.ts` expects exactly `{type:'fetchFavicon', url}` and a returned PNG data URL from a successful fake response. Its decoded bytes are the word “favicon”, not an image decode proof; it never runs the background handler or its URL guard. Four `favicon-content-type.test.ts` bodies check selected image MIME pass-through, parameter/case/whitespace normalization, nonimage fallback and null/empty fallback. The normalizer's actual rule accepts any trimmed lowercased prefix `image/`; it is not a byte sniffer or strict known-image MIME allowlist.

## IMAGEASSERT-006 — Mounted image and navigation glyph limits

Four `favicon-image.test.ts` cases use the shared compiled Svelte harness and the same module instance as the component: warm data image yields `<img>` without a span/opacity-zero class; cold cache yields a letter span; a cache write allows a **new second component** to render the image; disabled mode renders only a span. They do not demonstrate that the first already-mounted component changes after the write, nor browser paint timing or a decoded image. The short PNG fixture need not be a fully renderable PNG to satisfy these DOM attribute assertions. `cleanupDom` is called between bodies without an explicit unmount in this file.

All four bodies pass numeric `size: 32`, while the current component contract accepts an AvatarTier and `avatarPx` indexes a tier table with no numeric fallback. The harness's untyped property object can therefore bypass the production prop type. These cases do not validate correct dimensions, despite being useful for image/fallback presence; the numeric fixture must not become the reconstructed public API. Application code is not changed in this documentation task.

Five `icon-variants.test.ts` bodies loop current nav keys: require each pair exists, compare only the **first path's textual d attribute**, expect moreHoriz equal and others different, require filled text length no longer than outline, test unknown/unpaired null fallback, and check one SVG shell's class/viewBox/currentColor. Different path text and shorter character length do not prove common upstream snapshot, paired geometry, identical bounds, correct filled/outline appearance or visible ink. No independent upstream asset or raster comparison occurs in these bodies.

## IMAGEASSERT-007 — HTML scanner and test support helpers

Fourteen `html-scan.test.ts` bodies cover eight anchor cases (exact exclusive span, quoted/unquoted href, no href, quoted `>` before href, entity preservation, closed-order/unterminated tail, empty/500 malformed anchors, consumed nested span); three strip-anchor cases (one-space replacement, identity, unterminated preservation); one tag-end case (quoted `>`, comment end and missing end); and two strip-tag cases. The latter compare both replacements against the historical regex over 15 finite strings, then time one 200,000-`<` input under one second while preserving it. That timing case is not an asymptotic proof or a browser parser equivalence corpus. Entity decoding remains the caller's separate responsibility.

Two complete test support helpers were also reviewed. `tests/unit/helpers/project-root.ts` ascends from its own directory for at most **12 checked directories**, accepts the first `wxt.config.ts` existence anchor, stops at filesystem root and otherwise throws. It does not identify a Git root or parse/validate that config. `tests/unit/harness/repo-scan-timeout.ts` exports **5,000 ms** nominal Bun default, **15,000 ms** repository scan and **30,000 ms** subprocess/two-pass budgets. Historical performance measurements/comments are not current benchmarks; 15 seconds is not four to five times the comment's quoted 10.4-second worst case. These constants only affect consumers that pass them to a runner.

## IMAGEASSERT-008 — Acceptance

| Test ID            | Requirement     | Preconditions and steps                                       | Expected result and boundary                                                                   |
| ------------------ | --------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| AC-IMAGEASSERT-001 | IMAGEASSERT-001 | Read fallback and initialized sanitizer tests                 | Shared initialization/order and mocked storage explicit                                        |
| AC-IMAGEASSERT-002 | IMAGEASSERT-001 | Proxy URLs and encoded breakouts                              | Preserve stated serialization/element-count checks; no universal URL rejection claim           |
| AC-IMAGEASSERT-003 | IMAGEASSERT-001 | Default HTML/image/link/class behavior                        | Returned-string assertions distinguished from mounted browser execution                        |
| AC-IMAGEASSERT-004 | IMAGEASSERT-002 | URL/image-set/escaped identifier/legacy background            | Origin text removed; safe declarations retained for finite fixtures                            |
| AC-IMAGEASSERT-005 | IMAGEASSERT-002 | Resource functions, overlay properties and custom definitions | Parser-based source rules separated from narrower fixture corpus                               |
| AC-IMAGEASSERT-006 | IMAGEASSERT-002 | Media/supports/dark-mode/empty CSS                            | Exact retained and removed declaration behavior represented                                    |
| AC-IMAGEASSERT-007 | IMAGEASSERT-002 | Style close-tag breakout variants                             | Serialized escape/one real closing tag; no universal parser proof                              |
| AC-IMAGEASSERT-008 | IMAGEASSERT-003 | Opt-in form/iframe settings                                   | Test restores defaults in finally; destination/script vectors removed in selected cases        |
| AC-IMAGEASSERT-009 | IMAGEASSERT-003 | CSP source-string assertions                                  | Do not label effective frame policy/browser enforcement verified                               |
| AC-IMAGEASSERT-010 | IMAGEASSERT-004 | Positive capture control then sanitized payloads              | Abort control, reset list, ordinary page/open shadow, 750 ms negative window                   |
| AC-IMAGEASSERT-011 | IMAGEASSERT-004 | Block rules without matching elements                         | String removal asserted; independent CSS resource activation unproven                          |
| AC-IMAGEASSERT-012 | IMAGEASSERT-004 | Compare native mail reader and browser projects               | Test-process sanitizer/single routed origin is not all-browser extension verification          |
| AC-IMAGEASSERT-013 | IMAGEASSERT-005 | Reconcile all 40 favicon utility bodies                       | Seven exact groups and their finite inputs mapped                                              |
| AC-IMAGEASSERT-014 | IMAGEASSERT-005 | Awaited mirror write, stale hydration and no-op listener      | No pre-settlement, refresh or cross-context guarantee inferred                                 |
| AC-IMAGEASSERT-015 | IMAGEASSERT-005 | Background transport success fixture                          | One message/data URL only; fake bytes do not prove guard/decode                                |
| AC-IMAGEASSERT-016 | IMAGEASSERT-005 | MIME normalization fixtures and source                        | Prefix normalization not binary validation or known-type allowlist                             |
| AC-IMAGEASSERT-017 | IMAGEASSERT-006 | Warm/cold/disabled and second mount                           | DOM presence checks, not first-component reactivity/paint proof                                |
| AC-IMAGEASSERT-018 | IMAGEASSERT-006 | Numeric fixture against tier prop                             | Document test contract drift; do not reconstruct numeric public API                            |
| AC-IMAGEASSERT-019 | IMAGEASSERT-006 | Navigation SVG pair and path-length tests                     | Textual first-path conditions do not establish geometry or provenance                          |
| AC-IMAGEASSERT-020 | IMAGEASSERT-007 | All anchor/tag fixture groups                                 | Exclusive spans/entities/malformed and replacement rules retained                              |
| AC-IMAGEASSERT-021 | IMAGEASSERT-007 | One timed 200,000-character hostile input                     | Finite timing assertion, no fresh execution/asymptotic guarantee                               |
| AC-IMAGEASSERT-022 | IMAGEASSERT-007 | Root anchor search                                            | First existence anchor within 12 directories; failure throws                                   |
| AC-IMAGEASSERT-023 | IMAGEASSERT-007 | Scan timeout constants                                        | Exact 5/15/30-second values, comments not measurements                                         |
| AC-IMAGEASSERT-024 | IMAGEASSERT-008 | Report evidence                                               | Eight full test files/114 bodies and two support helpers read; no application/browser test run |
