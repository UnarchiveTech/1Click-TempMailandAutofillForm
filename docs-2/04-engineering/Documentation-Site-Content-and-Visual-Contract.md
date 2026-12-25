# Documentation-site content and visual contract

**IMPLEMENTED source contract:** complete923-line docs-site/styles.css, all eight published Markdown articles and docs-site/README.md read; named shell/glyph sections of the already fully reviewed docs-build source corroborated. This closes the independent-site styling/input gap. It supplements [site parser/interactions](Supporting-Servers-Docs-and-Release-Tools.md#supporttool-001--documentation-site-parser-and-build) and [production/preview deployment](Deployment-Specification.md#deploy-007--documentation-production-and-pr-preview-workflows). No site build, rendering, browser screenshot or deployment occurred.

## SITEVIS-001 — Standalone reconstruction inputs

| Artifact                                              | Exact contents                                                                                                                 | Qualification                                                                                                                                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Articles.json](documentation-site/Articles.json)     | Eight complete published Markdown strings, canonical slug/label/title order, original byte sizes/SHA-256                       | Source text includes stale claims/typos. Reproduce site content from this data; use authored implementation specs for extension behavior.                                           |
| [Styles.json](documentation-site/Styles.json)         | Ordered136 rule blocks/573 declarations/six media blocks, selector/property/value/important/context hierarchy and source lines | Comments omitted. Serializing this data and reparsing produces exactly the same canonical CSS as parsed source. This is structural equality, not computed-style/pixel verification. |
| [Glyphs.json](documentation-site/Glyphs.json)         | Twelve complete literal inline SVGs: light,auto,dark,search,chrome,firefox,safari,edge,install,demo,close,releases             | Exact graphics from site builder, independent of extension Icon catalog/brand mark.                                                                                                 |
| [Provenance.json](documentation-site/Provenance.json) | All artifact hashes and38 original screenshot paths/copies/hashes/byte sizes/PNG dimensions                                    | All screenshots copied unchanged; source-tree freshness and native current-state fidelity unverified.                                                                               |

Every input/copy is checked against the frozen repository inventory before export. The documentation-only exporter uses CSS parsing and filesystem reads/copies, imports no application module, and writes docs-2 only. It neither refreshes original screenshots nor executes their capture driver. All38 retained PNGs are360×600, total1,372,434bytes; those dimensions are PNG-header evidence, not a new decode/render/comparison result. No app key, live storage or hosting credential is exported.

## SITEVIS-002 — Pages and shell hierarchy

Page order and labels: index→Overview,installation→Installation,mailbox→Mailbox,autofill→Autofill,automation→Automation,settings→Settings,privacy→Privacy,webmcp→WebMCP. Default base /1click/, production origin https://docs.unarchive.tech; index at base root, others at slug/. Base rewriting/canonical/unknown-slug/parser/search behavior remains SUPPORTTOOL-001–003. Site is English; articles do not use the extension's eight-locale engine.

HTML lang=en, UTF-8, width=device-width/initial-scale1, description “1Click temporary email and autofill documentation”; title escaped article title + “ · 1Click”. Header: home link with primary rounded mark containing literal1 and “1Click docs”, then search, Demo, Install, theme buttons. Main grid: sticky aside with “Documentation”, eight ordered links and “GitHub Releases” source link, then main.page-shell > article.content. Footer text “Generated from the 1Click project · UnarchiveTech” links to unarchive.tech. Search JSON, install modal and page scripts follow main/footer as defined by builder. This site brand uses literal1, not the extension's large AppLogo SVG.

Install heading “Get 1Click in your browser”, supporting “One codebase, four stores - pick your browser below.”, named Close dialog control, four ordered store cards with static status text, then footer. The exact store URLs/status and interaction semantics are SOURCE-defined in SUPPORTTOOL-002; they are not live store-availability evidence. Demo remains a2,800ms placeholder toast, independent of the separate website-demo application. Do not wire it to the richer demo just because both exist in the repository.

## SITEVIS-003 — Independent color and type roles

| Role              | Light   | Dark    |
| ----------------- | ------- | ------- |
| primary           | #455d92 | #b4c7ff |
| on-primary        | #ffffff | #172e60 |
| surface           | #f9f9ff | #111318 |
| surface-container | #eef0f8 | #1d1f26 |
| surface-high      | #e2e4ec | #292c34 |
| on-surface        | #191b22 | #e3e2e9 |
| on-surface-muted  | #45464f | #c5c6cf |
| outline           | #767780 | #90919b |

Root color-scheme light by default, shared radius1.25rem. OS-dark media sets dark variables; data-resolved-theme=dark repeats them; later data-theme-mode=light restores light variables with higher specificity than plain root OS media. Actual script keeps attributes in sync, but these CSS conditions are independently authored. No medium/high contrast or Material dynamic accent solver is implemented for this site.

Declared stack Inter,ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif. This stylesheet/head does not fetch or bundle Inter through @font-face/external font link. Actual font depends on installed/runtime fallback. No explicit root font-size is set, so rem depends on browser/user settings; do not silently treat every rem as a guaranteed16px. Body line-height1.65; paragraphs .85rem block margins/muted ink; list indent1.4rem and adjacent-item margin.4rem.

H1 clamp(2rem,5vw,3.2rem),line1.1,tracking−.035em,bottom1rem; H2 1.45rem/1.25,margin2.25rem top/.65bottom; H3 1.1rem,margin1.5rem/.5rem. Brand weight750; sidebar text.94rem, eyebrow.7rem/750/uppercase/tracking.12em; source/footer.85rem. Code.9em on surface-high/.35rem radius with .1em/.35em inset; pre has fixed #20232b/#f4f5fb,1rem inset,.9rem radius and horizontal overflow. Exact remaining type/value declarations are in Styles data, not inferred from extension MD3 tokens.

## SITEVIS-004 — Layout, gutters and responsive constraints

Universal border-box; body margin0/min-width320px. HTML smooth scrolling. Header sticky top0/z30, flex wrapping, gap.8rem/1rem, padding.7rem block and max(1.25rem,(100vw−76rem)/2) inline. Brand nowrap/no shrink, mark2rem square/.7rem radius/gap.6rem. Header actions flex1/autowrap/end align/gap.6rem/min-width0.

Main layout max76rem/centered, grid minmax(11rem,15rem) minmax(0,1fr), gap clamp(1.5rem,4vw,3rem), padding clamp(2rem,6vw,5rem) top/1.25rem sides/4rem bottom. Sidebar sticky top4.6rem. Article max54rem, inset clamp(1.5rem,4vw,3.5rem), radius1.25rem, container fill,1px outline20% and0/1px/2px black8% shadow. Footer max76rem/centered,1.25rem inline and2rem bottom. These are independent web-site gutters, not app .page-inset/.dialog-inset classes.

At width≤860px: header gaps.6rem/actions.5rem, main single column/gap1.25rem/top1.5rem, sidebar static; hide eyebrow/source link, nav becomes wrapping horizontal chips/gap.2rem/.32rem×.75rem inset/999px radius. Active chip surface-high instead of desktop primary13%-mixed container. A later≤860 rule gives search full-width row, flex-basis100%, margin-left0/no max-width. At≤760 header aligns flex-start. At≤560 table min-width22rem/font.82rem/cells.5rem×.65rem; store grid becomes one column and header button side inset.8rem. A narrower-than320 viewport can horizontally overflow because min-width is retained.

## SITEVIS-005 — Navigation, table and search surfaces

Desktop nav vertical gap.15rem; links inset.45rem×.7rem/radius.7rem, neutral muted ink,150ms background/color transition. Hover container/on-surface. Current aria-current page gets primary13% mixed into container/on-surface/weight750. Its selection contract is local CSS, not shared rowSurface/controlSurface.

Table wrapper horizontally scrolls with touch momentum,1px outline20%,radius.95rem/surface/shadow; WebKit scrollbar6px,thumboutline28%/999px. Table width100%/min28rem/font.875rem/line1.5/collapse. Headers.72rem/750/uppercase/tracking.06em/left/nowrap,inset.65rem×.9rem,background surface-high92%. Body cells.6rem×.9rem,top-aligned/wrap-anywhere/muted ink, first column on-surface600/nowrap; last-row border removed/corners rounded. Hover fills cells surface-high55%. Combined border/corner/overflow behavior is exactly the ordered stylesheet; no browser layout test is inferred.

Search flex1 1 260px,max360px/min180px/end margin. Input full width,height2.25rem,side insets2.15rem start/2.2rem end,999px radius,1px outline24%,.9rem font. Focus primary edge plus3px primary18% outward shadow. Left1rem glyph at.7rem; keycap1.35rem high at end.55rem fades on focus-within; clear disc1.45rem at end.45rem. Results absolute left/right0,top100%+.5rem,max-height min(22rem,60vh),scrollY,radius1rem,inset.4rem,z20 and two-layer black shadow. Result rows .65rem×.75rem/radius.7rem/gap.15rem; hover/active same surface-high. Labels.7rem uppercase700, title.92rem/650/1.25, snippet.82rem/1.45 clamped two WebKit lines; highlight primary18% mix. Keyboard matching/ranking/old-NodeList scroll limitation is specified in SUPPORTTOOL-002.

## SITEVIS-006 — Theme controls, buttons, toast and install modal

Theme track surface-high,radius.75rem,padding2px,gap.125rem; each native button1.75rem square,radius.5rem,inline1rem SVG. Primary selection pill absolute top/bottom2px,width1.75rem,radius.5rem,offset2px /2px+1.875rem /2px+3.75rem. Offset300ms cubic-bezier(.34,1.4,.64,1), background200ms; selected ink on-primary; idle on-surface50%; hoverfull ink; pressedscale.95; focus2px primary/offset2px. Active sun/moon glyphscale1.1 and rotate±12°. No arrow-key/roving protocol is invented from their visual grouping.

Header buttons inline-flex,height2.3rem,inset1.05rem,inner gap.45rem,font.9rem/700,999px radius. Primary primary/on-primary, hover primary88%+#000 with primary40% shadow; ghost transparent/outline42%, hover surface-high. Press translateY1px,focus2px primary/offset2px; local100–150ms transitions. These are authored website values rather than extension responsiveButtonLayout fitting or equal-width action group behavior.

Demo toast fixed left50%/translateX−50%,top4.4rem,z60,max-width min(24rem,100vw−2rem),inset.65rem×1rem,radius.9rem,muted.86rem/1.45 and centered. Install backdrop fixed viewport/z100,black45%/blur2px/flex center/1rem gutter,hidden attribute display none; body.modal-open overflow hidden. Modal width min(36rem,100%),max-height min(40rem,88vh),scrollY,padding1.4rem,radius1.25rem,container/outline24%,0/24/80px black35% shadow. Head flex-start/space-between/gap1rem/bottom1.1rem,title1.3rem/1.2/tracking−.01em,description.88rem.

Close disc2rem,SVG1.05rem,neutral high fill; hover outline20%-mixed high,focus2px primary. Store grid two columns/gap.55rem (one≤560); cards surface/border24%,radius.95rem,inset.6rem×.7rem/gap.7rem; hover primary70%-mixed border,shadow0/4/14px black12%,translateY−1px. Store glyph2.5rem,weight750 name,market.74rem; status.66rem/750/uppercase/tracking.02em,outline12% mix,999px radius,.22rem×.5rem inset,end auto margin,gap.3rem,dot.42rem. Live dot#2f9e63/text#1f7a4d (resolved dark#7bd8a9); pending dot#e5a00d/text#9a6b00 (dark#f0bd4e); muted uses outline mix/muted role. No independently certified contrast/touch-target or MD3 compliance claim.

The complete stylesheet contains six media blocks but **no prefers-reduced-motion override**. Smooth scroll, listed transitions and transforms are not automatically disabled here for that preference. Preserve this source distinction; extension motion utilities apply in a different document.

## SITEVIS-007 — Published prose is not active product authority

Exact article content is supplied to rebuild the site faithfully, including “afull”, old field/screen names and static store claims. It must not overwrite source-reviewed application contracts. Concrete contradictions include Settings/Privacy's PBKDF2 wording versus active Argon2id-only backup profile; Autofill's two-tab wording versus actual Profiles/Credentials/Sites hub; Privacy's required <all_urls> claim versus manifest's narrower required hosts plus optional <all_urls>; and promises of never storing/transmitting page content or guaranteed clipboard clearing versus the documented local profile/optional AI/clipboard outcome boundaries. Current source takes precedence. These are documentation discrepancies, not product changes applied by this task.

Published screenshot captions say real unpacked Chrome capture; files are retained source assets. This task verifies their byte identity/dimensions and original generator contracts, **not when/how each stored image was actually captured, whether a capture passed, whether it matches current code, or Firefox/Safari visual equivalence**. The source's store “Published/In review/Packaged/Planned” is text, not current marketplace verification. External links were not visited.

## Retained screenshot reference

All links below point to unchanged copies inside docs-2. Use them as contextual visual references with the provenance limits above.

| Surface              | Light                                                                  | Dark                                                                 |
| -------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------- |
| About                | [Light](documentation-site/screenshots/about-light.png)                | [Dark](documentation-site/screenshots/about-dark.png)                |
| Activity             | [Light](documentation-site/screenshots/activity-light.png)             | [Dark](documentation-site/screenshots/activity-dark.png)             |
| Activity performance | [Light](documentation-site/screenshots/activity-performance-light.png) | [Dark](documentation-site/screenshots/activity-performance-dark.png) |
| Activity recent      | [Light](documentation-site/screenshots/activity-recent-light.png)      | [Dark](documentation-site/screenshots/activity-recent-dark.png)      |
| Activity storage     | [Light](documentation-site/screenshots/activity-storage-light.png)     | [Dark](documentation-site/screenshots/activity-storage-dark.png)     |
| Addresses            | [Light](documentation-site/screenshots/addresses-light.png)            | [Dark](documentation-site/screenshots/addresses-dark.png)            |
| Autofill             | [Light](documentation-site/screenshots/autofill-light.png)             | [Dark](documentation-site/screenshots/autofill-dark.png)             |
| Saved credentials    | [Light](documentation-site/screenshots/autofill-credentials-light.png) | [Dark](documentation-site/screenshots/autofill-credentials-dark.png) |
| Automation           | [Light](documentation-site/screenshots/automation-light.png)           | [Dark](documentation-site/screenshots/automation-dark.png)           |
| Site rules           | [Light](documentation-site/screenshots/automation-sites-light.png)     | [Dark](documentation-site/screenshots/automation-sites-dark.png)     |
| Reader               | [Light](documentation-site/screenshots/mailbox-detail-light.png)       | [Dark](documentation-site/screenshots/mailbox-detail-dark.png)       |
| Mailbox              | [Light](documentation-site/screenshots/mailbox-overview-light.png)     | [Dark](documentation-site/screenshots/mailbox-overview-dark.png)     |
| Organize             | [Light](documentation-site/screenshots/organize-light.png)             | [Dark](documentation-site/screenshots/organize-dark.png)             |
| Filters              | [Light](documentation-site/screenshots/organize-filters-light.png)     | [Dark](documentation-site/screenshots/organize-filters-dark.png)     |
| Labels               | [Light](documentation-site/screenshots/organize-labels-light.png)      | [Dark](documentation-site/screenshots/organize-labels-dark.png)      |
| Settings             | [Light](documentation-site/screenshots/settings-light.png)             | [Dark](documentation-site/screenshots/settings-dark.png)             |
| Appearance           | [Light](documentation-site/screenshots/settings-appearance-light.png)  | [Dark](documentation-site/screenshots/settings-appearance-dark.png)  |
| Autofill settings    | [Light](documentation-site/screenshots/settings-autofill-light.png)    | [Dark](documentation-site/screenshots/settings-autofill-dark.png)    |
| Data settings        | [Light](documentation-site/screenshots/settings-data-light.png)        | [Dark](documentation-site/screenshots/settings-data-dark.png)        |

## Acceptance cases

| ID             | Preconditions / action                                        | Expected documented behavior                                                                                                                                 |
| -------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-SITEVIS-001 | Rebuild standalone site from supplied data.                   | Eight exact article inputs,12 static glyphs,136 ordered rules/573 declarations/six media blocks and38 retained images available without original repository. |
| AC-SITEVIS-002 | Serialize/reparse style data and compare with parsed source.  | Canonical CSS equality; no new computed-style/browser assertion implied.                                                                                     |
| AC-SITEVIS-003 | Compare app/site tokens and site source font loading.         | Independent eight-role palette/rem geometry; Inter fallback stack without bundled/font-fetch guarantee, no app accent/MD3 fitting inheritance.               |
| AC-SITEVIS-004 | Width860/760/560/under320 boundary.                           | Exact single-column/nav/search/header/table/store changes and retained body minimum.                                                                         |
| AC-SITEVIS-005 | OS dark with explicit light or script attributes.             | Ordered root/media/attribute rules; no invented medium/high palette or native pixel claim.                                                                   |
| AC-SITEVIS-006 | Open search/Install or click Demo.                            | Defined separate layers/scroll/size/style; existing scripted interactions and placeholder rather than richer demo navigation.                                |
| AC-SITEVIS-007 | Reduced-motion preference or keyboard/touch audit.            | No site CSS reduced-motion override; visual styling alone does not prove accessibility/touch conformance.                                                    |
| AC-SITEVIS-008 | Use published article claims to implement extension features. | Source-reviewed app specs override stale KDF/tab/permission/clipboard claims; content snapshot retained for site reproduction only.                          |
| AC-SITEVIS-009 | Verify retained screenshots.                                  | Source/copied SHA-256 and360×600 headers match; capture freshness/native browser equivalence remains unverified.                                             |
| AC-SITEVIS-010 | Re-export after source drift or new article/glyph/image set.  | Exporter refuses unreviewed inventory hash/set/schema divergence, writes docs-2 only, does not build/capture/deploy.                                         |
