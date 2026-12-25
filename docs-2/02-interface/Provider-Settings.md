# Mail provider settings and configuration editor

SCR-018. **IMPLEMENTED source contracts**, not a live provider-availability report. Evidence: complete `src/ui/views/settings/MailProviderView.svelte`, `src/utils/provider/ping-service.ts`, configured provider corpus and email-service override functions. [Lifecycle](../01-product/Provider-and-Address-Lifecycle.md) and [intelligence scoring](../03-architecture/Intelligence-Algorithms.md) specify creation/failover decisions separately.

## PROVIDER-UI-001 — Layout and selecting a provider

Fixed title/subtitle/refresh header, independently scrollable body: provider chooser, provider tab row, optional instance pool/custom form, optional default-domain section, built-in blocked-site list, health/failover dashboard, advanced JSON editor entry and bottom-safe-area+16px spacer. Header/body vertical12px. Provider selector options show configured displayName plus fastest readable ping with green<100ms/yellow<300ms/red otherwise; no readable ping shows hourglass. Provider-specific individual timeout displays localized timeout.

Provider selection writes selectedProvider, sends setProvider, invokes parent callback, then reloads instances for multiInstance. It does not inspect a success:false response before proceeding or catch/rollback in this function. Provider tabs separately set activeTabProviderId; current selected provider carries star. The reviewed tab row does **not** change the provider used by instance/default-domain sections, which continue reading selectedProvider. It is not an alternate working selection mechanism.

## PROVIDER-UI-002 — Instance pool and custom instance form

When selected config multiInstance enabled, show providerInstances as role=checkbox buttons, icon checked/blank, displayName plus custom marker, ping/hourglass. Persist disabled-ID set; minimum-one helper rejects disabling all based on supplied list length. On rejection warning; write failure leaves old local set and logs/toasts. Enabled count=max(0,total−disabled.size), not a reconciliation of only IDs still present. Legacy selectedProviderInstance/onSetProviderInstance props are intentionally unused by this pool UI.

Add reveals inline name+URL fields and Save then Cancel. Save trims/requires both, calls parent onAddCustomInstance and immediately closes/clears form; it does not await permission/validation/network success. Those belong to the parent controller. Reload disabled list on selected-provider effects; failure shows empty disabled set. Pool writes have no shared UI busy flag; minimum-one validation uses this view's local snapshot. Source does not establish concurrent multi-window toggle atomicity here.

## PROVIDER-UI-003 — Default-domain scope and undo

Only configured multiDomain. Counts include selected-provider addresses with derived lifecycle active. Effective domain comes from provider+username domainIndexKey, index→configured domain; missing/invalid falls back first. Section displays per-domain counts, dropdown default/cycle, explanatory text. Changing opens scope dialog with counts: new only default; existing option only if a nonempty target; existing can mean all or just one populated source domain. Apply disabled when source required but blank. No busy flag disables repeat Apply.

Apply first marks shared address-undo generation; failed mark logs/toasts and stops. Retire prior switch toast, invoke parent default setter/save. For existing scope reread raw addresses, derive active lifecycle, select eligible provider/source, snapshot prior indices (missing→0), write target index or0. This operation writes **domain indices**, not address strings or email bag migration in this owner. Show10second undo only when existing addresses changed. New-only changes no such undo. Close after apply. Failure after mark/default change has no encompassing rollback/catch in this method.

Undo checks isUndoCurrent before writing snapshot; stale shows superseded. Write rejection logs/toasts; after write recheck generation before restoring previous default/reloading/showing undone. A newer mutation during the snapshot write can still land after the precheck; postcheck suppresses remaining actions but does not reverse already written indices. Default save and index write are distinct operations. No claim of a cross-record transaction is justified.

## PROVIDER-UI-004 — Health, failover notices and ping

Health dashboard uses rankProvidersByHealth for all configured providers. Local rendering green score≥70/yellow≥40/error below; no attempts displays dash. Create/fetch rates rounded percentages when attempts>0; latency mean of createLatencyMs via shared localized formatter. Most recent failure time displays relative; otherwise no-data or check. Rank failure sets null/no-data.

Provider/instance failover notices display only records with age<30minutes at load; no expiry timer removes a stale displayed notice. On mount retry-style provider failover toasts, proactive reason=health stays inline, instance failover toasts. Storage changes reload notices but do not repeat initial-toast branch.

Ping starts100ms after effect, iterates providers sequentially, each instances in parallel; one pinging flag rejects overlap. Complete result map replaces old map only after all providers, then health reload; no finally ensures flag reset on unexpected throw. Refresh clears display map then invokes same service; **it does not clear the service cache**. Current providerInstances array is passed for each multiInstance provider, without local filtering by provider ID in this method; exact configured count currently matters.

Probe validates initial HTTP(S) URL, rejects unresolved braces, calls validateFetchUrl; validation failure carries keyed detail in rich probe. Legacy numeric map deliberately filters validation failures out, so the Settings chooser can show hourglass rather than validation error. HEAD cors/no-store/credentials omit with5second abort; any status>0counts reachable—including4xx/5xx. If unreadable, GET cors with Accept header, then GET no-cors. Unreadable opaque success means timeout/unreliable, not proved-down; request failure distinguishes rich failure. Timer covers response headers per fetch, with up to three attempts, not one5second total budget. These fetches use native redirect behavior after initial validation, not the shared explicit redirect-walk helper.

Measured latency covers all attempted methods from initial performance timestamp, rounded milliseconds. Cache keyed by ID with URL match,5minutes reliable/15seconds unreliable; stale pruning at5minutes, max100evicts oldest insertion. getFastest ignores timeout, returns null when none numeric; thus all-timeout provider summary is hourglass, not red timeout. Individual rich probe and dropdown summary are different contracts. Ping is reachability timing, not authenticated create/fetch correctness.

Helper precision: [NETHELP-001–003](../03-architecture/Network-Probes-and-Redirects.md#nethelp-001--probe-inputs-and-result-projections) specifies validation before cache reuse, random-only/duplicate-ID input, completed-result rather than in-flight caching, exact TTL boundaries and shared100/300ms color thresholds. Chooser-local200/500ms thresholds remain consumer-specific. A readable503 can be a numeric ping while an actual operation produces ProviderHttpError; these displays answer different questions.

## PROVIDER-UI-005 — Runtime DSL editor

Open exports current config JSON, clears error/status/dirty. Large ModalDialog textarea min320px/max60vh, monospace14px, spellcheck off. Save parses strict JSON (not JSONC), requires array, then passes full override validator/persistence in email-service. Parse/nonarray/validation failures remain localized inline role=alert; success role=status+toast and clears dirty. Does not automatically close. Footer Reset defaults, Reload saved (only dirty), Save; all disable while jsonSaving. Reset removes overrides without a separate confirmation/undo; reload discards textarea edits; closing clears dirty/error/status without dirty-discard confirm. These are actual current editor choices.

Built-in blocked-site section is a read-only chip list from BLOCKED_TEMP_MAIL_SITES, max160px scrolling. It is separate from learned per-site rejected email domains and the autofill blocklist; do not merge these concepts into one setting.

## Acceptance

| ID                 | Setup/action                                        | Expected current behavior                                                                     |
| ------------------ | --------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| AC-PROVIDER-UI-001 | Change selector vs provider tab                     | Selector persists/dispatches; tab only changes its own visual ID                              |
| AC-PROVIDER-UI-002 | Disable last enabled instance                       | Warning, no write; failed write preserves local pool                                          |
| AC-PROVIDER-UI-003 | Save custom instance requiring permission           | Form clears before parent outcome; permission controlled by parent                            |
| AC-PROVIDER-UI-004 | Switch default new-only vs existing scope           | Default only / active index updates; existing scope offers guarded undo                       |
| AC-PROVIDER-UI-005 | All probes timeout/validation fail/HTTP502 readable | Summary hourglass / filtered validation / measured reachable latency, not successful mail API |
| AC-PROVIDER-UI-006 | Refresh inside5minute reliable cache                | Display resets then cached measurement may return                                             |
| AC-PROVIDER-UI-007 | Invalid JSON or object root                         | Localized error, no override save; reset/reload/close behavior as above                       |

No provider requests or browser actions were run for this documentation task.

## PROVIDER-CREATE-001 — Creation entry points and ownership

The provider quick picker is separate from this settings page. Component CMP-79C43C8F ProviderCreateMenu receives controlled open, viewport x/y, providerInstances, close/pick callbacks and optional provider-settings callback. Footer and Sidebar close it before delegating a provider/optional instance pick to the address creator. Choosing a row does not persist a new default provider; its separate leading radio does.

Address creator resolves explicit provider, then configured selected provider; explicit instance wins, otherwise a non-random selected instance can be inherited. Capability supportsCustomEmail takes precedence over customEmail.supported when deciding whether to skip the username dialog. A provider with false/absent supported result can create directly without rendering CreateAddressDialog; the dialog itself defaults customEmail.supported to true when no config property exists. These predicates differ.

The shell closes CreateAddressDialog before awaiting creation, then clears pending provider/instance/config on ordinary completion. The dialog does not retain itself as a busy/progress/error surface while a provider network request runs. Errors and loading feedback belong to the creator/background/parent paths described in [provider lifecycle](../01-product/Provider-and-Address-Lifecycle.md).

Evidence: complete ProviderCreateMenu and CreateAddressDialog; Footer pickProvider; Sidebar onPick; AppLayout openCreateAddressDialog/handleCreateAddressWithProvider/handleCreateAddress; features/address/address-creator.ts.

## PROVIDER-CREATE-002 — Quick picker rows and persistence

Read active provider configurations. On each opening, asynchronously load selectedProvider and every provider's disabled-instance set; failed reads can leave prior default or empty disabled set. These reads and ping runs have no owner generation token or cancellation of already-running asynchronous work.

Each provider row contains:

1. A 20 px role=radio button with 16 px checked/unchecked icon. Persisting selectedProvider succeeds before local default badge/toast changes; failure logs and shows localized storage error.
2. A role=menuitem name action, optional 16 px favicon from website hostname then API hostname, truncated 14 px provider name, optional parenthesized Default badge.
3. Separate 12 px tabular ping text and colored emoji cue.

Configured instances are mapped as noncustom. Append supplied records whose providerId matches OR isCustom is true, excluding IDs already in that provider's configured list. Consequently a custom record with another/absent providerId can be included under multiple provider groups; do not silently substitute stricter association in an exact reconstruction. Custom duplicates are not globally deduplicated across providers. Ping map uses provider ID or bare instance ID, so reused instance IDs share a map key.

Instance rows indent 32 px at start, have minimum height 40 px and 12 px end padding. A 20 px role=checkbox button controls inclusion in generation pool. Only the currently default provider's pool is editable once a nonempty default is known. Name remains an independent enabled one-off pick even for disabled/locked pool rows; disabling the pool does not disable direct row selection. Instance label chooses displayName → name → id; favicon chooses instance API hostname then provider domain.

Toggle computes a new disabled set from the current local snapshot and supplied instance count. Refuse disabling the last enabled instance and show minOneInstance warning. Persist disabledInstances_PROVIDER as unique IDs, then update local set; failure logs/localized toast and retains previous set. There is no UI busy/serialized per-click guard in this owner.

Legacy single-instance pin migration, shared by menu and Settings: if no disabled array exists, missing/random pin becomes empty blacklist; a concrete pin disables every currently known instance except its ID. Store new blacklist, then remove old selectedInstance_PROVIDER best-effort. Pool generation reads configured + provider-specific custom instances and filters blacklist, independently of quick-menu grouping.

## PROVIDER-CREATE-003 — Ping, placement and keyboard

On open, initialize all provider/instance pings to pending null; iterate providers sequentially, measuring each via shared pingProviderInstances. Provider summary uses measured provider ID if present; empty results become timeout, otherwise fastest numeric instance or timeout if none. Catch sets provider timeout. Pending is ellipsis/hourglass; timeout uses localized ping.timeout/red dot; numeric cue is green below 200 ms, yellow below 500 ms, orange otherwise. These thresholds differ from the Settings selector's 100/300 ms thresholds. Ping establishes reachability/latency evidence as defined by shared service, not successful inbox creation.

Always-present wrapper is moved to document.body. Backdrop is transparent at dialog layer minus one; panel uses dialog layer, surface-container, level-2 elevation, 16 px corners and outline border. Width min(280 px, viewport−16 px), max height min(360 px, 70vh), vertical scroll and 4 px block padding. Title uses 12 px bold subdued text; optional settings gear is a 28 px control with 14 px icon. Gear closes then opens provider settings.

Panel is initially opacity zero until real bounding-box measurement. Clamp x/y to at least 8 px and at most viewport−measured size−8 px. ResizeObserver and window resize remeasure using animation frames; zero-size box retries a frame. It does not stay attached to the original button while scrolling; supplied coordinates and viewport clamping define placement.

Use shared dialog lifecycle with lockBodyScroll=false, initial focus first menuitem, focus trap/restoration and density observation. Register provider.createMenu Escape tier; only top-tier Escape prevents default/stops propagation/closes. ArrowUp/Down cycles all enabled descendant buttons, including provider radio, instance pool checkbox and settings gear; Home/End focus first/last. This is not a role=menuitem-only roving list. Clean observer/listeners/frame/lifecycle/portal on teardown; async provider/ping work itself has no cancellation.

## PROVIDER-CREATE-004 — Random/custom creation dialog

Component CMP-D7C2F2FD uses shared ModalDialog, xs width and activity key dialog:createAddress. Every open resets random mode, username/error and selected domain to first truthy configured multi-domain entry. The effect also depends on domain list, so do not promise dirty draft preservation on provider/config changes.

Body order: Random option card, optional Custom option card, optional preferred-domain dropdown for Random. Cards have 12 px padding and 16 px corners, 2 px outline and shared selected border state. Option text is 14 px semibold with 12 px support copy; small shared Radio controls select mode.

Custom option appears according to customEmail.supported (default true), regardless of capability predicate used by entry owner. When active, render 14 px username input, separate 12 px @, then domain dropdown if more than one domain or a truncated domain string otherwise. Domain region capped at 42% width. At the sm breakpoint indent input/hints by 28 px; compact layout has no indent. Dropdowns use xs/outlined style and dialog-menu layer. Random gets its own visibly labeled preferred-domain control only when there are multiple domains.

activeDomain chooses selectedDomain → first configured domain → literal domain.com. Provider title fallback is literal Mail. Even without multi-domain configuration, callback receives this nonempty fallback domain; creator only applies preferred-domain renaming when it belongs to the actual provider domain list. Preferred-domain application after create migrates mail bags/address index together under address lock; subsequent index write is separate and failures are debug-logged.

Create Random invokes callback with random, undefined username and active domain. Custom trims username; blank does nothing and disables Create. Nonblank validates 1–64 characters by current constants, ASCII letters/digits/underscore only. Validation error uses attached translated key or generic validation fallback. Changing text clears error. Enter on nonblank custom input creates; Escape closes/reset. Footer is Cancel then Create, two equal flex controls, 40 px height, secondary/primary fill and responsiveButtonLayout S tier, nominal 8 px outer gap/10 px side padding before fitting. This is raw action-button markup, not Btn components.

The dialog onCreate prop returns void, so a parent asynchronous rejection is not awaited/caught by its validation try/catch. There is no dialog-local in-flight guard. Parent normally closes immediately; do not infer retry-in-place or persisted draft behavior.

| ID               | Preconditions and actions                                                                                | Expected current behavior                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-CREATE-UI-001 | Open quick picker; choose nondefault provider name, then separately its leading radio.                   | Name pick delegates one-off without default persistence; radio persists default then shows badge/success.                                          |
| AC-CREATE-UI-002 | Try disabling final enabled instance; pick an instance name while its pool is locked/disabled.           | Final-disable warning; direct name pick still allowed; nondefault pool checkbox disabled.                                                          |
| AC-CREATE-UI-003 | Supply custom instance associated with another provider; repeat instance IDs; read pings.                | OR-isCustom grouping and bare instance-ID map semantics preserved; pending/timeout/200/500 ms cue rules apply.                                     |
| AC-CREATE-UI-004 | Open near viewport edge, resize; use arrows/Home/End/Escape.                                             | Measured 8 px clamps; cycle every enabled button, not only menuitems; newest Escape tier closes/refocuses; body scrolling not locked by lifecycle. |
| AC-CREATE-UI-005 | Create custom blank/invalid/valid username; change provider domains while editing.                       | Blank disabled; localized 1–64/charset validation; callback gets trimmed value/domain; open/reset effect does not guarantee draft retention.       |
| AC-CREATE-UI-006 | Create with provider that lacks custom support; otherwise confirm dialog while provider request is slow. | Direct-creation predicate can skip dialog; dialog path closes before network completion and has no busy/retry-in-place state.                      |

These are source-derived acceptance cases, not fresh passing tests. Live provider availability and actual focus/pixel behavior remain unverified.

## PROVIDER-CREATE-005 — Outer creator exception and navigation boundaries

The complete address-creator.ts wrapper adds a **second** demo try/catch around dynamic demo import, isDemoMode, createDemoAddress, reloadAddresses(false), selected/displayed setters and success toast. A throw anywhere in that block falls through to ordinary createAddressAction; do not describe this outer wrapper as a fail-closed network barrier. The lower address-actions demo path has its own separately documented boundary. A falsey returned demo address still returns directly after reload and does not invoke real creation.

Snapshot isOnAddressesPage before ordinary creation and pass skipToast accordingly. Await the lower create action, then try ensureActiveTabAutofill even if it returned null; send failure is ignored. For a truthy result/preferredDomain, acquire address lock, read addresses, find exact newly returned address, derive local part before @, and accept only an exact provider multiDomain member. On a change, delegate migration with updated address list and active ID; only after that resolves set selection/result, separately write the provider/local-part domain index and reload(skip=true). The whole preferred-domain block catches/debug-logs. A post-migration index/reload failure does not roll back the migration or necessarily restore the old returned address. A missing row/unsupported/same domain silently skips the change. Addresses-page success highlights the resulting address and offers a Go to mailbox toast action; other navigation callbacks in the options are not automatically invoked here.

openCreateAddressDialog resolves provider with truthy explicit→selected fallback and instance with truthy explicit→non-random selected fallback. Custom-support false/absent can start a **void** create and immediately return openDialog=false; this call site attaches no rejection handler. Config lookup in the support check is caught/debug-logged, but the returned pendingConfig performs a second lookup outside that catch and can throw for an unknown provider. handleCreateAddressWithProvider awaits its explicit-provider direct-create attempt inside the same try as its config check; a rejected attempt is logged as config failure and falls through to the other resolver, which may start another attempt. These are exception-path possibilities, not a new live-provider reproduction or assurance of duplicate remote allocation. handleCreateAddressResult passes random as undefined username, custom as supplied username, and the chosen domain to the same creator; it adds no validation or retry state of its own.

Evidence: complete src/features/address/address-creator.ts, lower creation/migration owner and named AppLayout entry callbacks. Existing dialog/record-action tests do not establish every outer catch, detached Promise or post-commit failure branch.

| ID               | Preconditions and actions                                                       | Expected current behavior                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| AC-CREATE-UI-007 | Demo create/reload/setter/toast throws, versus demo returns a falsey address.   | Outer exception falls through to ordinary path; falsey ordinary demo result returns after reload without real-create fallthrough. |
| AC-CREATE-UI-008 | Valid preferred alias migration followed by failing domain-index write/reload.  | Migration remains committed, later failure debug-logged; no distributed rollback or guaranteed original result restoration.       |
| AC-CREATE-UI-009 | Unknown provider or rejected direct create through the two outer entry helpers. | Second pendingConfig lookup can throw; void path has no local await/catch; awaited catch can fall through into another attempt.   |
