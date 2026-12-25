# Navbar and tag native probes

**IMPLEMENTED, source-reviewed:** complete `scripts/nav-shot.ts` and `scripts/tag-merge-shot.ts`. Full current ResponsiveMailboxTags plus named TagPill/caller regions were corroborated. These standalone scripts launch headed Chromium with a built extension and write `.nav-shot/`; this review only read them. No browser/storage/clipboard/network/screenshot operation occurred. Product [tag persistence](../03-architecture/Tag-Identity-and-Persistence.md), [navigation](../02-interface/Navigation-and-Layout.md) and [responsive preview](Responsive-Layout-Preview-Toolchain.md) remain separate contracts.

## NATIVEPROBE-001 — Common browser setup and limits

Both scripts locate numeric-newest `chromium-*` directory in the platform Playwright cache, construct a Windows/Linux/macOS candidate and require it exists, otherwise rely on Playwright's own default executable. Their macOS candidate uses a handwritten `chrome` filename and does not discover every packaged layout. Both run `.output/chrome-mv3` without a freshness/build assertion, use an empty persistent-profile argument, headed mode, extension-only load switches and disabled sandbox launch flags, then take the first service worker or await one15s. They derive the extension ID from that worker and load popup.html as a tab. They do not operate the browser toolbar's native popup UI, verify every background worker identity, or establish Firefox/Safari results.

Seeds use callback storage and reload. They intentionally duplicate test fixtures instead of importing a shared source; those copies can drift. Neither wraps the overall flow in a `finally`, so failures before the normal context.close may leave browser resources. No top-level recovery report is guaranteed. Writes and native operations would occur immediately from top-level `await main()` if imported/executed.

## NATIVEPROBE-002 — Navbar capture is diagnostic

Arguments are width(default360), height640, language English and unread count0; numeric conversion has no explicit finite/integer/range validation. Positive unread count creates a raw bag/index with that many messages; nonpositive returns no extra mail seed. The base seed has two live tagged demo addresses, including a banking/Banking split. It writes `language` and `locale`, not every language preference key, and asks Chrome for the language too. Actual root language is recorded, not asserted equal to request.

After app/floating-nav waits and1.2s, it reads label DOM Range advance versus own/item rectangles, computed font/overflow, canvas width at computed font, dimensions of nav/float/container/FAB, padding, badge text, viewport/document overflow and fit's data-nav-overflow. These are DOM/canvas diagnostics, not screenshot pixel measurement or pass/fail thresholds. Range extent called “ink” does not identify actual raster glyph pixels, and a canvas/DOM difference includes letter tracking the bare canvas measure omits.

It synthetically dispatches mouseenter on the last nav item, waits600ms and reads More if it appears. A missing menu returns `{error:'menu did not open'}` as data; that condition does not explicitly fail the script. It does not click a real menu command or test current keyboard/pointer activation behavior. Main geometry also records discrepancies rather than rejecting clipping/overflow.

Outputs are nav and whole-popup PNGs keyed by width/language, with unread suffix only when positive. A float crop is intersected with viewport extents; negative/zero remaining crop dimensions are not separately guarded. Capturing after the More attempt means the popup screenshot can contain that menu. It logs both paths even if a missing float skipped nav capture. The gallery selects only filenames with integer widths/two-letter language/integer unread, sorts lexically and writes HTML. Other valid requested formats can produce images omitted from the gallery. Caption says unread number plus `+`; that is not proof of exact badge formatting. The “2×” description is not enforced as fixed two-times CSS sizing: images use width100% in their figure. No automatic assertion or baseline image comparison grades appearance.

## NATIVEPROBE-003 — Tag scenarios and mutation evidence

The tag script runs one sequential flow at420×720 popup HTML, fixed English. Case split: two addresses carry banking/Banking in pink/indigo plus shopping on the first; legacy mirrors are included. Color split: three addresses all spell banking, first pink and two indigo, so majority must beat first seen. Third reuses that split and picks Emerald, absent from all banking seed colors. Fixed fixture creation/expiry dates are illustrative, not a lifecycle test.

Navigation uses synthetic mouseenter and `.click()` invoked from page JS, including More, Organize, tabs, merge, confirm, tag chip, swatch and Save. Helper returns a boolean for missing selectors, but many callers do not assert it directly; later waits/state checks may catch absence. Trusted hit testing, tab order, scrim interception and pointer accessibility are **not** verified. The comment excusing DOM clicks is a tooling rationale, not proof those paths work for ordinary users.

It reads all `[data-tag-chip]` nodes without visibility filtering: normalized text/title/computed fill and ink. Preview pills have a different marker and are excluded by current TagPill. It walks from first hub chip to a grid and records column count/card width/height, but these dimensions are not asserted. It only rejects an `@` printed in the grid as duplicated address text, not every possible duplicate usage rendering.

It captures hub/list while the spelling split still exists, confirms the merge, polls40×150ms and reads merged records, then list and mailbox/drawer. It requires one initial merge offer naming banking, confirmation naming both spellings, two retained banking carriers, one exact canonical entry per carrier, legacy tag agreement and one stored color. It does not directly assert every legacy tagColor or unrelated field. The report's final merge-button count is read **after later reseeds and navigation**, not immediately after the first merge; it alone cannot prove that first offer disappeared at its expected time.

Color-only flow polls offer population40×250ms, requires exactly one color offer and no spelling offer, confirms indigo, polls three carriers/one color, reads final records/list and requires the color offer gone and unique stored indigo. The final unique-color assertion is conditional on a nonempty read and does not itself reassert all three carriers survived; the earlier poll's last unsuccessful condition is not independently thrown on exhaustion. Thus it must not be summarized as complete no-data-loss proof for cleanup.

Dialog flow opens from the minority-colored mailbox, polls Save control, parses a global English hint for reach3, reads preview and chosen-swatch attributes, DOM-clicks Emerald, then immediately re-reads preview/tick before Save. There is no awaited Svelte tick/poll between that pick and those reads, so timing failures cannot be inferred to be product inconsistency without reproduction. It saves, polls40×150ms, then explicitly requires all three carriers have exactly Emerald. It checks a single chosen swatch indigo before/Emerald after, preview changes to selected RGB, and preview versus a matching list chip have identical computed fill/ink and trailing numeric usage. It measures attributes/computed styles, not a rendered tick glyph or contrast ratio.

## NATIVEPROBE-004 — Aggregate verdict and current count mismatch

Tag color maps remove trailing digits from text/lowercase and require at most one fill per tag within each scenario. They deliberately do not compare different scenarios to each other. Chip checks across seven captured populations require nonempty lists, positive trailing count equal to the title's number of `@` symbols; banking must show2 in the initial hub/list phases and shopping1 in the hub. The parser is tailored to known English fixtures and decimal suffixes, not all localized numerals or arbitrary numeric tag names.

**Current source conflict:** ResponsiveMailboxTags explicitly passes `showUsageCount:false` to visible compact mailbox pills, retaining tooltips. Current TagPill conditionally renders the usage number only when that flag is true. `MailboxView` uses that component. The script's blanket requirement that every collected mailbox chip show a positive usage number therefore conflicts with an intentional current product display choice. It can encounter a legitimate count-free compact chip; do not change that display merely to satisfy the old probe. The dialog/list usage contracts remain separate.

The script logs report/storage projections and combines all collected problems. On normal completion it closes the context, sets exit1 if problems exist, otherwise prints success. Earlier thrown waits/errors bypass this aggregate verdict. Screenshots document snapshots if run; no reference images are compared. This source review establishes actual checks and their limitations, not fresh passing merge/color/pointer evidence.

## NATIVEPROBE-005 — Acceptance

| Test ID            | Requirement     | Preconditions and steps      | Expected result and boundary                                                                                   |
| ------------------ | --------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------- |
| AC-NATIVEPROBE-001 | NATIVEPROBE-001 | Native browser/build setup   | Cached candidate/default executable, tab-loaded popup, no freshness/native-popup or other-browser proof        |
| AC-NATIVEPROBE-002 | NATIVEPROBE-001 | Error and teardown           | Top-level side effects; no whole-flow finally or guaranteed browser closure on failure                         |
| AC-NATIVEPROBE-003 | NATIVEPROBE-002 | Navbar arguments/mail seed   | Conversion without range checks, finite demo seed; actual locale only recorded                                 |
| AC-NATIVEPROBE-004 | NATIVEPROBE-002 | Geometry/canvas/More metrics | Diagnostics and synthetic hover, no automatic clipping verdict/menu execution                                  |
| AC-NATIVEPROBE-005 | NATIVEPROBE-002 | Image/gallery outputs        | Viewport crop, naming/regex/caption limits, no fixed2× or baseline comparison                                  |
| AC-NATIVEPROBE-006 | NATIVEPROBE-003 | Three tag scenarios          | Case tie, color majority and new dialog color across three carriers, finite fixtures                           |
| AC-NATIVEPROBE-007 | NATIVEPROBE-003 | Mutation gesture             | Programmatic DOM clicks not trusted hit testing or keyboard accessibility                                      |
| AC-NATIVEPROBE-008 | NATIVEPROBE-003 | First merge storage checks   | Two canonical carriers/legacy tag/color, unrelated fields/legacy color not all asserted                        |
| AC-NATIVEPROBE-009 | NATIVEPROBE-003 | Cleanup/hub metrics          | Dimension measurements only, final merge-offer read occurs after reseeding, final carrier preservation limited |
| AC-NATIVEPROBE-010 | NATIVEPROBE-003 | Dialog pick/readback         | Reach3/selected attributes/preview vs chip styles, immediate post-click timing qualified                       |
| AC-NATIVEPROBE-011 | NATIVEPROBE-004 | Count/color population       | Seven nonempty populations, English trailing numeric count vs tooltip @; not all formats                       |
| AC-NATIVEPROBE-012 | NATIVEPROBE-004 | Compact mailbox count        | Old blanket count assertion conflicts with active showUsageCount:false; no app/probe edit                      |
| AC-NATIVEPROBE-013 | NATIVEPROBE-004 | Aggregate verdict            | Logged metrics/problems and exit code only after normal sequence; no fresh run                                 |
| AC-NATIVEPROBE-014 | NATIVEPROBE-005 | Source ownership             | Both full scripts/current responsive-tag owner read, named TagPill/caller corroborated                         |

## Source evidence

Repository-relative evidence: `scripts/nav-shot.ts`; `scripts/tag-merge-shot.ts`; `src/ui/blocks/mail/ResponsiveMailboxTags.svelte`; `src/ui/components/primitives/TagPill.svelte` usage/preview markers and count condition; `src/ui/views/mailbox/MailboxView.svelte` responsive tags caller. Existing native fixture/transport qualifications also apply; these scripts do not use mirror transport.
