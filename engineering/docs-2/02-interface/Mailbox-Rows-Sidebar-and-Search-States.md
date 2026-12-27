# Mailbox rows, sidebar regions and search states

Status: **IMPLEMENTED** in active source. This contract supersedes the earlier
mailbox bracket-prefix/hover behavior and logo-row sidebar collapse placement.
It does not change stored messages, navigation identifiers or user preferences.

## REQ-UI27-001 — Mailbox row hierarchy

Both ordinary and cross-mailbox search rows have two leading layout columns:
the existing 36px avatar/select control and a flexible content column. Content
begins with the website/brand or personal sender name, without added brackets,
and the existing MailTimestamp at the trailing edge. Its offline icon, unread
dot, tooltip, clock-format setting and ticking behavior remain owned by that
component.

The next region contains a flexible text column and the existing star button.
Text begins with the decoded original subject, then the existing body preview
and existing conditional badge row in the ordinary list. Compact cross-mailbox
rows retain their subject-only detail region. The star never participates in
the first brand/timestamp row's width calculation. Fine-pointer idle stars
reclaim their width; hover or focus within the row reveals the same 24px control
with its existing animation. Coarse pointers keep it visible. Reduced-motion
behavior and star event isolation are unchanged. Expanded subject alignment
remains justified on hover.

`emailListSenderName` reuses the existing exact-input WeakMap entry used by
`emailListSubject`. Personal-mail domains resolve to the sender display name or
address; website senders retain domain-checked local brand evidence. No network
request is made to render the sender. The source subject is not edited, even
when it already names the brand or is empty. Existing `MailSubject` consumers
retain prefix behavior by default; mailbox rows explicitly set
`showBrandPrefix=false`.

Evidence: `MailboxView.svelte` (both row renderers), `MailSubject.svelte`,
`mail-subject.ts`; `mail-brand-domain.test.ts`, the brand/star journey in
`workspace-reputation.e2e.ts`.

## REQ-UI27-002 — Sidebar regions

The top branding row contains the app logo only, followed by the existing
contextual create/action control and primary navigation. Activity (`analytics`),
Settings and About form the bottom utility region, with an outline-variant
divider above and below. Membership, translations, icons and custom ordering
still come from the shared navigation layout: partition existing destinations
into primary and utility groups without creating duplicate routes. Order within
each group retains the user's navigation order. Expanded settings submenus and
their original disclosure, drag and keyboard behavior remain available.

The destination container is a scrollable flex column. The first utility group
takes the remaining space above it; when content is taller than the viewport,
navigation scrolls rather than overlapping the fixed footer. Footer controls
follow in this order: optional Open full page, language/theme preferences,
collapse/expand. The expanded collapse button includes its localized label;
the rail uses its existing accessible icon-only button. Minimised-density
expansion still changes density and clears manual collapse when necessary.

Expanded preferences center the language trigger and horizontal theme control
with a 4px CSS gap. The collapsed rail stacks a flag-only language trigger above
the existing vertical theme control. Width remains 104px for fine pointers and
128px for coarse pointers. Both physical sidebar positions remain supported.

Evidence: `SidebarNav.svelte`; `mailbox-sidebar-refresh.e2e.ts`,
`sidebar-time-archive.e2e.ts` and existing sidebar navigation journeys.

## REQ-UI27-003 — Local language flags and rail menu

`CountryFlag` is a decorative local SVG primitive, with `country` and optional
`class` props. It paints artwork for gb/es/fr/de/jp/cn/sa/th; an unknown country
uses a neutral globe rather than a wrong national flag. It has no external
image request or dependency on regional-indicator emoji support. LanguageMenu
uses it in compact/full triggers and every option. The language catalogue
continues to derive from registered locale codes and LanguageSwitcher's metadata.

New optional LanguageMenu/LanguageSwitcher props are `flagOnly=false` and
`placement='auto'|'right'` (default auto). Compact expanded triggers display flag
and upper-case code; rail triggers use flagOnly and keep their localized
accessible language name. With right placement the body-portaled 208px menu
starts 8px to the physical right when it fits; otherwise it flips left. Both
axes are clamped with an 8px viewport margin and a 360px height ceiling. Existing
auto vertical placement is unchanged. Resize/captured scroll reposition it;
Escape closes and restores trigger focus. Selection still persists through
LanguageSwitcher, disabling the trigger while the locale change is pending.

Evidence: `CountryFlag.svelte`, `LanguageMenu.svelte`, `LanguageSwitcher.svelte`;
`language-flags.test.ts` covers all eight artwork choices and option lists.

## REQ-UI27-004 — Shortcut discovery and initial focus

The Settings shortcut card shows a localized counted description instead of
three sample bindings. Its count is the current number of keys in
DEFAULT_KEYBINDINGS, not a literal 23. The existing customized-count indicator
and navigation remain. KeyboardShortcutsView has no duplicate inner page title
or subtitle: the shared shell owns its heading and back navigation. When there
are custom bindings, Reset all remains in a trailing action row; all editable
command cards and native-browser shortcut controls remain.

The shortcut cheat sheet initially focuses its tabindex=-1 static card through
the shared dialog lifecycle. It does not initially focus the close button. Tab
enters the first interactive control; Shift+Tab wraps to the last; Escape and
the named close control remain usable. Cleanup restores opener focus and scroll.
The shared lifecycle's delay and user-claimed-focus protection remain intact.

Evidence: SettingsView, KeyboardShortcutsView, KeyboardShortcutsCheatSheet,
dialog-lifecycle and focusTrap; component and browser tests in this change.

## REQ-UI27-005 — Voice-search wording

While speech recognition is listening, empty static search fields display the
localized equivalent of “Speak…”. Empty rotating placeholders use a complete
localized spoken-search template rather than combining unrelated fragments.
When listening stops or errors, the original search placeholder/template returns.
Typed values continue to hide placeholder text. The microphone's aria-pressed
state reflects listening. Existing recognition, final transcript, permission
failure feedback and teardown behavior are preserved. Regression coverage checks
start/stop and all eight rotating-template languages with a recognition fake;
it does not assert live microphone permission behavior.

## REQ-UI27-006 — Two-button spacing verification

Onboarding retains the shared S-tier ButtonGroup/Btn implementation. Browser
checks at 360×600 in English, German and Arabic measure both onboarding pages:
the actual SVG-to-label gap must match the fitted button's CSS gap, and the
facing inter-button distance must stay at or below max(4px, 0.75×side padding),
within subpixel tolerance. No spacing-rule change is justified by these checks;
the existing natural/equal fit and proportionate gap rules remain.

## Verification

The full isolated unit suite passes **4,173 tests in 381 files**, with 24,641
assertions and no failures. Typecheck passes (954 TypeScript-only files; Svelte
zero errors/warnings), all **28 audit gates** pass, and Chrome/Firefox/Safari
builds pass at 4.36 MB each. No dependencies or build configuration changed.

The eight focused browser journeys pass in the native Chromium test extension
and in Firefox/WebKit production-bundle previews: **24 scenario runs**, no
failures/skips/flaky results. The final static-focus styling was rechecked once
more in each lane. Preview APIs are simulated; these are not native Firefox or
Safari permission/installation tests. Speech recognition is fake-driven in unit
coverage, not a live microphone test.

Screenshots at 360×600 and 1440×900 were captured and visually inspected,
including Arabic provider-button rows in Firefox and WebKit. [Evidence gallery](../05-traceability/evidence/ui-refresh/README.md)
and [machine-readable results](../05-traceability/evidence/ui-refresh/validation.json)
record the scope. The preservation check proves the original staged diff is
byte-identical and every original unstaged file is unchanged except two
documentation files whose original lines remain with additions.
