# Settings, diagnostics and built-in demo

This specifies additional active behavior for FEAT-031/032/035/036. Screen composition remains in [UI Specification](../02-interface/UI-Specification.md); exact labels/copy in the locale artifacts. These contracts distinguish persisted success from an optimistic local control state.

Complete hub controls/search/save behavior are specified in [Settings Hub](../02-interface/Settings-Hub.md). Detailed storage, HTML-rendering, toolbar-visibility, navigation-order, address-accent and developer-constant editors are specified in [Settings Subpages](../02-interface/Settings-Subpages.md). Toolbar visibility is only partially wired; it must not be presented as a working reader control solely because its preference saves.

## SET-001 — Settings owner and defaults

The shell owns a runes state object and passes setters/controller methods into views. Initial defaults: autoCopy false; autoRenew true; autoRenewScope ask; provider blank until loaded; instance null/list empty; accent blank; address-color theme false; global zoom false; developer settings/logging false; active mail retention 30 days; local favicon caching; notifications/sound true; expiry warning one hour; tooltip email preview; default domain blank; refresh 30,000ms; shared default keybindings. Lead time comes from DEFAULT_PRE_EXPIRY_WINDOW_MINUTES, not a second numeric constant in the settings controller.

Load reads stored values with the stated fallbacks, repairs shortcut collisions through normalizeKeybindings, and permits only tooltip/expanded preview modes. Global zoom is enabled only by literal true. Refresh interval is zero or clamped to 10,000–3,600,000ms; nonfinite/nonnumber falls back to 30,000. Default domain is read from the selected-provider scoped key, including an explicitly empty value. Load errors are logged; loading ends in finally. Not every absent preference overwrites existing local state: some only apply when present, so preserve the state-factory defaults.

Save writes the main settings object first, then the per-provider default domain even when empty; these are two storage writes, not one atomic transaction. Saving flag brackets the operation; success/error toast and diagnostic log reflect completion/failure. The source comment's proxy-detachment requirement is not an implemented deep clone in the save action or the shown shallow caller projection. [Full settings boundaries](../03-architecture/State-Management.md#state-019--full-settings-action-boundary) distinguishes per-field load predicates, pending versus in-flight writes and provider/permission catch scopes.

Several individual toggles use a shared 400ms debounced write queue, merging by key. Flush snapshots/clears pending values, writes with retry, and on failure puts the failed snapshot beneath newer pending values so newer edits win. There is no autonomous retry timer after exhausted failure: a subsequent toggle/flush triggers it. Teardown explicitly flushes pending work, but underlying asynchronous completion is not guaranteed merely by calling a synchronous flush hook. Developer/logging settings are saved as one nested pair; logging toggle immediately toasts its local state.

Provider-controller methods differ: handleProviderChange updates local selected provider and reloads addresses, whereas changeProvider additionally persists provider, loads instances when UI supports them, reloads and toasts. One enabled instance displays its ID; zero/multiple display random. Selecting random enables all instances; selecting a specific ID pins it through the enabled pool.

Custom instance creation validates name/HTTPS/public URL and disallowed domain suffixes. Check selected origin and dns.google host access; optionally show supplied confirmation, then request missing origins. Permission denial/error stops before add. Send normalized internal name (lowercase/hyphenated whitespace), original displayName and API URL; success refreshes instance list; failure toasts. Validation and later network availability are separate.

The complete `src/config/domain-policy.jsonc` data is supplied as [domain policy](../03-architecture/configuration/domain-policy.json): .tk, .ml, .ga, .cf, .gq, .xyz, .top, .zip, .mov, .exe, .bat, .sh. This is the Settings custom-instance addition policy, distinct from the shared fetch/DNS guard and public-suffix corpus. After URL validation, lower-case parsed hostname is compared to each trimmed/lowercase pattern with leading dots removed: reject exact suffix token or hostname ending in dot+suffix. It does not reject a containing substring such as myxyz.example. Validation occurs before this policy check, and host permission requests occur after it; a refused suffix may already have incurred validation/DNS work. Other instance-add entrypoints must retain their separately documented predicates rather than inheriting this policy by assumption.

Evidence: `src/features/settings/settings-state.svelte.ts`, `settings-actions.ts`, `settings-controller.ts`.

## SET-002 — Page zoom and appearance

Page zoom map accepts known View IDs only; reject malformed objects/entries. Each entry defaults enabled=true and scale=1, clamped .75–1.5 and rounded to two decimal places. A missing entry inherits legacy global scale. Increment/decrement uses .1; reset chooses 1. Patching one view preserves the others. Global enable and per-page enable are separate conditions in the shell; merely storing a scale does not force enablement.

Theme mode cycle light → system → dark → light. Apply resolved mode/contrast before persisting; reapply custom seed using lazy solver. Theme persistence returns false on failure so the caller can revert/report. applyTheme schedules content-theme color synchronization after 50ms. Content colors use a fixed palette property set; values prefer root inline property then computed style. Sync errors are best effort. Clearing a custom color removes inline --md-* variables; it does not rewrite theme CSS. See [Design System](../02-interface/Design-System.md).

## SET-003 — Hard reset

The settings action first calls the background hardReset and refuses to continue on failure. On success clear local and available sync storage, then restore the returned newest reset timestamp plus forceNewSessions=true, show completed toast, reload after one second. Background already cleared session, attempted alarm/cache cleanup and reinstalled core alarms. Failures log/toast; reset spans multiple systems and is not a rollback-capable transaction. User confirmation is owned by the invoking UI, not this low-level controller.

## DIAG-001 — Diagnostic checks and status

Diagnostics initializes ten checks pending, runs them sequentially, updates individual status/detail, then sets lastRun and clears running. Status vocabulary pending/ok/warn/fail maps to neutral/success/warning/error ink. Browser identity loads independently with null fields on failure, using the evidence hierarchy in [Runtime Surfaces](Runtime-Surfaces.md).

| Check       | Actual probe                                                            | Interpretation                                                                                                                     |
| ----------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Background  | getProvider round trip                                                  | success reports provider; failure localized, raw detail logged                                                                     |
| Permissions | permissions.getAll                                                      | Enumerate granted names; API rows separately record permission true/false/unknown                                                  |
| Hosts       | getAll origins                                                          | Empty warns; display first eight plus remaining count                                                                              |
| Content     | Active HTTP(S) tab checkFormDetected                                    | Connection can be okay while no form is detected; missing site permission versus reload-required distinguished                     |
| Storage     | Temporary timestamped local write/remove, optional session write/remove | Failure in local is fail; session rejection warns. Optional absent methods are not proof that a native session round trip happened |
| Mutex       | Web Locks if exposed, otherwise IndexedDB fallback; 3s deadline         | Callback must actually run                                                                                                         |
| Messaging   | getAddresses round trip                                                 | success reports count                                                                                                              |
| Network     | Direct GET Google generate_204, no-store, 8s abort                      | Basic connectivity only, not a mail provider health test                                                                           |
| Errors      | Read last recorded extension error and logging preference               | Show localized “recorded” plus localized timestamp, not stored raw error text                                                      |
| Hover       | hover/fine/coarse media queries                                         | Distinguish fine hover, limited hover, touch/no hover                                                                              |

API capability list probes callable path presence, not browser version guesses. Required paths: runtime sendMessage, local/session get, permissions getAll, tabs query/sendMessage, alarms create/onAlarm. Optional: notifications create, scripting executeScript, contextMenus create/onClicked, commands onCommand, action badge text, DNR updateSessionRules, offscreen createDocument. Availability and manifest grant are different columns; function presence alone does not prove an operation will succeed on this page.

## DIAG-002 — Page access, WebMCP, notifications and voice

Active site troubleshooter states include checking/connected/restricted/fileAccess/permissionMissing/requesting/denied/requestFailed/reload/reloading/reloadFailed. Only HTTP(S) origins can be requested. Origin pattern uses protocol and hostname plus `/*`; requesting does not itself reload. Grant changes UI to reload; denial/failure are explicit. Reload acts on captured tab ID and reports failure. Native restricted/file pages receive distinct explanations.

Explicit WebMCP check queries the active HTTP(S) tab and executes a MAIN-world capability probe for document.modelContext.registerTool or navigator.modelContext.registerTool. Boolean false means unsupported; absent inspectable page, permission/restriction/injection failure means unavailable. These must not collapse into one unsupported-browser claim.

Notification test checks OS/browser permission first. Denied shows an actionable blocked result; otherwise creates a localized timestamp-ID basic notification with extension icon and clears it after 8s. Settings-navigation helper may fail to open an internal browser page; show manual instructions then. Successful API creation is not proof the OS visibly displayed it.

Voice test feature-detects SpeechRecognition or webkitSpeechRecognition; no browser-brand allowlist. Noncontinuous recognition with interim results uses document language, then navigator language, then en-US. Starting toggles listening; final transcript is localized “heard” output, interim is transcript; error/start throw show localized failure; teardown stops recognition. Actual microphone/engine availability is unverified, particularly in popup context.

Evidence: `src/ui/views/settings/DiagnosticsView.svelte`: runDiagnostics, page access methods, capability probes, voice/notification actions. Other settings search and permission UI are specified separately, not replaced by this diagnostic page.

## DIAG-003 — Performance report

Development only (NODE_ENV != production) records a context-local ring capped 200 marks. Each has name, epoch start, nonnegative duration (zero for points), optional small scalar metadata. Production getters return empty and recording does nothing. Bridge message counters aggregate sends per discriminant, latest timestamp and page label, sorted count descending then type. Clearing report empties ring and counters.

Diagnostic report merges background and active-tab marks, sorts ascending time and displays newest 100; coalescer statistics use the full returned rings. Missing/malformed/failed report clears rows/counts and shows failure state. Hit family is key prefix before first pipe; only bg.readCoalesced/bg.readRun count. Hit rate = hits/(hits+runs), zero when empty; sort most runs, then hits, then family alphabetically. This reports captured ring data, not a complete historical profile or every cache family's lifetime total.

## LOGIN-HEALTH-001 — Saved account health

Initial score 100. If a case-insensitively matched local email address is deleted or time-expired, add high expired_mailbox issue and subtract 40. Missing local address does not itself create this issue. If any other-domain login has an exactly equal nonempty supplied password string, add medium reused_password and subtract 25. This is equality of input values, not hashing/decryption by the auditor. Positive timestamp older than 180 days adds low stale_login and subtracts 15; missing timestamp is treated as age zero. Clamp score at zero. These are local heuristics, not remote account/password-breach checks.

Evidence: `src/features/login-info/login-auditor.ts`; frontend must supply the intended password representation before interpreting equality.

## DEMO-NATIVE-001 — Enter built-in demo

The installed extension has a distinct demo mode. Before first entry, snapshot current identities/loginInfo/selected identity separately if no saved user snapshot; snapshot addresses, logical active/archive mail maps, active ID/latest OTP/selectedEmail unless current list is already purely demo. Reentering while demo is active does not overwrite the real snapshot.

Seed three active example.com inboxes, four messages each (GitHub/Apple OTP, Notion magic link, Stripe receipt); timestamps are recent staggered values. Demo addresses use demo-inbox IDs/provider, alternating autoExtend, hours-old creation and future expiry. Demo login/identity state is separately restored on exit. Set demo selection/OTP/index, then write logical bags. These are **separate writes**, despite the code's “atomic swap” comment. Latest OTP carries received time; seeded latest cache omits recipient. Open three showcase pages best effort, then simulate one delivery after 2s.

Showcase URLs use localhost:5173/demo in nonproduction and https://demo.1click.mail in production. Only tabs opened by the showcase and still at one of its exact expected URLs are closed on exit; a user-navigated tab survives. IDs tracked in session; cleanup failure must not block data restoration. These external demonstration pages are different from the self-contained website demo in [Web Demo Specification](../04-engineering/Web-Demo-Specification.md).

## DEMO-NATIVE-002 — Create/simulate/exit

Create requires demo flag; cap eight demo inboxes. Under address updater determine current count/uniqueness, append unique address/ID, then under email lock merge its seeded bag, then set selection. It returns email or null at cap. No provider request occurs. Creator's resulting list contains demo entries; it is intended for an isolated demo list, not a mixed real/demo list.

Simulate uses selected inbox or first demo or fallback address; serialized delivery cycles seven sender templates (adds LinkedIn mixed code, Discord and Figma examples), prepends mail capped 40, advances cursor and updates latestOtp. It follows actual per-site OTP auto-copy and sound/notification feedback where enabled. Templates are synthetic, including magic-link score .9, not outputs of the production scoring algorithm.

Exit with snapshot restores addresses/selection/latest cache then active/archive maps and user records, flips demo false and removes snapshots. Without mailbox snapshot: remove only recognized demo addresses; filter active and archived maps by removed addresses or legacy `demo.*@example.com` keys; retain real archived mail; restore user data when available; flip flag last and clear latest OTP. It is a multistep operation, not a crash-atomic database transaction.

Evidence: `src/features/demo/demo-mode.ts` complete owner. Developer Playground's complete source/control/callback contract is PLAYGROUND-UI-001 below; it is source-reviewed rather than a fresh native behavior certificate.

## Acceptance

| ID                 | Preconditions / steps / expected                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| AC-SET-001         | Save empty preferred domain and reload: remains empty; another provider's value survives                             |
| AC-SET-002         | Change same queued key during failed flush: newer value wins; failed older keys remain pending without retry storm   |
| AC-SET-003         | Normalize invalid zoom map and extreme scales: unknown views removed; .75–1.5 retained; reset per view only          |
| AC-DIAG-001        | Missing API vs denied permission vs missing page listener: distinct accurate status, no raw stored-error prose       |
| AC-DIAG-002        | Explicit WebMCP false versus blocked inspection: unsupported versus unavailable                                      |
| AC-DIAG-003        | Report >100 marks: newest 100 display, full returned ring feeds hit rate; production empty                           |
| AC-LOGIN-003       | Local expired email, equal cross-domain password, age181 days: issues and score20; missing timestamp alone not stale |
| AC-DEMO-NATIVE-001 | Enter twice then exit: original snapshot retained/restored, demo content absent from real bags                       |
| AC-DEMO-NATIVE-002 | Delete mailbox snapshot while real archive data exists, then exit: only demo bags removed                            |
| AC-DEMO-NATIVE-003 | Two concurrent demo creations and cap reached: unique IDs/bags; no lost sibling; ninth refused                       |

No acceptance test was executed during this documentation-only task. Existing test declarations are in the traceability catalog; source-defined behavior above is not a fresh passing result.

## PLAYGROUND-UI-001 — Developer fixture launcher

PlaygroundView is an actual scroll-frame page with 8 px block-padded Back/title header, 16 px bold title and 12 px description. Body scrolls with 12 px vertical padding/gaps. It contains a local-server instruction card, three fixture cards, then a localized checklist note. Card padding 12 px and radius 16 px, outlined low/surface backgrounds; fixture headings are 14 px semibold, support 12 px. Buttons open fixtures in browser tabs through browser.tabs.create.

Fixture order and URLs: Signup → http://127.0.0.1:4173/signup-basic.html; Login → login-only.html at same origin; OTP → otp-wait.html. The page does not start a server, detect server availability, create an external account or run a test. Copy command writes literal bunx serve tests/fixtures/pages -p 4173 directly through navigator.clipboard, with no sensitive-data purge (the value is a public command). It shows no success/failure indication; open/copy catches are silent. Its source comment mentions a raw-file fallback, but no second URL/navigation attempt is implemented.

The displayed command's tests/fixtures/pages path is stale against current tests/unit/fixtures/pages discovery (GAP-017). Preserve that fact in an exact reconstruction, or explicitly approve a separate product correction. A fixture link is not evidence that the real provider/signup workflow has passed. Back delegates supplied onBack; default is no-op. Evidence: complete src/ui/views/PlaygroundView.svelte, fixture discovery paths and existing QA test configuration.

| ID           | Preconditions and actions                                            | Expected current behavior                                                                            |
| ------------ | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| AC-QA-UI-001 | Open Playground and activate each fixture with no local server.      | Request exact localhost URL in new tab; no server start, alternate raw-file URL or local failure UI. |
| AC-QA-UI-002 | Copy command with working and rejected Clipboard API; activate Back. | Attempt literal displayed command; no purge/status feedback; reject silently; Back delegates caller. |
