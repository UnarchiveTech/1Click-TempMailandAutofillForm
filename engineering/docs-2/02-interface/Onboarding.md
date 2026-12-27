# First-run onboarding

Status: IMPLEMENTED from complete `Onboarding.svelte`, `onboarding-actions.ts`, `LanguageSwitcher.svelte`, `LanguageMenu.svelte` and shell adoption callback. SCR-001/002, FEAT-008, REQ-FUNC-008. Provider preparation/adoption/storage semantics are in [Provider and Address Lifecycle](../01-product/Provider-and-Address-Lifecycle.md); this chapter owns visible sequence and interactions. Exact prose comes from `onboarding.*` in the supplied [locale dictionaries](copy/en.json), not paraphrases below.

## ONBOARD-001 — Entry, welcome and language

Mounted state: step1, no selected provider (`''`), not creating, no error. Entry is controlled by authoritative empty address state, not onboardingComplete alone. Shell hides normal navigation; Onboarding is an aria-modal dialog. The welcome-only intro is separately body-portaled and covers measured shell bounds, including header; on missing bounds it covers viewport. A ResizeObserver plus window resize keeps that overlay positioned.

Intro displays only the supplied welcome illustration (`assets/welcome-icon.webp` through asset catalog) at64×64,12pxgap, and localized welcome title on one unwrapped centered line. After1500ms, animate illustration/title together toward welcome body top-center, opacity1→0, for420ms with cubic-bezier(.2,0,0,1). The overlay background becomes transparent during exit; content regions fade in over220ms. On completion remove intro entirely, leaving no visible welcome title or reserved title height; a screen-reader heading remains. Reduced motion skips intro immediately and disables reveal. Interrupted/unsupported animation logs then reveals content. Teardown cancels observer/listeners/timer/animation.

While intro active, underlying first page is inert and aria-hidden. Dialog lifecycle attaches to intro, then first-page root, with root itself as initial focus; it deliberately avoids initially focusing language dropdown. Step change reattaches lifecycle to current root, with no explicit initial target on step2. Body scroll is not locked by this lifecycle; pane owns scrolling.

First-page layout: max-width28rem, centered, full-height/min-height0,12px top padding and region gap12. Top language row is horizontally centered with8pxgap between visible Choose your language and selector. Middle scroll-body contains three cards with8pxbetween cards; each card low surface/radius16/padding12,32pxicon container and20pxglyph,12pxicon/text gap,14pxsemibold title,14pxdescription,12pxsupport text. Card1 lists current configured provider names via locale-aware Intl.ListFormat; card3 includes built-in/optional-AI detection note. No synthetic Demo provider is added to comparison.

Bottom fixed region contains two6pxdots8pxapart, accessible page n of2label, then developer-only-maintenance note with shield, then S-tier ButtonGroup. Import backup uses primaryOutline/upload; Get started uses primary/mail. Import disconnects preparation before opening import; Get started sets step2. Dot indicators are informational, not navigation controls.

Language initialization prefers preferredLanguage→locale if saved, otherwise navigator.language (then languages[0], then en), maps to supported locale and calls shared setLanguage. LanguageSwitcher also subscribes locale and loads saved exact supported code; switching persists both keys and document direction/language. Failure logs/error-toasts. Native-language menu order: English/en/gb, Español/es/es, Français/fr/fr, Deutsch/de/de, 日本語/ja/jp, 中文/zh/cn, العربية/ar/sa, ไทย/th/th. Country values select decorative flagcdn w40 images; they are network images, not bundled flags.

## ONBOARD-002 — Provider comparison and creation

Step2: centered title, scrollable comparison, optional alert error, shared footer information and Back/Create address. Max width48rem. Exactly one table, with110pxfeature column plus one column per configured provider; minimum table width110+106×providerCount, horizontal overflow when needed. Header first cell says temporary provider; each provider column contains native Radio and displayName. No provider is auto-selected by this component. Radio selection clears error; radios and Back disabled while creating. Create disabled until selection and while creating.

Rows, in order:

| Row                | Value source                                                                                               |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| Custom address     | customEmail.supported OR ui.supportsCustomEmail                                                            |
| Renewal            | expiry.renewable                                                                                           |
| Expiry duration    | Positive expiry.duration formatted compact; missing/nonpositive means No expiry                            |
| Multiple instances | multiInstance.enabled                                                                                      |
| Domains            | multiDomain.domains length when nonzero, otherwise literal hyphen                                          |
| Ping               | Best numeric result among current instances; Pinging until result; localized failure explanation otherwise |

Boolean support uses green semantic-success check or semantic-error X, each role img with localized Yes/No accessible label. Table has caption and col/row header scopes. Body cells10pxvertical/8pxinline padding, outline-variant top border, wrapping; values centered. Beneath table show localized note about changing provider through settings/create-button context menu.

Entering step2 probes all providers in parallel: load provider/custom instances, probe, choose fastest numeric ping. Failure classification: all validation failures→DNS explanation when any carries generic network error, else validation; otherwise any unreadable→unreadable, else request. Results update provider maps incrementally. Leaving step cancels UI result application, not underlying network requests. Reentry probes again subject shared ping cache; no automatic selection from fastest result. Numeric reachability does not verify inbox creation/mail authentication (see [Provider Settings](Provider-Settings.md)).

Creation: guard empty provider/in-flight, set creating and clear error; persist selectedProvider, invoke shell create/adopt, then persist onboardingComplete=true. Shell attempts prepared adoption if session available; only explicit unavailable permits fresh create. Commit/storage failure must not silently create another address. On success, best-effort set pending tour and request parent tour start (parent delays450ms). On failure show typed localized creation error/fallback plus retry-with-another-provider hint; finally release creating. Provider preference may already persist if creation fails. If final onboardingComplete write fails after address creation, UI reports failure even though an address can exist; the empty-address shell gate decides subsequent rendering.

Preparation port opens at mount, named onboarding-preparation; sessionId string from messages becomes preparationId. Disconnect clears sessionId/reference. Teardown removes port listeners and disconnects. Import explicitly disconnects; returning from a dismissed import does not reopen the port automatically because connection is onMount-owned. A later creation can fall back to fresh create without prepared session. This is a performance path, not a separate visible mailbox.

## LANGUAGEUI-001 — Shared menu detail

Trigger shows24×16flag, native name and chevron,14pxmedium text,12pxinline/8pxvertical padding; aria-expanded and aria-haspopup=listbox. Menu is208pxwide, body-portaled z50, surface/radius16/elevation2/outline, vertical scrolling. Each language row has16pxinline/12pxvertical padding and12pxgap; selected row has check. Final Request language opens GitHub language-request issue template with prefilled English title; tab-open failure logs/error-toasts.

Placement recomputes on captured ancestor scroll and window resize; initial menu remains invisible until placed.8pxtrigger gap/viewport margin; flips above when below<160and above has more room. Max height formula **floors at160**, caps at360; do not assume strictly bounded height when neither side has160space. Actual horizontal branch uses `rawLeft = inlineEnd ? rect.right−208 : rect.left`, with inlineEnd=(align=end ? rtl : !rtl). Thus default end aligns **left edges in LTR, right edges in RTL**, contrary to its source comment. Preserve actual formula until a separate product correction.

Outside pointer closes. Escape window listener closes but does not consume event or restore trigger focus. Menu has listbox role but language entries are normal buttons with aria-current, not option/aria-selected; no arrow roving or initial focus transfer is implemented in this owner. Selection closes before asynchronous persistence; rejection does not reopen. Do not inherit Dropdown's stronger keyboard contract by assuming every menu shares it.

## Acceptance

| Test ID        | Preconditions and steps                                        | Expected result                                                                                        |
| -------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| AC-ONBOARD-001 | Empty authoritative address state, normal motion               | Welcome icon/title alone,1500ms hold/420ms exit; complete content revealed and visible welcome removed |
| AC-ONBOARD-002 | Enable reduced motion before/during intro                      | Intro ends, content reachable, no retained overlay/animation                                           |
| AC-ONBOARD-003 | Tab at welcome entry                                           | Dialog root/intro focus strategy; language not automatically initial focused control                   |
| AC-ONBOARD-004 | Configure N providers; advance without radio selection         | N+1columns, no selection, Create disabled; provider count does not change feature-column count         |
| AC-ONBOARD-005 | Compare true/false capability with screen reader/color off     | Check/X plus localized Yes/No accessible semantics                                                     |
| AC-ONBOARD-006 | All probes unavailable or a provider responds slowly           | Pinging then keyed diagnostic reason; no fastest-provider auto-selection                               |
| AC-ONBOARD-007 | Creation fails after selectedProvider save                     | Inline localized error, retry enabled, preference may remain changed; no false onboarding success      |
| AC-ONBOARD-008 | Prepared adoption returns commit error rather than unavailable | Do not fresh-create second address                                                                     |
| AC-ONBOARD-009 | Open/dismiss import then create                                | Original preparation disconnected; no onMount reconnection; ordinary create still possible             |
| AC-ONBOARD-010 | Open language menu in LTR/RTL, move ancestor scroll            | Apply actual alignment formula and remeasure; language choice persists or reports error                |
| AC-ONBOARD-011 | Escape language menu above another transient                   | Language closes without consuming event; do not claim exclusive Escape ownership                       |

Fresh screenshots, timing measurements and real provider creation are UNVERIFIED for this documentation task.

Preparation precision: [Navigation and Preparation Support](../03-architecture/Navigation-and-Preparation-Support.md#prephelp-001--port-owned-drafts-and-serialized-provider-creation) defines the port/session/job model, global serial creation queue, first-stored-draft adoption, ordered durable writes, disconnect/expiry cleanup and provider-forget limitations. Constructing multiple job Promises is not evidence of parallel provider creation. Readiness/probe latency, prepared availability and completed durable adoption are separate states.
