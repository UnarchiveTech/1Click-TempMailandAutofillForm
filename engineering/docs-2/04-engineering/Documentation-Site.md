# Public documentation site generation

Status: IMPLEMENTED from complete `scripts/docs-build.ts`, with preview/link-check/deployment context in [Deployment](Deployment-Specification.md). This is the repository's existing public documentation website; it is distinct from `docs-2/`, the native extension and the newer [interactive web demo](Web-Demo-Specification.md). Described store states are **hardcoded published copy**, not verified current store availability.

## DOCSITE-001 — Inputs and output contract

Read top-level Markdown under docs-site/content and copy docs-site/public recursively. Build replaces docs-site/dist, writes stylesheet and .nojekyll, root index.html plus slug/index.html for other pages, and standalone search-index.json. Default base path `/1click/`, overridable by DOCS_BASE_PATH; canonical origin hardcoded `https://docs.unarchive.tech`. pageHref(index)=base, others base+slug+slash. Absolute internal URLs beginning production `/1click/` are rewritten to configured base. No language-versioned output exists in this renderer: HTML language en and static UI English.

Ordered navigation: index/Overview, installation/Installation, mailbox/Mailbox, autofill/Autofill, automation/Automation, settings/Settings, privacy/Privacy, webmcp/WebMCP. Every top-level .md renders even if absent from PAGE_ORDER, but nav uses only the fixed list; unknown slug ordering/labels follow indexOf/fallback rather than automatic menu registration. Last level-one heading supplies document title, default1Click documentation. Page head has description, stylesheet, canonical and escaped title.

No framework markdown renderer is used. Supported subset: paragraphs joined by spaces, levels1–3headings without generated fragment IDs, one-line blockquotes, flat unordered `-`/`*`lists, fenced code escaped without syntax highlighting, pipe tables, inline images/links/backticks/bold. Numbered/nested lists and full CommonMark semantics are not explicitly implemented. Tables split literal pipes and do not interpret escaped-pipe cells. Delimiter alignment marks do not produce alignment styles. Ordinary text is escaped before regex substitutions; this is a trusted repository-content renderer, not the hostile email sanitizer.

Screenshot names ending-light/-darkwithpng/webp/jpeg/jpg/svgproduce theme-shot images with both data URLs; other images are plain lazy images. Data-light/data-darkcounterparts are constructed even if missing; file existence is a separate validation concern. Public prose/screenshots are not freshly captured in this task. Source paths/hashes identify content evidence; this chapter specifies renderer behavior, not a complete copy of the historical website's screenshot pixels.

## DOCSITE-002 — Search and theme

Search index stores slug,label,title,href,first4000characters of stripped rendered body. Embedded application/json uses raw JSON with literal `<`replaced by `\u003c`; HTML entity encoding is not applied to JSON. Client parse failure falls back empty. Case-insensitive substring search ranks title0,label1,body2, stable ties, first8results. Query<1hides, resets active−1, shows slash hint and hides clear. Debounce120ms; focus rerenders current query. Results contain matched label/title, contextual snippet and keyboard hint. Snippet starts55characters before match, ends75after query, otherwise first140, with ellipses; text is escaped/highlighted.

Arrows clamp active position, rerender, attempt scrollIntoView; Enter navigates active link; Escape hides/blurs/reset index. Outside click hides/reset; clear blanks/focuses; slash focuses unless input/textarea/contenteditable or Ctrl/Meta/Alt. Mousemove updates active result class. Nonempty query changes do **not** reset activeIndex, and arrow scroll uses pre-rerender node list, whose nodes are replaced by innerHTML. Thus keyboard highlight/scroll behavior should not be described as proven robust from the source alone.

Theme key docs-theme-mode in localStorage, allowed light/auto/dark default auto. Resolved auto follows OS; apply root data-theme-mode/data-resolved-theme, aria-pressedon mode buttons and swap theme-shot src. Theme script executes before body then reapplies on DOMContentLoaded. Storage failure retains current view application; system scheme listener reapplies stored mode. It does not use extension browser.storage or in-app locale preferences.

## DOCSITE-003 — Header actions and install modal

Header: brand link, docs search, Demo, Install, theme strip. Sidebar nav and source releases link, article and project footer follow. Install opens modal, captures previous focus, removes hidden, adds modal-open body class, sets expanded and focuses **first store link**, though close button precedes it in DOM. Close/backdrop-self click/Escape hide, remove class, restore captured focus. Tab loop wraps first/last a/buttoncontrols; no general outside-focus trap/inert sibling logic is installed. Escape does not prevent propagation. Modal contains title/description, close, four store cards and installation guide link.

| Browser card | Shipped status/tone | Configured link                                                           |
| ------------ | ------------------- | ------------------------------------------------------------------------- |
| Chrome       | Published/live      | Chrome Web Store item oilafkncmnboohnekbnokkifjbnjeecn                    |
| Firefox      | In review/pending   | addons.mozilla.org/firefox/addon/1click-temp-mail/                        |
| Safari       | Packaged/pending    | apps.apple.com/app/1click-temp-mail (no numeric app ID in configured URL) |
| Edge         | Planned/muted       | Generic microsoftedge.microsoft.com/addons/                               |

Each opens target blank/rel noopener and uses inline stylized browser SVG. Values do not establish verified browser-store submission state. Demo button here **only shows a placeholder status toast for2800ms**, reset on repeated click; it does not open the existing separate web demo. Preserve that wiring distinction when reconstructing website and interactive demo.

## Acceptance

| Test ID        | Preconditions and steps                             | Expected result                                                                                             |
| -------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| AC-DOCSITE-001 | Build with default/custom base                      | Fixed nav/root+slug outputs, stylesheet/public/search index copied, internal base URLs rewritten            |
| AC-DOCSITE-002 | Include `<`and quotes in searchable content         | Embedded JSON remains parseable and cannot close script through literal<; raw JSON not entity-escaped       |
| AC-DOCSITE-003 | Search title/label/body terms, clear/outside/Escape | Rank0/1/2,limit8,120msdebounce; dismiss/reset behavior; retain documented stale-index/node-list limitation  |
| AC-DOCSITE-004 | Change light/auto/dark and OS scheme                | Root/theme button states and light/dark screenshot src synchronize; persisted mode independent of extension |
| AC-DOCSITE-005 | Open Install, Tab boundaries, close                 | First store link initially focused; wrap boundary keys; return prior focus; no assertion of full inertness  |
| AC-DOCSITE-006 | Click Demo here versus open interactive demo entry  | Here only2800msplaceholder toast; separate demo remains different delivery surface                          |

The generator was read, not executed: replacing original dist would violate this task's docs-2-only write boundary. [Site content and visual inputs](Documentation-Site-Content-and-Visual-Contract.md) now supply exact articles, CSS, glyphs and retained screenshot bytes. Fresh rendered equivalence remains unverified, separate from source/data completeness and native application reconstruction.
