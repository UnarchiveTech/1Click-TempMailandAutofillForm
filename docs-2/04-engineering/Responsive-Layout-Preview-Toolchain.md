# Responsive layout preview toolchain

**IMPLEMENTED, source-reviewed:** complete generator, re-export entry, HTML preview, About/nav panel modules and both Playwright/Selenium check scripts. This extends the [actual design contract](../02-interface/Design-System.md) and [existing unit assertions](UI-and-Storage-Contract-Assertions.md). The preview executes bundled production fitting functions over **handwritten fixture markup/CSS**, not the complete rendered production ButtonGroup, Footer or About view. No generator, build, browser, server, image write or tests were run. Exact generated-artifact equality and current panel verdicts remain UNVERIFIED.

## FITPREVIEW-001 — Bundle and translation generation

The generator resolves root relative to itself and requires **Bun exactly1.4.2** before proceeding. Different patch versions fail rather than regenerate a differently formatted bundle. The re-export entry exposes locale scaling, font/canvas metrics, navigation placement/fitting/tokens/membership and responsive action tier/step/fitting helpers from their real modules. Translations are appended separately so full dictionaries are not pulled into the preview bundle.

Shared file discovery selects flat nonignored `src/locales/*.json`. For each discovered locale, nav extraction follows current NAV_LABEL_KEYS, and About extraction follows ten explicit keys (the header still says nine). A missing/nonstring value is silently omitted, not generation failure. About display later falls back to English; nav display falls back to the key. This artifact check is not independently a translation-completeness gate.

Entry parsing recognizes named `export {…} from '…';` blocks by regex. A comment-stripped remainder containing any export token is rejected. Each comma-separated specifier must be an identifier with optional `as` identifier, and exported names must be unique. It builds a short-lived consumer in the entry directory, importing references from the entry, re-exporting them and keeping an exported reference array to prevent bundler deferral. Current entry has no aliases. Although parsing accepts aliases, the consumer's import specifier uses the original name rather than the public alias; future aliased entries cannot be assumed supported from that regex alone.

It writes the fixed temporary consumer path, Bun-bundles browser ESM without minification using project tsconfig, logs build errors, takes the first output's text and removes the consumer in `finally`. It regex-collects declaration names from output and rejects missing expected names, then prefixes a banner and appends nav/About JSON exports. This textual declaration check is not full module linkage/execution, and no arbitrary multi-output graph is reconstructed.

`--check` still performs that temporary write/build/removal, then exact-compares full artifact text; unequal/missing output fails without rewriting the final module. Normal mode writes it when different. Unchanged reports current. Reported “bytes” uses JavaScript string length, not encoded-byte length. A cleanup failure can replace the build error; concurrent fixed temporary paths are not isolated. Generated JavaScript is a derivative artifact, not a second product specification.

## FITPREVIEW-002 — Twelve action-row panels

The HTML provides illustrative colors, utility-like handwritten CSS, system/Roboto font stack and intentionally44px starting button height. It invokes real `responsiveButtonLayout` on A–L. Most rows use default S; C/I/J declare XS, D/K/L declare M; E is stacked interior-fit; F is a nested flex-column owner with340px child. The module is mounted once; A–L snapshots/verdicts publish after250ms, without awaiting an explicit fitter-idle condition or all fonts.

The dump rounds values to tenths: first button font/left padding/internal gap/icon/first label overflow; all heights/widths/facing-edge gaps; actual button parent content width and physical start/end inset. RTL gap arithmetic takes the greater facing-edge difference. Properties measured on the first label/button are not independently verified for every sibling. The preview uses a finite set of authored labels and widths, not every live translation or application width.

| Panel | Fixture and required assertion                                                                                                               |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| A     | 396px default S with8px inline insets: stretch, font14/pad16/internal8/icon20, equal widths and exactly8px outer edges                       |
| B     | 280px/four long labels: trunc at font12/icon16/pad4/internal3, nowrap/hidden/ellipsis and fit                                                |
| C     | 300px/three XS actions/authored gap18: natural at14/20/pad12/internal4, at least one wider than equal share                                  |
| D     | 360px/three M: font≥14/icon≥20/pad≥8 and fit; stretch only atfont16                                                                          |
| E     | 300px/stacked actions/authored gap4: font14or12, icon2×font−8, pad≥4/internal≥3, equal positive-height/width fit; no flat S height assertion |
| F     | Nested340px/three actions/authored gap6: allowed nonstretch fit state, S floors, preserved6px gap                                            |
| G     | 240px/pathological labels: trunc at12/16/pad4/internal3 with hidden/ellipsis                                                                 |
| H     | 340px/space-between/authored gap6: natural14/pad16/internal8, longest wider than equal share, gap remains6                                   |
| I     | 344px/four German XS actions: fits and XS typography/pad/gap floors                                                                          |
| J     | 344px/four English XS actions: font12/icon16/internal exactly4, fitted pad/coupled/font state, proportionate inter-button cap                |
| K     | 390px/two M long actions: font state14/icon20, pad≥8/internal≥5, outer gap=min(8,0.75×pad), full visible labels                              |
| L     | 408px/same M labels: font state14/icon20/pad12/internal7, smaller8px outer gap retained, full labels                                         |

After each specific predicate, a shared check can change PASS to FAIL if a facing-edge gap exceeds `min(tier ceiling,max(4,0.75×side pad))+0.1`, summed widths+gaps differ from content width by more than0.2, or physical outer insets differ by more than0.2. Ceilings XS8/S12/M8/L8/XL8. Every panel except stacked E also checks tier height within1px (32/40/56/96/136). General checks do not themselves prove no negative gap/overlap or every label's unclipped ink. No resizing/restoration/remount/update/destroy sequence is performed by this HTML batch.

## FITPREVIEW-003 — About panels S–X

Six panels use350px rows: English/German/Arabic×toolbar/pills, Arabic RTL. Toolbar is three anchor stacks (source/Chrome store/report) with role toolbar/S/interior-fit and a common authored taller height; pills are replay/shortcuts/docs with S and40px authored height. Generic rectangle SVGs stand in for actual icons. Labels are inserted into fixture HTML; the source is trusted repository locales, not arbitrary user text.

The module waits for fonts and two animation frames, creates all rows, applies the real fitter, waits250ms, measures and publishes `__aboutPanels`. Every row must fit within0.6px, use a recognized fit state, font14or12/icon2×font−8/pad≥4/internal≥3 and equal heights within1px. Horizontal pills additionally need40px±1. Outside trunc, the **first label** cannot have hidden overflow/ellipsis; in trunc, since fit was already required, font must be12. It does not require every label to carry ellipsis in trunc, and does not apply A–L's new equal-outer-inset/proportionate inter-button gap checks. These handwritten mirrors can drift from actual About CSS; tests do not compare source markup equality.

## FITPREVIEW-004 — Navigation panels M–R

Six nav cases: English/German360px, Thai360px, Japanese344px, Arabic360px/99+, Thai320px/99+, with different active segments; ordinary counts are12. It uses real hidden-span reference/floor width measurement and widest count reserve, real membership, fitNavPill, badge placement, font metrics and navTokenStyle. Arabic mirrors direction. Rendered indicator, generic icons, active-only icon lane, labels, badge, FAB placeholder and CSS are fixture implementations rather than mounted Footer.

The panel waits fonts/two frames, computes/mounts/measures each case and publishes `__navPanels`. It creates the indicator box **itself** from active item geometry before grading coverage. Thus it does not test the production indicator animation/update controller. `paintedInk` is a DOM Range rectangle clipped to the label and its closest nav item, not every ancestor as its comment implies, and not screenshot pixels. `hiddenInkPx` compares Range to label box and allows1px bearing; it does not comprehensively evaluate all clipping ancestors.

Failures cover pad≥S floor, font≥nav minimum; end padding equals own pad+badge gap+width; labels not outside their buttons beyond0.5; truncation only when fitter reports overbudget; active icon/label covered and indicator/items inside island within0.5; island fits allocated width and no neighbor ink overlaps indicator by>0.5. If a badge exists, horizontal end gap must lie[-0.5,2]px, bottom aligns to calculated last-letter ink top within1px, rim clearance≥tier floor−0.5 and owner overflow cannot be clip/hidden. A missing badge is not independently failed by that conditional branch.

A local `buttonLayoutShadow` **does** transcribe a diagnostic tier model: start top font/side padding, shrink pad2px while ≥min and≥0.75×font, step typography when blocked, then continue padding at font floor; computes fit/path. It is not the production responsiveButtonLayout itself. Four divergence notes compare icon, gap, pad baseline and continuous nav typography with that model. Those notes are expressly not failures. PASS therefore does not mean floating nav follows every action-row state transition.

## FITPREVIEW-005 — Playwright driver

Browser argument takes precedence over `RESPONSIVE_BUTTON_LAYOUT_BROWSER`, default Chromium. URL independently defaults to127.0.0.1:8765; setting the spawn-port variable alone does not rewrite that URL. It reuses any OK response or spawns the static server with suppressed output, polls30 times with1s request timeout/200ms delay, and errors if unavailable. No fixture-content identity check occurs.

Executable override precedes numeric-newest matching Playwright cache directory. Returned candidate executable is not existence-checked; macOS/other platform paths are handwritten. Unknown browser strings fall through to Chromium launch. A supplied CDP endpoint unconditionally uses Chromium connection, even if a different browser string was supplied; the comment's Chromium-only restriction is not enforced. CDP uses the first existing context without a missing-context guard or new viewport; launched browsers use1500×1400. Page/context creation occurs before the main finally.

It logs console/page errors without asserting their absence, ensures server, navigates, then waits for all three globals. The `{timeout:6000}` object is supplied as **second argument**, which the installed Playwright declaration identifies as page-function argument; options is third. Consequently this call does not explicitly set a6000ms timeout. This is source/API declaration evidence, not a reproduced hang.

It reads24 DOM verdicts A–X, row dumps, nav notes and About failures. Every DOM verdict must be PASS for exit success. About failures are printed; they also affect their shared S–X DOM verdicts when completed. It then writes a full-page PNG named by requested type. There is no reference comparison. Finally calls browser.close then kills its server; a close exception can skip kill, and launch/context/page failures before try have separate cleanup limits. Connecting to an existing CDP session is materially different from launching a dedicated isolated browser.

## FITPREVIEW-006 — Selenium Firefox driver

This companion uses an explicit binary or newest cached `firefox.exe` under Selenium cache. Despite its header's Manager-download claim, absent binary exits2 **before Builder**; cache lookup is Windows-binary-specific on all platforms. It launches headless stock Firefox, creates/reuses the same independently configured URL/server and waits20s only for `__responsiveButtonLayout`, not nav/About globals.

It then synchronously reads all24 verdicts and each A–X row's first button/styles, plus optional nav/About globals. If later async panels are not yet ready, missing rows or pending verdicts can fail before those panels publish; no explicit second readiness wait closes that race. It prints dump/failures and non-PASS IDs, sets exit1 on failure. Its header saying A–L is stale: PANELS is A–X. It does **not** take a screenshot. Finally quits driver then kills its child; a quit failure can skip child cleanup. This script validates a standalone fitting page, not installed Firefox extension behavior.

## FITPREVIEW-007 — Acceptance

| Test ID           | Requirement    | Preconditions and steps           | Expected result and boundary                                                                  |
| ----------------- | -------------- | --------------------------------- | --------------------------------------------------------------------------------------------- |
| AC-FITPREVIEW-001 | FITPREVIEW-001 | Generator runtime/version         | Exact Bun1.4.2, fixed temporary consumer even in check mode; no generator run here            |
| AC-FITPREVIEW-002 | FITPREVIEW-001 | Re-export/alias parsing           | Named regex forms/duplicates rejected; dormant alias-consumer limitation recorded             |
| AC-FITPREVIEW-003 | FITPREVIEW-001 | Bundle/artifact comparison        | First output/declaration regex/exact text, not arbitrary module graph execution               |
| AC-FITPREVIEW-004 | FITPREVIEW-001 | Locale extraction                 | Flat shared discovery, ten About keys, missing string omitted with display fallback           |
| AC-FITPREVIEW-005 | FITPREVIEW-002 | A–L finite fixtures               | Every named state/width/floor predicate plus actual parent geometry                           |
| AC-FITPREVIEW-006 | FITPREVIEW-002 | Shared gap/fill/inset/height      | 0.75pad cap/floor4, full-width/equal insets0.2, tier heights±1 except stack                   |
| AC-FITPREVIEW-007 | FITPREVIEW-002 | Measurement timing/scope          | 250ms/first-label properties, no dynamic resize/lifecycle/all sibling ink proof               |
| AC-FITPREVIEW-008 | FITPREVIEW-003 | Six About locale/row panels       | Locked S/equal heights/fit/trunc restrictions, no new all-edge gap checks                     |
| AC-FITPREVIEW-009 | FITPREVIEW-003 | Actual versus mirrored components | Real fitter/translations over authored markup and generic SVG, no source equality assertion   |
| AC-FITPREVIEW-010 | FITPREVIEW-004 | Six nav contexts                  | Real fit/membership/tokens, local indicator/markup/Range measurements                         |
| AC-FITPREVIEW-011 | FITPREVIEW-004 | Badge/covers/clipping verdict     | Exact finite tolerances; missing badge branch and ancestor scope qualified                    |
| AC-FITPREVIEW-012 | FITPREVIEW-004 | Diagnostic tier model             | Copied local shadow algorithm and divergence notes do not fail PASS                           |
| AC-FITPREVIEW-013 | FITPREVIEW-005 | Browser/URL/port selection        | Independent URL/port, cache path heuristic, unknown type falls to Chromium, CDP unconditional |
| AC-FITPREVIEW-014 | FITPREVIEW-005 | Readiness timeout call            | Wait all globals;6000 object is argument, not third-position options                          |
| AC-FITPREVIEW-015 | FITPREVIEW-005 | Verdict/error/image               | 24 DOM verdicts drive exit, errors logged only, full-page capture not comparison              |
| AC-FITPREVIEW-016 | FITPREVIEW-005 | Setup/teardown                    | Before-try launch/context/page and sequential close/kill limits explicit                      |
| AC-FITPREVIEW-017 | FITPREVIEW-006 | Firefox binary missing            | Exit2/no Manager fallback; Windows cache name and A–X actual scope                            |
| AC-FITPREVIEW-018 | FITPREVIEW-006 | Async panel readiness             | Wait only main global; no explicit nav/About readiness, no screenshot                         |
| AC-FITPREVIEW-019 | FITPREVIEW-007 | Artifact provenance               | Production source helpers bundled; current committed byte equality not freshly checked        |
| AC-FITPREVIEW-020 | FITPREVIEW-007 | Evidence boundary                 | All seven authored tool/harness sources read; no browser/build/generator output claim         |

## Source evidence

Repository-relative evidence: `scripts/generate-responsive-button-layout-module.ts`; `tests/visual/preview-responsive-button-layout-entry.ts`; `tests/visual/preview-responsive-button-layout.html`; `tests/visual/preview-about-panels.js`; `tests/visual/preview-nav-panels.js`; `scripts/check-responsive-button-layout-visual.ts`; `scripts/check-responsive-button-layout-firefox.ts`. Installed local Playwright `types/types.d.ts` waitForFunction signatures corroborate the argument/options position. Generated `preview-responsive-button-layout-module.js` is the declared output; no generation/execution claim is made. Runtime helper algorithms are defined separately in the design/navigation chapters.
