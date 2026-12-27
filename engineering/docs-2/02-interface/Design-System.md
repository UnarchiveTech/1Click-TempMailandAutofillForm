# Design system

The visual language is Material Design3 inspired with product-specific navigation, density, optical alignment and responsive action fitting. Reproduce **implemented values**, not generic MD recommendations. Source declarations and component-local values are distinguished below. Fresh rendered comparison remains [GAP-002](../05-traceability/Documentation-Gaps.md).

## Exact declarative inputs

[`Design-Tokens.json`](Design-Tokens.json) contains 1,542 extracted CSS declarations with file, line, selector, at-rule context, property, value and importance. It includes shared tokens **and** local component styles; a local value must not be promoted to a global rule without its selector/context. [`Constant-Catalog.json`](../03-architecture/Constant-Catalog.json) includes geometry constants. Utility classes on markup are supplemental evidence in component/screen analysis; the declaration catalog is not the generated Tailwind stylesheet.

[`copy/`](copy/en.json) supplies actual UI copy for en/ar/de/es/fr/ja/th/zh. [`Asset-Catalog.json`](Asset-Catalog.json), [`Icon-Assets.json`](Icon-Assets.json), [`Icon-Variants.json`](Icon-Variants.json), and [`assets/`](assets/icons/icon128.png) supply public declarative visual assets. The supplemental icon catalog records chevron directions/path, aliases and outlined/filled navigation pairs; a count of SVG literals alone is not the full vocabulary.

## DS-001 — Color roles and themes

Six explicit palettes: light-standard, dark-standard, light-medium, dark-medium, light-high, dark-high, applied by root data-theme. User mode light/system/dark resolves against prefers-color-scheme; contrast standard/medium/high selects suffix. Toggle order light → system → dark → light. Custom seed accent lazy-loads the Material color solver with contrast numeric0/.5/1. Clearing custom seed removes inline `--md-*` properties so stylesheet defaults apply. Theme colors needed by content UI are mirrored to storage after application.

| Role                    | Light standard    | Dark standard     | Use                                             |
| ----------------------- | ----------------- | ----------------- | ----------------------------------------------- |
| primary/on-primary      | #4c662b / #ffffff | #b1d18a / #1f3701 | Main actions/applied controls                   |
| primary-container/on    | #cdeda3 / #354e16 | #354e16 / #cdeda3 | Tonal emphasis                                  |
| secondary/on            | #586249 / #ffffff | #bfcbad / #2a331e | Secondary filled action                         |
| secondary-container/on  | #dce7c8 / #404a33 | #404a33 / #dce7c8 | Rows/tonal controls, adjusted by state contract |
| tertiary/on             | #386663 / #ffffff | #a0d0cb / #003735 | Alternate semantic emphasis                     |
| tertiary-container/on   | #bcece7 / #1f4e4b | #1f4e4b / #bcece7 | Alternate tonal surface                         |
| error/on-error          | #ba1a1a / #ffffff | #ffb4ab / #690005 | Destructive/failure                             |
| background/surface      | #f9faef           | #12140e           | App foundation                                  |
| on-surface              | #1a1c16           | #e2e3d8           | Main content ink                                |
| surface-variant/on      | #e1e4d5 / #44483d | #44483d / #c5c8ba | Secondary content surfaces/ink                  |
| outline/outline-variant | #75796c / #c5c8ba | #8f9285 / #44483d | Borders/dividers                                |
| success/on              | #306b25 / #ffffff | #96d783 / #013a00 | Positive status                                 |
| warning/on              | #795900 / #ffffff | #f3bf48 / #402d00 | Warning status                                  |

Light surface containers lowest/low/default/high/highest: #ffffff/#f3f4e9/#eeefe3/#e8e9de/#e2e3d8. Dark: #0c0f09/#1a1c16/#1e201a/#282b24/#33362e. Other palettes/fixed/inverse/scrim tokens are exact in the declaration catalog; do not approximate them from these two palettes. Basic scrim is black role32%, modal scrim40% mixed with transparent. Current centered ModalDialog uses basic scrim; BottomSheet uses modal scrim. Contribution prose calling every modal40% is not the source behavior.

Evidence: `src/styles/theme.css`; `src/styles.css`; `src/features/theme/theme-actions.ts`; `src/utils/theme/theme-generator.ts`.

## DS-002 — Typography

Root16px. Body stack: Roboto, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, Helvetica Neue, Arial, sans-serif. This is a fallback stack; do not assume a bundled Roboto font file exists. Antialiasing/text rendering optimizeLegibility; body defaults14/20, weight400, tracking.25px.

| Role                        | Font/line px at root16 | Weight      | Tracking px |
| --------------------------- | ---------------------- | ----------- | ----------- |
| display large/medium/small  | 57/64;45/52;36/44      | 400         | −.25;0;0    |
| headline large/medium/small | 32/40;28/36;24/32      | 400         | 0           |
| title large/medium/small    | 22/28;16/24;14/20      | 400;500;500 | 0;.15;.1    |
| body large/medium/small     | 16/24;14/20;12/16      | 400         | .5;.25;.4   |
| label large/medium/small    | 14/20;12/16;11/16      | 500         | .1;.5;.5    |

Tailwind mapping is deliberately overridden: text-xs12,sm14,base16,lg22,xl24,2xl28,3xl32. Do not recreate Tailwind's default18px text-lg. ui-support maps body-small; ui-label maps label-large; ui-row-primary maps title-small. Dialog heading uses Title Medium in compact density (16/24px, weight 500, tracking .15px) and Title Large in roomy density (22/28px, weight 400, tracking 0). Description remains Body Medium in both. Button and navbar fitters have separate constrained scales; navbar can reach10px as an explicit exceptional floor.

Navbar locale reference scale: de/fr.88, es/ar.90, ja/zh/th.95, otherwise1. In-app locale also controls date/time and direction. A locale-dependent reference font does not mean arbitrary body copy should shrink.

Evidence: `src/styles.css`; `src/utils/i18n/locale-font-scale.ts`; shared spacing sheet.

## DS-003 — Outer spacing, scroll and shapes

The account selector is a deliberate compact exception: its card uses an 8px inline inset, with section tabs above search.

**Current source values:** page inset 8px on each side in both narrow and wide helpers. Dialog inline inset 16px; viewport inline gutter 8px. Do not use older historical 12/16px page or 24px dialog-inline figures. Each dialog surface resets its own density variables, including nested dialogs. It starts compact until measured. Roomy requires both the dialog's `clientWidth >= 480px` and available viewport height `>= 720px`; available height is `visualViewport.height` with `innerHeight` fallback. This is based on actual surface size, not popup/app identity. Resize observations and window/visual-viewport resize update the attribute; teardown restores the prior attribute and removes listeners.

| Dimension                                    | Compact/default |     Roomy |
| -------------------------------------------- | --------------: | --------: |
| Centered surface block inset                 |            16px |      24px |
| Layout/content-stack gap                     |            12px |      16px |
| Form gap                                     |            16px |      24px |
| Header internal gap                          |             8px |      12px |
| Action-row additional offset                 |             4px |       8px |
| Body-to-actions total with normal layout gap |            16px |      24px |
| Sheet body/footer block inset                |            12px |      16px |
| Section / field gap                          |       8px / 4px | 8px / 4px |

The explicit `dialog-compact` class fixes layout/form gaps to 12/16px even on a measured roomy surface; it does not override the title variables. A dialog field grid becomes two equal columns at a **dialog container width** of 480px, independently of the height requirement for roomy density. Scrollbar compensation aligns header/body/footer edges using measured space and scroll-edge variables.

Shape tokens: extra-small4,small8,medium12,large16,extra-large28,full9999px. Rounded utility mapping is nondefault: rounded-xs/sm4,md8,lg12,xl16,2xl28,3xl32. A Btn's rounded-xl is therefore16px, not an assumed12. Component-local values (navbar28/36 radii, stacked action8 radius) retain their own roles.

Density expanded: vertical8/inline12, row minimum48px. Minimized: vertical4/inline8, row minimum44px. Do not equate row minimum with actual content height. Scrollbars are thin; WebKit geometry6px; thumb primary60%, hover solidprimary; momentum scrolling and overscroll containment apply to overflow panels.

Shared centered modal width tiers xs320,sm384,md448,lg512,xl/2xl560px maximum; minimum280px; max-height viewport−32px; full variant adds8px margin. Body alone scrolls by default; header/progress/footer stay fixed. Bottom sheet uses sm/md/lg/full widths, top-rounded28px, max-height85vh, handle40×4px with8px top/4px bottom surrounding space; body/footer use the density-dependent block inset above and shared inline16. Dialog title wraps by default in ModalDialog; standalone BottomSheet default truncates unless wrapTitle is set. These differing defaults are intentional facts to preserve.

Evidence: `src/styles/scroll-gutters.css`; `src/utils/ui/dialog-density.ts`; `src/utils/ui/dialog-lifecycle.ts`; ModalDialog/BottomSheet markup; `src/styles.css`. Existing acceptance evidence: `tests/unit/utils/dialog-density.test.ts` checks threshold boundaries and listener/attribute cleanup; it was inspected, not executed for this documentation task.

## DS-004 — Responsive action row

ButtonGroup fills its content width, one nonwrapping row, default tierS locked for its mounted lifetime. It owns grouped child dimensions. Standalone Btn size defaultsmd40px high/16px side padding/14px text; sm32px/12px/12px; lg20px side and10px block padding/14px text. Group tiers override these.

`deferUntilVisible` defaults false. Activity event rows opt in: retain CSS tier
and mounted keyboard controls, starting the same responsive fitting on first
intersection/focus/pointer down. Keep it active thereafter; destroy observers
and fitting with the group. Browsers without IntersectionObserver fit at once.
See [PERF-NAV-003](../04-engineering/Brave-Navigation-CPU.md#perf-nav-003--fit-offscreen-activity-actions-when-needed).

| Tier | Font | Height | Side padding | Inter-button ceiling | Icon | Icon–label gap | Floors font/icon/pad/gap |
| ---- | ---: | -----: | -----------: | -------------------: | ---: | -------------: | ------------------------ |
| XS   |   14 |     32 |           12 |                    8 |   20 |              4 | 12/16/4/3                |
| S    |   14 |     40 |           16 |                   12 |   20 |              8 | 12/16/4/3                |
| M    |   16 |     56 |           24 |                    8 |   24 |              8 | 14/20/8/5                |
| L    |   24 |     96 |           48 |                    8 |   32 |             12 | 16/24/12/8               |
| XL   |   32 |    136 |           64 |                    8 |   40 |             16 | 24/32/16/11              |

Fit equal-width buttons only if every natural button fits its share. Otherwise preserve natural widths and distribute spare width equally to buttons, not after the last button or between buttons. Under overflow, reduce side padding equally in2px steps while it remains at least1.75×icon gap; then couple icon gap to round(pad/1.75), clamped to tier gap floor. Typography compresses at discrete steps only (XS/S14→12,M16→14,L24→16,XL32→24), with icon relation2×font−8 for XS/S/M and font+8 for L/XL. Padding/font threshold.75 determines when the next typography checkpoint occurs. Remeasure after each change.

At every fit state, inter-button gap is `min(authoredGap,tierGap,max(4px,.75×currentSidePadding))`. Preserve a smaller authored gap (including footer8px); the4px floor does not enlarge a deliberately smaller gap. Disable distributed justify spacing. Only after all tier floors are exhausted may labels truncate. Stacked drop targets keep their taller56px hit area, icon above label,6px block padding,8px radius. Refit on resize/content mutations and fonts ready/loadingdone; schedule a settling frame. Restore original spacing as width grows. Fitting is not a change of tier.

Btn variants: primary,secondary,outline,ghost,danger,dangerOutline,warning,warningOutline,tertiary,primaryOutline,tonal,warningTonal,surface, all tied to semantic color/ink pairs. Busy/loading disables activation; click propagation stops; native type defaultsbutton. A div drop target supplies rolebutton, tabindex and Enter/Space activation.

Evidence: `src/utils/ui/responsive-button-layout.ts`; `src/ui/components/composites/ButtonGroup.svelte`; `src/ui/components/primitives/Btn.svelte`.

## DS-005 — State layers and rows

Action hover overlays currentColor8%, pressed12%, focus2px currentColor inset outline. Do not dim/brighten all descendants to express the primary shared action state. Disabled Btn opacity.5 and pointer suppression. Native radio/checkbox owns activation; adjacent decorative state disc supplies hover/focus/press cues. Checkbox unselected hover/focus uses on-surface8/12%, press primary12%; selected press on-surface12%.

Row precedence: selected > active > highlighted > unread; emit at most one state. Resting hover secondary-container30%, press70% (excluding selected/active/highlighted). Selected fill secondary-container with palette overrides: light-standard56% container mixed with on-container; dark-standard88%. Active default60% container transparent, light-standard64% mixed with on-container, dark-standard92% mixed with on-container, dark-high40% transparent. Highlight primary50%, dark28%; unread primary8%. Selected/active ink derives from core, metadata85%, icon70%; light-standard selected core on-surface. No row-state box shadow/bar/rim. Keyboard cursor2px inset outline, using row ink over filled states.

Applied controls use solid primary/on-primary/border primary; idle hover neutral on-surface8% gradient over resting fill, press14%. Applied fill/border excludes idle wash. Underline variant uses primary ink plus inset2px bottom bar; border variant changes border only to preserve favicon content. State CSS is unlayered to beat Tailwind utility fills.

Evidence: `src/styles/row-surfaces.css`; `src/utils/ui/row-surface.ts`; `src/styles/action-controls.css`.

## DS-006 — Navigation and avatars

Wide layout threshold800px in app/sidepanel; popup always narrow. Horizontal split threshold1280px; intermediate split is vertical. Navbar fallback thresholds400/440/520px, but measured translated labels determine actual membership after measurement. Canonical order: Mailbox,Addresses,Autofill,Organize,Automation,Activity,Settings,About. User order overrides after repair. Fixed primary preference auto/1/2/3 controls overflow.

Floating inset15px per side, nav-to-FAB gap6px, FAB minimum36px plus4px scale headroom, bottom10px. Available group width is pane width−30px; shared strips use this same span. Nav items are adjacent: no6px inter-item gap. Side padding starts14px and can reach4; font reference14, minimum10, weight700; icon18/14×font and active icon–label gap3. Item radius28, island36. Current rendered NavIconIndicator places count/dot on the icon's upper-right quarter; count circle is half the icon size with fitted digits and99+cap. Older14px-high/9px-font label-badge constants and glyph-placement helpers remain in measurement code; they are not the current rendered badge contract. [Navigation and Layout](Navigation-and-Layout.md) distinguishes membership reserves from actual fitting/indicator markup.

Avatar tiers: xs16,sm20,md24,lg28,xl32,row36px. All list-leading avatars use row. Avatar defaultsm. [Favicon and Avatar Behavior](Favicon-and-Avatar-Behavior.md) specifies guarded fetching, local data-image rendering, cache/mirror/revalidation and fallback state. Identity default uses a check overlay. Address-row avatar ticks reflect bulk selection; do not infer a separately implemented active-mailbox tick from the design intent (GAP-029).

Icon uses inline currentColor SVGs. Chevron is a shared path rotated by direction; RTL composes mirroring with rotation. Navigation pairs use official filled for active and outlined for inactive; sparse variant fallback uses the catalog glyph. Unknown icon renders no glyph (debug builds can mark missing). Do not synthesize filled variants by adding stroke/fill to the same outlined geometry.

Evidence: `src/utils/ui/nav-layout.ts`, `breakpoints.ts`, `avatar-size.ts`, `icon-variants.ts`; `Icon.svelte`.

The `Icon.svelte` geometry catalog, chevron direction table and legacy `gitHub`
alias initialize once in the Svelte module context. Each mounted instance keeps
its own name/class/filled/rotate props, rendered SVG and probe state; there is
no shared DOM node. Sharing constant geometry avoids allocating a whole catalog
for every icon in a newly mounted list. All glyph paths and variants remain
unchanged. See [navigation CPU evidence](../04-engineering/Brave-Navigation-CPU.md).

## DS-007 — Motion, elevation and layers

Motion tokens: fast120ms,medium200ms,slow280ms; easing cubic-bezier(.2,0,0,1), spring cubic-bezier(.34,1.4,.64,1). Overlay/menu/dialog/strip/selection/mail-row/count/star/drop/pull states have source-defined keyframes in Design-Tokens. Reduced motion zeros shared duration tokens and disables named animations/transitions. Onboarding's separate1500ms hold/420ms exit/220ms content reveal is specified in the lifecycle document. Entry animations do not retain transform; row exit can retain its terminal state.

Elevation0 none;1–5 are explicit paired black shadows recorded in Design-Tokens, mapped to shadow-xs/sm1,md2,lg3,xl4,2xl5. Modal/sheet uses level3. Overlay layers: chrome30,address selector40,menu/split50,nav/marquee100,account menu110,submenu120,marquee border140,offline2000,toast9000,dialog10000,dialog menu10001,tour10050,tooltip100000,viewport restriction110000. Page-injected overlays are a separate document: buttons10000,chips10001,overlay2147483645,tooltip2147483646,popup2147483647.

Portal and stacking context matter as much as z-index. Centered modal normally portals to body; trigger-aware modal can portal to its split-pane container. BottomSheet always body-portals. Flyouts that must clear chrome use viewport placement and reposition on scroll/resize. Decorative full-cover pseudo-elements must not receive pointer events.

Evidence: `src/styles.css`; `src/utils/ui/elevation.ts`; `src/utils/ui/portal-layers.ts`; modal shells.

## Visual acceptance

At360px popup,420px sidepanel,800–1279px vertical split,1280px+ horizontal split: compare equal outer control edges, retained footer controls, overflow/fitting, live/archived/selected/disabled states, all six palettes, RTL and widest translations. Assert computed values and screenshots together. A stylesheet value alone does not prove a rendered title is unclipped or optically centered.

## DS-008 — Dynamic accent recipe and theme application

Default seed is #63A002. Active custom generator is a vendored port identifying reference @material/material-color-utilities **0.4.0**, Apache-2.0, Google copyright, using HCT/CAM16, HctSolver, TonalPalette and DynamicColor with **2021** specification, TONAL_SPOT variant and phone platform. The reference compatibility claim is stated by source; no independent exhaustive parity run occurred here. Reproduction can use that precise reference contract rather than substituting arbitrary modern theme defaults. Deep arithmetic parity of the trimmed port remains an explicit evidence gap.

Convert #RRGGBB or #AARRGGBB into ARGB; other lengths throw. Source parser uses parseInt after length check, not a full hex-character validator. Convert generated result to uppercase #RRGGBB. Scheme clamps requested contrast to [−1,1]; exposed settings use0/.5/1. From source HCT hue h, create palettes primary(h,36), secondary(h,16), tertiary((h+60) modulo360,24), neutral(h,6), neutralVariant(h,8), error(25,84). Tone resolution uses the 2021 DynamicColor contrast curves and tone-delta/background rules, not a fixed swatch for every contrast. Tonal palette caches per requested tone and specially averages RGB from tones98/100 for yellow hue[105,125) at tone99.

Map dynamic roles to CSS: primary/onPrimary/primaryContainer/onPrimaryContainer and equivalent secondary/tertiary/error groups; background/onBackground; surface/onSurface/surfaceVariant/onSurfaceVariant; outline/outlineVariant; surfaceContainerLowest/Low/default/High/Highest; inverseSurface/inverseOnSurface/inversePrimary; shadow/scrim; surfaceBright/surfaceDim. surface-tint intentionally maps resolved primary, not a separately resolved surfaceTint. Generator does not write the fixed-role variables declared in static theme CSS, so they continue to come from the selected base palette.

Success and warning are application additions: separate TonalPalette(hue142 or85, chroma=min(sourceHct.chroma,48)). For contrast c, dark tone=80+10c, light tone=40−20c; dark on-tone=max(0,20−10c), light on-tone100. Both async and sync entry points use the same mapping. applyThemeFromSeed writes every returned property inline. generateThemeCSS outputs only standard-contrast light [data-theme="custom"] and dark [data-theme="dark"] blocks; these export selectors are not the active root's light-standard/dark-standard naming convention.

Theme actions set root data-theme to resolved light/dark plus contrast, then schedule color mirror after50ms; the timer is not retained/cancelled by that helper. System mode reads current matchMedia value. Custom application reads current root attribute, lazily imports solver, generates/writes inline roles and synchronizes. Empty custom color removes **all** inline --md- properties before sync; reapplyCustomColor(empty) does nothing, so callers needing removal invoke applyCustomColor(empty) explicitly. Mirror enumerates only keys of the generated content-default palette, reads inline before computed, trims nonempty values and retries storage write; mirror failures are swallowed. This mirror can disagree temporarily with root during asynchronous generation.

Toggle/direct-mode/contrast action updates local state and DOM, reapplies nonempty custom seed, then persists preference. Persistence failure returns false; controller restores previous state and reapplies active theme. Solver/import failure occurs before persistence catch and can reject rather than return false. No request-generation token serializes rapid accent changes. Controller's system-change listener applies base root palette only; it does not itself regenerate a nonempty inline seed. Its external settings sync reads only mode/contrast, validates vocabulary and reapplies with current custom-color accessor. Initial restore defaults system/standard for invalid/missing storage. Callers own their own errors and cross-window subscriptions.

AppLayout optionally chooses per-address accent before global seed, keyed by address ID then address; missing configured color can be generated/persisted, fallback global or #4c662b. Its local last-applied-color guard avoids reapplying an identical seed. This path is separate from the controller, so a rebuild must preserve both precedence and their separate trigger conditions.

Evidence: complete features/theme/theme-actions.ts, layout/use-theme.svelte.ts, utils/theme/theme-generator.ts and, in the subsequent helper pass, all2,209lines of material-color-utils.ts; AppLayout accent/controller sections. [Color Solver](../03-architecture/Color-Solver.md) now specifies conversion, gamut solving, contrast, role tables and cache distinctions. Full theme-generator.test.ts reviewed: output selectors, contrast changes, seed differences and equality of static content default with same local solver. Those tests are not an independent upstream parity oracle or new visual execution.

| ID           | Preconditions / action                                                                  | Expected current behavior                                                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-THEME-001 | Generate same seed with dark/light and contrast0/.5/1; compare default content palette. | Defined 2021 Tonal Spot roles plus success/warning recipe; sync/async same mapping; static content default corresponds to default light/standard.          |
| AC-THEME-002 | Persist mode/contrast fails versus solver import fails; clear accent.                   | Controller reverts false persistence result; solver failure may reject; explicit empty application clears inline roles, empty reapply does not.            |
| AC-THEME-003 | Change system mode with inline custom seed or rapidly choose seeds.                     | Base listener itself does not regenerate custom colors; no local generation arbitration; mirror delay/failure does not guarantee atomic theme persistence. |

## DS-009 — Color adapters and per-address accent allocation

rgbToHex is a narrow string adapter: empty/unmatched→#000000, strings starting hash or var( pass through unchanged. Match integer RGB/RGBA channels, comma or space separators, integer percentages; optional alpha ignored. Regex is not a general CSS parser or full-string color validator. Percentage rounds×255/100, integer channels clamp0..255, computed output lowercase padded hex. Already-hex strings preserve original spelling/case. No decimal/negative-channel/color-space syntax is inferred from modern CSS support elsewhere.

getContrastColor expands three-digit hex, otherwise reads first six characters after replacing first hash. Parse failure/exception→#ffffff; weighted byte sum299R+587G+114B strictly>128000→#1a1c16, otherwise#ffffff. This YIQ threshold is not WCAG contrast-ratio calculation. getTagInkColor first strictly accepts trimmed three/six-digit hash form, then maps white answer to var(--md-on-primary), dark to var(--md-on-surface); invalid→on-primary. hexToRgba uses strict trimmed hash3/6, outputs rgba(R,G,B,alpha) or empty, **does not clamp alpha** despite doc comment. hexToHue accepts trimmed optional-hash3/6, rejects malformed/grayscale, computes RGB-sector hue then rounds normalized degrees; rounding can produce360 near the boundary rather than always0..359. hslToHex wraps hue, clamps ordinary finite saturation/lightness0..1, standard six sectors and rounded lowercase bytes; no explicit nonfinite input rejection.

Address-color map read/write uses per-key intra-context updateStoredObject plus string-record parser. getAddressColor with no address/ID returns custom seed or#4c662b; prefer truthy ID entry, then exact-case legacy address entry. When migrating to ID, updater rechecks current[address] or captured legacy value, sets ID and removes address key. Return legacy immediately before async persistence. This migration can overwrite an ID color written after initial lookup because updater does not preserve a newly appeared current[id]. No case-folding, own six-digit validation or external lock in this helper.

For new color, derive valid nongray hues from **all map values**, not only live records. Draw integer hue0..359 with Math.random; resample at most100times while circular distance to any hue<30degrees. After cap use last draw even if conflicting. Generate HSL(h,.6,.45), persist under ID else address via supplied callback, return immediately. No promise/busy/error acknowledgement or crypto-random requirement for this decorative selection. AppLayout's actual storage-change map filter and seed application are in STATE-014/DS-008; they are not validation added to this allocator.

Evidence: complete utils/theme/color-utils.ts and features/settings/address-color.ts; AppLayout accent derivation/update callback. Full color-utils.test.ts read: RGB/percent/space conversion, hash passthrough, HSL sectors/clamp and tag palette ink. A test titled “returns lowercase hex” asserts uppercase passthrough for already-hex input; its title does not override its assertion or code.

| ID           | Preconditions / action                                                                         | Expected current behavior                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-THEME-004 | Convert RGBA/percent/hash/invalid strings, invalid alpha, gray hue and YIQ boundary.           | Exact adapter grammar/passthrough/rounding; alpha preserved without clamp; grayscale null; strict YIQ comparison and theme-token tag ink.                   |
| AC-THEME-005 | Allocate saturated crowded address colors; migrate legacy while ID appears; persistence fails. | Bounded random retries can still conflict; all stored hues considered; ID migration can overwrite concurrently added ID; return does not await persistence. |

## DS-010 — Branding lockup and exact mark

Complete `src/ui/components/icons/AppLogo.svelte` read. [brand-mark.svg](assets/brand-mark.svg) supplies its exact static inner graphic/transform/clip/style geometry in a standalone24px wrapper; [Brand-Asset.json](Brand-Asset.json) records source/artifact hashes and extraction scope. This is a supplied public graphic, not a copied application implementation. It is distinct from the13-name content SVG helper's small logoMark. Public PNG extension icons and welcome illustration remain in [Asset Catalog](Asset-Catalog.json).

AppLogo props: compact=false, showTitle=false, iconSize omitted. Normal icon24×24, compact20×20; explicit iconSize overrides width/height with that numeric pixel value and no independent runtime clamp. Root is horizontal flex, centered items, transition-all300ms/ease-out/min-height0. SVG is decorative aria-hidden and shrinks none, same300ms transition. No component-local reduced-motion override appears; global/caller rules remain separate.

Show text when !compact OR showTitle. Brand name literal **1Click**, bold system-ui/sans-serif, tight tracking, line-height1, inline-start margin2; normal16px, compact14px before locale/global overrides. Show subtitle only when !compact AND !showTitle:1px vertical divider, self-stretch/min-height20px, horizontal margins6; then literal two-line “Temp Mail &” / “Autofill Form”, on-surface-variant, system-ui/sans-serif, label-small11px, tight leading/semibold. These literals are active branding copy; do not incorrectly describe them as translated locale keys. Neither click navigation nor accessible control naming belongs to AppLogo; the wrapping button/link owns them.

Graphic viewBox900×900; clip x10/y10/880square with100corner radii, fixed id squareClip. Internal group translates450,487.5 then scales.873 then translates−450,−450; nested SVG at25,120 sized850×660, viewBox60,100,1080,670. Path fill on-surface fallback#1c1b1f, no stroke/evenodd. The supplied SVG preserves exact path, avoiding an approximate redraw. It retains fixed clip ID, not a per-instance generated ID; multi-instance browser fragment behavior is not independently tested here. Standalone asset does not reproduce reactive outer classes, displayed text or user interaction by itself.

| ID           | Preconditions / actions                                              | Expected current behavior                                                                                                                               |
| ------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-BRAND-001 | Default, compact, showTitle and explicit iconSize combinations.      | 24/20or explicit icon box; text iff !compact OR showTitle; subtitle iff !compact AND !showTitle.                                                        |
| AC-BRAND-002 | Render standalone mark beside content helper logo and extension PNG. | Use exact supplied mark geometry for AppLogo; do not substitute unrelated compact glyph or infer all branding assets are identical.                     |
| AC-BRAND-003 | Inspect branding text, wrapper and motion/accessibility.             | Literal brand/tagline with defined fonts; SVG decorative; wrapper owns navigation/name; local300ms transition is not itself a reduced-motion guarantee. |
