# Row selection pixel probe

**IMPLEMENTED, source-reviewed:** every line and branch of the 2,307-line `scripts/row-selection-shot.ts`. This is the complete semantic owner for that standalone probe, extending [row/control design](../02-interface/Design-System.md), [static models](Build-Freshness-and-Visual-Audit-Models.md) and [native diagnostic setup](Navbar-and-Tag-Native-Probes.md). No browser, script, screenshot, app storage or build operation was run. Existing header measurements/support claims are not fresh results.

## ROWPIXEL-001 — Inputs, launch and scenario population

The runner chooses newest existing cached Chromium by the same numeric/cache-path heuristic as the other native diagnostic scripts; otherwise default launch. It loads the existing Chrome MV3 build headed with disabled sandbox flags and a temporary persistent context, derives ID from first/awaited service worker, opens popup.html as a tab at420×720, and waits for app. There is no build-freshness check or native toolbar-popup activation.

Three row passes are light-standard English, dark-standard English and light-standard Arabic RTL. Four demo messages are seeded; first two adjacent rows are selected and fourth remains resting. Retention cleanup is dismissed, address/index/bag/selected address and all three language preference keys are supplied. Cue seed additionally provides two candidate addresses, two identities (second selected), two logins in one domain and two enabled rules.

Each row pass runs: mailbox case; five cue cases (selected address, active identity, selected login, domain select-all border, active automation row); three additional avatar checks (address/identity/login), with mailbox avatar measured in its case; language-menu overlap case. Separate control passes cover six mode/contrast palettes plus light Arabic. Nine controls over **four** screens produce63 control scenarios: five mailbox (filter, layout, select-all, OTP and attachment); two addresses (inactive segment/filter); one identity filter and one login filter. Header wording “five screens” is stale.

Thus the authored loops request3 mailbox+15 cue+12 avatar+3 menu+63 control scenarios. They are steps within one script, not96 independently isolated tests. There is no final exact scenario/report population assertion. A failed/throwing earlier step can prevent later work. `inbox` in CONTROL_VIEWS is an internal group sentinel explicitly bypassing view handoff, **not** a route alias; other groups use real handoffs.

## ROWPIXEL-002 — Color, stylesheet and screenshot models

The local parser supports six-digit hex; numeric rgb/rgba split on commas/spaces/slash; `color(srgb …)` with channels scaled/clamped; and numeric oklab converted via cubed LMS/matrix/gamma encoding. Percent rgb/oklab, named colors, oklch and other valid color syntaxes are not supported as general inputs. Numeric rgb channels are not independently normalized/range-validated; percentages can become NaN. Alpha defaults when absent, and no universal range clamp is applied. A later parse/ratio comparison is not a full CSS color parser test.

Luminance uses the standard sRGB piecewise transform and weighted channels; contrast is `(lighter+.05)/(darker+.05)`. Alpha composite and two-token color mix are rounded in sRGB channel space. Ancestor background colors, nearest-first at most12, are reversed over a fallback surface; gradients/images/filters/additional ancestors are not reconstructed. Shadow regex recognizes selected serialized color/four-px-offset shapes, not all CSS shadow grammar. An unmatched shadow can yield an empty parsed list whose `every(inset)` succeeds.

Stylesheet input is `row-surfaces.css`, comments stripped with regex and flat nonnested selector/body rules read. Exact theme selectors are concatenated before mode-prefix selectors and base; **first** matching background declaration is used, rather than general CSS source order/specificity. Fill forms recognized are a token, integer-percent srgb mix with transparent, or integer-percent mix with a second token. Missing recognized state is reported as failure. This finite model tracks current source shapes, not arbitrary nested/cascaded CSS. Transparent mix composites over modeled backdrop; two-token mix is opaque. Token alpha is not fully propagated through every fill arm.

Element screenshots are decoded via page Image/canvas. Samples scale screenshot width by measured CSS width. Inline-start “bar” is an average at three vertical mid-band positions; edge window averages those positions in first roughly4 CSS pixels. Dominant color is the most frequent exact RGB in a coarse grid, not a full-image area histogram or perceptual average; small/empty grids can fall back to black/null depending helper. Nearest edge match selects **one** closest sampled column. A passing match does not prove every edge pixel lacks a second shape. Separate generic dominant samples every2px inside3px; clipped regions under6px return null. Resting fourth mailbox row uses top30% band to avoid selection strip occlusion. These choices are explicit finite visual oracles, not every pixel/state.

## ROWPIXEL-003 — Mailbox selected rows and avatars

Seed/write/reload waits for app and800ms. Mailbox additionally waits first row/700ms and asserts actual text direction. It reads first row before selection, trusted-clicks the first button in each of first two rows after scrolling center/120ms, waits300ms each, reads both and untouched fourth, samples first/untouched top band, and measures untouched avatar's rounded dimensions against current `avatarPx('row')` (36). It hovers selected row, waits300ms, reads computed background and saves page/row screenshots.

Expected selected fill comes from the finite stylesheet parser and page tokens. First and adjacent computed backgrounds must be within2 RGB channels; untouched is not within8. Missing surface token causes an early return **without a dedicated missing-token failure** after existing checks; unresolved declared fill does report failure. Selected shadow must be absent/none **or merely start with transparent rgba prefix**; it does not parse/reject every later layer in that arm. Computed background must stay string-identical on hover.

Readable ink is collected from span/p elements with direct text nodes and outside any button; hidden text/other element types are not a complete accessibility-text inventory. At least one collected line, parseable colors and modeled composite contrast≥4:1 are required. Any before-color absent from selected colors proves some ink changed; exact container-ink identity or every text role is not asserted. The header's old bar/rim and same-container-ink assertions are superseded by this actual fill-only/contrast code.

First-row sampled bar must be within16 channels and dominant within8 of fill. Untouched dominant, **if available**, differs by>12 and fill contrast against it≥1.8. If its top-band sample is null those comparison checks can skip. No second-row pixel scan or full adjacency seam scan is required beyond its computed fill. Row pass reports actual root theme but doesn't independently assert it equals requested theme; control pass does.

Additional avatar cases reseed/reload then hand off to each view. They wait named selectors and round measured width/height to whole pixels before comparing36×36. That tolerates sub-half-pixel differences; it does not measure letter centering or rounded shape. Mailbox makes12 requested avatar measurements across three passes. Selectors identify controls via aria-pressed to avoid a small drag-hint dismissal button.

## ROWPIXEL-004 — Five additional cue cases

Each case reseeds/reloads before live `{openView,openViewAt}` handoff so a previous page cannot consume the handoff before reload. Target/sibling are selectors plus optional rank, important for reminted login IDs. Only requested selector presence is waited; the helper does not prove every handoff's entire page. Activation uses trusted locator click after scroll/120ms and500ms settle; failures of named target/activation become aggregate failures, while some later uncaught hover/screenshot exceptions can abort.

For row-state cases, expected fill resolves against modeled ancestor backdrop. Domain disc instead uses primary token and1px edge inset; same target serves as before/after rather than a distinct sibling. Both target/rest screenshots and target presence are required. Selected fill edge uses nearest column≤16 channels, dominant≤10; distinct sibling edge≥24/dominant≥8 and fill-vs-sibling contrast≥1.8. Where activation exists, before edge must be≥24 away. Domain border uses nearest primary pixel≤28 and that error×3 less than distance from dominant fill. These are finite sampling tolerances, not exact entire-border equality.

The stated `edgeVsFill>=3` branch is **unreachable with current case construction**: border token exists only without declared fill, while fillRgb exists only with declared fill, yet that branch requires both. The disc is checked by pixel deltas above, not by the advertised contrast assertion. Row cue shadow check allows any parsed layers only if all inset; unknown serialization can parse none. It does not require boxShadow none for every cue, unlike mailbox's separate rule.

Hover requires computed background unchanged and, **if sample exists**, dominant movement≤12. It records state/expected/model/edge/sibling/hover/geometry and saves a cue screenshot. One nearest fill column or optional hover-pixel check does not prove every rim/hover pixel is correct.

## ROWPIXEL-005 — Controls: three sampled states

Each control pass seeds row/cue data, all language keys and palette, explicitly requires actual root theme equal mode/contrast, then visits four groups. Best-effort cleanup dismisses up to four menus with synthetic backdrop events rather than Escape. Named setup uses trusted click. OTP/attachment controls reveal by clicking search and waiting500ms before reads; those nodes can remount, so this is the same semantic selector/state, not guaranteed same DOM identity.

Resting is sampled after250ms at pointer0,0; then reveal/hover250ms; trusted-click,350ms/reveal and sample applied. Missing state/primary token is failure. Applied dominant must be within2 channels of primary. **Actual idle hover cap is26/255**, despite the top header's20. Applied displacement must be≥4× hover (waived if hover delta0), and applied-vs-hover contrast≥4:1. These pixels do not assert each control's aria-selected/pressed state or visible text/ink contrast.

Applied shadow must be none/empty or merely contain `inset`; a mixed inward/outward shadow can satisfy that substring. Optional reset clicks OTP/attachment after reads; other controls retain whatever applied state their scenario created. All control screenshots use filename palette+**kind**, not key; multiple filter toggles/chips in one palette overwrite earlier images. Reports retain separate entries if sequence completes. This is not63 uniquely retained control images. Fixed waits do not establish arbitrary font/loading/animation timing.

## ROWPIXEL-006 — Language-menu overlap and report lifecycle

Each of three row palettes seeds/reloads, hands off Settings and waits language trigger. It waits up to5s for shell animations but swallows that timeout, then explicitly requires computed shell transform none. After opening/300ms it reads menu, island and chrome wrapper; live z-index must equal shared PORTAL_Z.menu/chrome.

It requires a positive overlap band and sample population, then samples up to13 x-points along the island at one middle y, restricted to menu x-bounds. None may hit island chrome and at least one must hit menu; other hits are not individually forbidden. It scrolls menu to end and requires final button bounds onscreen and center hit belonging to **somewhere inside menu**, not necessarily that specific button. It checks menu rect within viewport±1. These are stronger than z-index-only checks but finite pointer samples, not every item activation or all possible overlays.

Pixel mode of a clipped band must be within6 channels of surface. Clip starts at recorded islandTop rather than the general max(menuTop,islandTop) overlap origin, so arbitrary relative positions aren't modeled perfectly. Selected known fixture makes the scenario meaningful if run. It saves a viewport screenshot, presses Escape and waits120ms, without explicit dismissed-menu assertion. The3 palette cases do not cover all dialogs/menus/high-contrast themes.

Failures accumulate through `check`, progress goes stderr, structured report stdout. Browser/profile/page setup and initial app wait precede try. Main try runs all row/cue/avatar/menu passes then controls; finally writes report JSON/logs then closes context. A report-write failure can prevent context.close, and earlier setup failures are outside that finally. At normal end failures print and exit1; success text makes broader claims than individual checks prove. `void main()` does not add a dedicated top-level catch. No pageerror/console-error collection or fresh passing outcome is established by this documentation.

## ROWPIXEL-007 — Acceptance

| Test ID         | Requirement  | Preconditions and steps               | Expected result and boundary                                                                                  |
| --------------- | ------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| AC-ROWPIXEL-001 | ROWPIXEL-001 | Launch/seed                           | Native Chrome build tab, no freshness/native popup/other-browser proof                                        |
| AC-ROWPIXEL-002 | ROWPIXEL-001 | Enumerate all loops                   | 3mailbox/15cue/12avatar/3menu/63control requested steps, no exact final report population oracle              |
| AC-ROWPIXEL-003 | ROWPIXEL-002 | Parse colors/shadows                  | Finite numeric syntax/model, unmatched shadow all-inset can be vacuous                                        |
| AC-ROWPIXEL-004 | ROWPIXEL-002 | Parse stylesheet                      | Flat exact selectors/first recognized declaration and integer mixes, not full cascade                         |
| AC-ROWPIXEL-005 | ROWPIXEL-002 | Decode screenshots                    | Coarse exact-color modes/three-height edge averages/nearest column, not every pixel                           |
| AC-ROWPIXEL-006 | ROWPIXEL-003 | Select adjacent mailbox rows          | Two computed fills within2, first-row pixels/untouched differences, not all adjacency seam pixels             |
| AC-ROWPIXEL-007 | ROWPIXEL-003 | Ink and shadow                        | At least one direct-text line≥4:1; transparent shadow prefix accepted, not exact ink role or all layers       |
| AC-ROWPIXEL-008 | ROWPIXEL-003 | Hover/resting/theme                   | Same computed background; missing untouched sample can skip contrast, row theme reported not explicitly equal |
| AC-ROWPIXEL-009 | ROWPIXEL-003 | Four-list avatars                     | Rounded36×36 across three passes, not subpixel equality or glyph centering                                    |
| AC-ROWPIXEL-010 | ROWPIXEL-004 | Two-stage seed/handoff and activation | Fresh boot then live handoff, trusted click, named misses reported                                            |
| AC-ROWPIXEL-011 | ROWPIXEL-004 | Row cue fill/edge/sibling             | Nearest≤16/dominant≤10/rest edges≥24/fill contrast≥1.8, finite sample oracle                                  |
| AC-ROWPIXEL-012 | ROWPIXEL-004 | Domain border                         | Delta≤28 and3×relative-distance guard; advertised edgeVsFill contrast branch unreachable                      |
| AC-ROWPIXEL-013 | ROWPIXEL-004 | Cue shadow/hover                      | Parsed-all-inset and optional≤12 hover pixels, not every layer/edge pixel                                     |
| AC-ROWPIXEL-014 | ROWPIXEL-005 | Nine controls×seven passes            | Actual theme assertion, four screens, inbox group sentinel not alias                                          |
| AC-ROWPIXEL-015 | ROWPIXEL-005 | Rest/hover/applied                    | Applied primary±2, hover≤26, displacement≥4× or zero exception, contrast≥4                                    |
| AC-ROWPIXEL-016 | ROWPIXEL-005 | Transient reveal/reset                | Semantic selector may remount; fixed waits/reset only named controls                                          |
| AC-ROWPIXEL-017 | ROWPIXEL-005 | Shadow/images                         | Any inset substring can admit mixed layers; same-kind screenshots overwrite                                   |
| AC-ROWPIXEL-018 | ROWPIXEL-006 | Menu transform/layer                  | Swallowed animation wait followed by required transform none/shared exact z values                            |
| AC-ROWPIXEL-019 | ROWPIXEL-006 | Overlap pointer tests                 | Positive sampled overlap/no island/at least one menu; not every point/action                                  |
| AC-ROWPIXEL-020 | ROWPIXEL-006 | Tail menu reachability                | Last rect in viewport, center hits menu not necessarily last button; no actual activation                     |
| AC-ROWPIXEL-021 | ROWPIXEL-006 | Overlap pixel clip                    | Dominant surface±6 with island-origin clip assumption, not arbitrary overlap geometry                         |
| AC-ROWPIXEL-022 | ROWPIXEL-006 | Report/cleanup                        | Try begins after setup; write before close can interrupt cleanup; no pageerror gate                           |
| AC-ROWPIXEL-023 | ROWPIXEL-007 | Header versus implementation          | Old bar/rim/every-screen/20 hover claims superseded by actual source checks                                   |
| AC-ROWPIXEL-024 | ROWPIXEL-007 | Complete semantic ownership           | Full2,307-line driver read; no fresh pixel/screenshot/native/test execution                                   |

## Source evidence

Repository-relative evidence: complete `scripts/row-selection-shot.ts`, including all helpers, seeds, matrices, runPass/runCue/runControl/runChromeMenu and main/finally. `src/styles/row-surfaces.css`, `src/utils/ui/avatar-size.ts` and `src/utils/ui/portal-layers.ts` are its named runtime inputs, specified in existing design and static-model owners. Reading this caller does not claim to rerun those inputs or independently validate every browser serialization.
