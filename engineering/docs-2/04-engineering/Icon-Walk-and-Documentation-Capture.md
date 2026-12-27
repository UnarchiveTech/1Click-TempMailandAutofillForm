# Icon walk and documentation capture

**IMPLEMENTED, source-reviewed:** complete `tests/e2e/icon-render.e2e.ts` (973 lines) and `tests/e2e/docs-screenshots.e2e.ts` (533 lines). Named Icon instrumentation and the current runtime view list were corroborated. One icon declaration expands to three shell cases; documentation capture is one case containing38 sequential captures. No browser, screenshots, compiler, build or tests were run. These drivers are distinct from a reference-image regression comparator and from [pixel glyph tests](Native-Browser-Glyph-and-Live-Test-Contracts.md).

## CAPTUREASSERT-001 — Instrumentation and promised surfaces

`Icon.svelte` reads `globalThis.__ICON_PROBE__ === true` at module evaluation. When enabled, nonempty markup gets an escaped `data-icon` name inserted into its first `<svg ` prefix; an unknown nonempty name gets a hidden missing marker. With no flag, those markers are absent. Empty unknown names have no missing marker, and inline SVGs outside Icon are not this probe's tagged population. Actual catalog/variant behavior belongs to the [icon registry contract](Icon-References-and-Vocabulary-Registry.md).

The e2e driver parses single-quoted names from the exact textual `const VIEW_LIST = [...] as const satisfies` shape and requires more than15. Current source has22 IDs, including the two detail IDs. It does not import the runtime list or parse general TypeScript. It requests each ID through a URL, two additional mail/address-detail URLs, a cold shell and three shell-specific overlays:28 scans per shell/84 across three cases, with detail requests deliberately counted again. Formula uses the parsed list plus those explicit tables.

Popup360×640 and sidepanel420×820 offer More, palette and tag dialog; app1440×900 offers palette, tag dialog and collapsed rail. App requires exactly one sidebar before the walk. Seed includes two active tagged demo inboxes/bags/metadata, one identity/login, activity/analytics, tag/label catalogs, saved filter and site/mailbox rules, expanded uncollapsed sidebar. These are a finite seeded population, not all application states. Some identity seed fields use older singular firstName/lastName conventions; no full form-content assertion validates those fields here.

Each case sets a900-second budget and10-second actions, attaches a page-error listener, seeds storage, opens the unflagged shell and counts all trace marker types. It then installs the flag for subsequent navigations. Every `go` sets viewport, navigates, waits for any `#app > *` and400ms. It does **not** assert a unique page heading/current-view identity after each URL. A fallback rendering with shell icons can satisfy the per-surface tagged count even if the requested view did not display its intended content. Final scan-count equality proves requests/measurements were recorded, not independently correct routing for all pages.

## CAPTUREASSERT-002 — Geometry, paint and hover classification

Scanner counts all tagged SVGs and all missing markers regardless of marker visibility. An SVG with nonpositive client rect or hidden/collapse visibility is skipped. For rendered SVGs, it requires positive viewBox, at least one path/circle/rect/line/polygon/polyline/ellipse descendant, and a nonempty path string/nonzero two-dimensional `getBBox()` for at least one descendant. A stroked zero-height/width line is not counted as drawn merely because its stroke could paint.

For drawn children with fill or stroke accepted as nontransparent, it sums intersections of their **client bounding rectangles** with the SVG's client rectangle and requires at least1px². This sums overlapping rectangles rather than measuring actual painted area. Its paint parser recognizes none/transparent and comma-separated rgba alpha; other color syntaxes are accepted without alpha interpretation. Child fill/stroke opacity, masks, filters, exact paths, contrast, ancestor clipping and actual screenshot pixels are not comprehensively evaluated. A wrong shape with adequate bounding boxes can pass. These are useful geometry checks, not literal proof of visible ink on every surface.

The scanner walks opacity from SVG to parents and marks only exact numeric zero as faded. Nonzero tiny opacity passes this condition. Faded icons are classified before geometry issues are reported, so their precomputed geometry findings are deferred. Only faded icons are center-hit-tested. Outside viewport/null hit is treated as not obscured; center resolving to icon, descendant or ancestor is acceptable; other hits mark blocked.

The driver snapshots all blind icons, skips blocked ones, hovers each nearest button (else icon) with real pointer input, collects failures, waits250ms after all attempts, then runs **one aggregate second scan**. It does not scan immediately after each individual hover. Earlier controls can lose hover while later controls are visited; a final failed reveal is therefore not automatically proof the individual control could never reveal. Remaining unblocked faded names become failures, blocked names become counted but unfailed `unproven` entries. The blocked exclusion is by name membership, so duplicate same-name instances are not independently distinguished there. `revealed` is the difference of provable blind counts between passes, not a per-node identity match.

## CAPTUREASSERT-003 — Overlay walk and verdict

English accessible labels are read from the dictionary and required to be strings. More uses a forced click then visible first role-menu; palette Control+K then visible first listbox; tag dialog navigates Organize, edits seeded Shopping, waits for first dialog, then Escape and hidden; app rail collapse requires Expand afterward and expands during cleanup. The provider-create and account-selector flyouts of the sidebar are **not opened** by this driver.

Overlay setup/open/ready failures become `unreached` and return so other overlay steps can proceed; close failures are also recorded. Measurement exceptions or failed ordinary view navigation can abort the case before final reporting. After ready it waits400ms, scans and logs per-surface facts. Only tag close explicitly waits for dialog disappearance; other close steps have their own finite wait/control assumptions.

Final assertions require no pre-flag trace, no unreached, exact promised count, every scan tagged nonzero, no missing name or blank finding, more than40 aggregate painted icons, more than15 distinct **tagged** names and no page errors. Distinct names include skipped icons, not only painted ones. It logs skipped/revealed/unproven counts; unproven need not be zero. No screenshot is captured by this file. Geometry can be inspected in native or simulated UI according to fixture lane; no native API parity follows merely from the same walk executing.

## CAPTUREASSERT-004 — Documentation screenshot driver

The separate single300-second case runs a360×600 popup HTML page. Its rich seed has two demo-provider inboxes, four representative messages (OTP/magic link/receipt/welcome), two identities/logins, activity/analytics/performance, tag/label catalogs and mailbox/site rules. Module-evaluation clocks seed the ages. `demoMode:false` removes demo chrome while demo-provider data remains. These illustrative records are not evidence of live mail delivery, validity of stored secrets or all production schemas.

Native lane output defaults to `docs-site/public/screenshots` and may be overridden by `DOCS_SCREENSHOT_DIR`; preview lanes instead use a project test output subdirectory. Running it writes files outside docs-2, so this task read it only. It seeds via callback-based storage, reloads, then attaches page-error collection; earlier startup errors are outside that listener's scope.

For each light/dark pass, it stores theme mode and standard contrast, reloads, waits for any app child and300ms. It does not assert the computed theme attribute or colors. Captures are viewport-only PNGs without disabling all animation or waiting for fonts. There is no image baseline comparison, minimum visible-content population or expected-route check in `capture`; only the first app child must be visible.

Nineteen named captures per pass are: mailbox overview/detail; addresses; autofill profiles/credentials; Organize tags/labels/saved searches; Automation mailbox/site rules; Activity overview/performance/storage/feed; Settings general/appearance/autofill/data; About. Filenames preserve historical `autofill` and `organize-filters` slugs. Sequential failure can prevent later files. The38 capture statements do not mean38 independently isolated test cases or every page/dialog.

Navigation first tries a button scoped to Main navigation, otherwise activates More with Enter and its menuitem. Label patterns are case-insensitive regexes, not exact names. The initial recovery helper can reload an already visible English error boundary without adding to `crashedViews`. Optional tab/ScrollSpy/back helpers silently do nothing if their control is absent; credentials has tab-then-button fallbacks and can also proceed without either. Consequently a filename can be emitted for a different view/section if an optional navigation step was unavailable. There is no explicit final screenshot-count assertion.

`shot` captures **before** error-boundary recovery. If that boundary is visible afterward, it records the named view, logs the last three page-error messages, reloads and proceeds. Final assertion requires `crashedViews` empty, but does not require the collected pageErrors array empty. A JS error without the visible English boundary can remain only in that array, and an error-boundary image may already have been saved under the requested filename. Normal300ms and smooth-scroll700ms waits are finite delays, not proof of every layout/network/animation settling.

## CAPTUREASSERT-005 — Acceptance

| Test ID              | Requirement       | Preconditions and steps              | Expected result and boundary                                                                    |
| -------------------- | ----------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------- |
| AC-CAPTUREASSERT-001 | CAPTUREASSERT-001 | Probe flag before module evaluation  | Tagged markup/missing nonempty names; absent flag no markers; raw SVGs outside scope            |
| AC-CAPTUREASSERT-002 | CAPTUREASSERT-001 | Parse current22-view list            | 28 requests/scans per shell,84 total; source regex and duplicated detail requests explicit      |
| AC-CAPTUREASSERT-003 | CAPTUREASSERT-001 | View URL ready checks                | Any app child/tagged icons, not unique correct route-content assertion                          |
| AC-CAPTUREASSERT-004 | CAPTUREASSERT-002 | Drawn geometry and intersection      | Positive two-dimensional bbox/≥1px² rectangle sum, not actual pixels or every stroke            |
| AC-CAPTUREASSERT-005 | CAPTUREASSERT-002 | Paint/opacity decisions              | Limited color alpha parser/exact-zero ancestors; child effects/clipping/contrast unproven       |
| AC-CAPTUREASSERT-006 | CAPTUREASSERT-002 | Hover all blind controls then rescan | One final scan, count-delta reveal, possible lost earlier hover; per-name blocked distinction   |
| AC-CAPTUREASSERT-007 | CAPTUREASSERT-002 | Blocked faded icons                  | Count/report unproven without failing; final unproven need not zero                             |
| AC-CAPTUREASSERT-008 | CAPTUREASSERT-003 | Shell overlays/app rail              | Defined ready/close controls, no provider/account flyout walk                                   |
| AC-CAPTUREASSERT-009 | CAPTUREASSERT-003 | Verdict floors/trace/error checks    | No missing/blank/unreached/vacuous scan, painted>40/tagged names>15; not all-catalog draw proof |
| AC-CAPTUREASSERT-010 | CAPTUREASSERT-003 | Execute probe source only            | No screenshot statement; native versus mirror still fixture-dependent                           |
| AC-CAPTUREASSERT-011 | CAPTUREASSERT-004 | Rich seed/output selection           | Demo illustrative data; native docs path versus isolated preview output                         |
| AC-CAPTUREASSERT-012 | CAPTUREASSERT-004 | Two themes×19captures                | 38 sequential writes in one case, no reference comparison/theme-color assertion                 |
| AC-CAPTUREASSERT-013 | CAPTUREASSERT-004 | Missing optional tab/spy/back        | Silent helper skip can mislabel screenshot content; not every view/dialog verified              |
| AC-CAPTUREASSERT-014 | CAPTUREASSERT-004 | Error-boundary recovery              | Capture first, record visible boundary afterward; pageErrors not independently asserted empty   |
| AC-CAPTUREASSERT-015 | CAPTUREASSERT-004 | Fixed settling/visibility            | Any child and300/700ms delays, no all-font/animation/network completion claim                   |
| AC-CAPTUREASSERT-016 | CAPTUREASSERT-005 | Evidence ownership                   | Both files fully read, named instrumentation/list corroborated; no fresh captures/tests         |

## Source evidence

Repository-relative evidence: both complete e2e files named above; `src/ui/components/icons/Icon.svelte` module probe constant/attribute escaping/traced markup/missing branch; `src/features/types/view-types.ts` current VIEW_LIST. Underlying [fixture transport](Browser-Preview-Transport-and-Assertions.md) and [static icon audit](Icon-References-and-Vocabulary-Registry.md) remain distinct owners.
