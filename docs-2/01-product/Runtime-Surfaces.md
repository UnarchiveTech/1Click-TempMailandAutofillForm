# Browser-facing runtime surfaces — FEAT-034

Status: **IMPLEMENTED source behavior**, native platform execution **UNVERIFIED** here. Evidence: `entrypoints/background/index.ts`, `background/tab-autofill.ts`, `background/address/latest-otp-shortcut.ts`, `background/apply-user-agent-spoof.ts`, `utils/browser/browser-details.ts`, `utils/content/site-privacy-settings.ts`, WXT manifest. WXT does not implement absent browser features.

## Toolbar and opening surfaces

Default toolbar click opens popup.html. Configure in order: sidePanel.openPanelOnActionClick false, action.setPopup popup.html, sidePanel.setOptions sidepanel.html+enabled, reassert false. Prefer exposed raw chrome capability, otherwise WXT browser capability. No universal Safari/Firefox sidepanel API is implied.

Generic openExtensionView writes fresh local/session handoff, broadcasts navigateView, tries action.openPopup, optional sidePanel.open for current window unless active tab is own app, then app.html?view=encodedID. Context menu Open popup instead falls back to a popup.html **tab**. Open sidepanel attempts supported API without universally falling back. Keep these path differences.

## Context menus

Toolbar order: disabled active email; Autofill page/Create temp email/Exclude website; Open popup/sidepanel/app; Report issue; flat address list, separated into groups. Address list includes first8nondeleted records, including archived; truncate over36chars to33+ellipsis. Session map binds menu IDs to stable address IDs. Selecting writes activeAddressId and mailbox handoff. Rebuild on addresses/active-ID change. Page menu offers create on page/link/editable, autofill on page/editable and blocklist toggle on page. Load locale before creating labels.

Create allocates from selected provider, stores active selection/handoff, copies through purge-aware clipboard, probes current page, notifies ready/created and tries popup. It does not create an external website account. Exclude toggles blocklist, notifies, updates content/menu/badge. Report issue opens configured GitHub issues URL. Errors are logged by the active branches; menu construction is not guaranteed on every browser.

## Omnibox

Keyword `1c`+space. Empty/prefix query suggests fill, profiles, addresses, credentials, mailbox, settings. Nonempty query additionally matches up to3addresses by email/provider,3identities by name/username/first/last,3credentials by email/website/domain; cap combined output8. Never include passwords. Commands: fill/autofill runs fill; profile(s) opens profiles; address(es) addresses; credentials/cred/cred:* credentials tab; mailbox/mail and settings their views; unknown text autofill hub. Profile:ID writes selected identity. Inbox:ID-or-email resolves and writes selectedEmail plus mailbox handoff; this branch does not itself write activeAddressId. A cred:record suggestion opens credentials without individually filtering that account. Disposition is ignored.

## Commands and frame readiness

Manifest commands: autofill-form Alt+Shift+F; quick-generate-inbox Alt+Shift+N; copy-latest-otp Alt+Shift+O; open-autofill-manager without default. The index command listener handles quick generation/copy/manager; autofill command wiring must also follow its controller registration, not be inferred solely from this listener.

Readiness statuses ready/form/no_form/need_refresh/blocked/skip. Inject only HTTP(S). Ping existing runtime; probe/inject small content-scripts/content.js gate, then content-runtime.js only for relevant frame. Deduplicate loads by tab:frame until settlement. Child gates preserve iframe behavior without heavy top-frame startup. Wait for child runtime up to six40ms polls. Rescan/check form and set AF badge; blocked site never reports ready form. Restricted/injection failure is distinct from no_form. Refresh-required notification/session record points to tab/time. Extension updates mark old tabs for reload; red bullet badge/mailbox strip remains until load/navigation clears it.

Active-tab fill waits readiness, sends startSignup and uses actual success/error. Context/omnibox failures distinguish no form, refresh and blocked. Latest-code shortcut reads timestamped local latestOtp only, rejects/clears stale key, rejects recipient mismatch when active inbox exists. Untimestamped legacy session values are ignored. Copy success alone plays sound; broadcast is value-free; absence of UI listener falls back to replacing desktop result notification. No cached code means no copy/notification.

## Background ownership

Register message/alarm/tab/notification/command listeners synchronously, then initialize logger, provider overrides/default, translations, extraction settings and UA asynchronously. Startup restores toolbar behavior. Fresh install attempts local clear and initializes fresh smart settings; upgrade preserves documented legacy defaults and marks stale tabs. Public-IP cache warms asynchronously; resolver fallback remains if unsuccessful.

Vault idle alarm runs every5minutes only for password/biometric modes (conservatively arm on config-read failure). Compare recorded session last activity with finite positive timeout; lock when exceeded. Standard mode retires alarm. Clipboard uses earliest one-shot deadline. WebDAV recurring interval max(60minutes,rounded days×1440), armed only enabled+autoBackup+URL, reconfigured on settings changes. Provider polling/expiry/rule archive each own alarms.

Mirror only the exact SETTINGS_SYNC_KEYS subset local↔browser sync, not messages/logins/identities. The subset also excludes themeMode/contrastLevel/keybindings/notification settings despite broader examples in a source comment. Shared lock plus30s session timestamp is intended to suppress echo and recover interrupted stamps; this is not verified loss-free conflict resolution or a startup full sync. [STATE-014](../03-architecture/State-Management.md#state-014--settings-event-dispatch-and-actual-device-mirror-subset) defines exact keys, event/deletion forwarding, errors and lifecycle boundaries.

Notification ID magiclink:<messageId>:<addressId> parses address as last segment (message IDs may contain colons). Resolve current stored first HTTPS magic link through verification binder; gone link falls back to pendingEmailOpen with5minuteTTL and app. Email notifications use same scoping/handoff. Clipboard stuck alerts open settings; unrelated IDs do not invent navigation.

## Identity User-Agent and browser identity

Custom UA of selected identity installs declarativeNetRequest session rule1001/priority1, User-Agent header set for urlFilter* and declared resource types; removing custom UA removes rule. It is broad selected-identity network scope, not per-site rule routing. Page override changes navigator.userAgent/platform and hides userAgentData; inline CSP rejection can request validated background MAIN-world injection. Background resolves stored selected identity instead of trusting page-supplied UA. This is not complete fingerprint spoofing.

Diagnostics identity precedence: runtime.getBrowserInfo when available/returns identity; else navigator.userAgentData brands excluding GREASE, prefer non-Chromium product plus Chromium version, optional fullVersionList; else UA Firefox, Version+Safari, Chrome/Chromium branded generically “Chromium-based browser”; else null fields. Do not promise fork-specific marketing versions withheld by the browser. Capability detection is separate from display name/version.

Fallback precision: a runtime name-only or version-only answer returns immediately; UAData presence ends UA fallback even when its brands yield no identity. A truthy empty high-entropy list replaces the low-entropy answer rather than enriching it. [NETHELP-008](../03-architecture/Network-Probes-and-Redirects.md#nethelp-008--browser-identity-hierarchy-and-diagnostic-display) defines reported-brand ordering, error/loading display and lookup lifetime; no native marketing-version test is inferred from this source hierarchy.

Site privacy exact normalized host strips leading www/trailing dot and lowercases. Missing settings default otpDetection/formScanning true, but content uses disabled defaults **until matching-host preference load succeeds**. Scanning off tears down injected controls/watchers; OTP off stops panel/watch. Blocklist and OTP opt-in/auto-copy/WebMCP grants are separate policies.

## Acceptance

These source-derived cases require separate execution before reporting native success.

| Test ID        | Preconditions / steps                                               | Expected current behavior                                                                                                                                 |
| -------------- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-RUNTIME-001 | Restart worker after configuring toolbar defaults.                  | Toolbar default remains popup; supported platform options are reapplied in the documented order.                                                          |
| AC-RUNTIME-002 | Probe an empty iframe, a form-bearing iframe and a restricted page. | Heavy runtime only for relevant permitted frames; restricted/no-form/refresh statuses remain distinct.                                                    |
| AC-RUNTIME-003 | Query omnibox with matching records/actions.                        | Combined suggestions cap8 and contain no password values.                                                                                                 |
| AC-RUNTIME-004 | Invoke latest-OTP copy with stale code or foreign active recipient. | No copy of that cached code; stale cache clearing and mismatch retention follow their respective rules.                                                   |
| AC-RUNTIME-005 | Click notification with a message ID containing colons.             | Parse final segment as address ID and preserve the rest of the message ID.                                                                                |
| AC-RUNTIME-006 | Compare standard vault and idle protected vault.                    | Standard mode retires idle locking; protected mode samples activity and locks after the configured timeout, not at a guaranteed exact wall-clock instant. |
| AC-RUNTIME-007 | Browser APIs withhold a fork's marketing version.                   | Display obtained browser/engine identity only; do not invent the fork version.                                                                            |
