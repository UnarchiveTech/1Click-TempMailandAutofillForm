# Address management and detail

Scope SCR-004/005. **IMPLEMENTED** from complete AddressesView/AddressView owners plus ordering/management helpers; screenshot/device behavior **UNVERIFIED** here. Lifecycle persistence/retry policy is defined in [Provider and Address Lifecycle](../01-product/Provider-and-Address-Lifecycle.md); this document supplies view-specific behavior. Exact utility classes and prop defaults remain in [component](../05-traceability/Component-Inventory.md)/[control](../05-traceability/UI-Control-Catalog.md) evidence and [design tokens](Design-Tokens.json).

## ADDRESS-UI-001 — List tabs and filters

Live tab maps to parent mgmtTab=active; Inactive maps to expired. Counts use allAddresses: inactive if status!=active or accountStatus archived/deleted. Parent supplies mgmtAddresses already narrowed by its management search/tab; local view further filters exact provider, instance URL, autoExtend truthy, any nonblank tag and creation period any/7/30/90days. Creation prefers positive createdAt then created; unknown stays visible even in a tight period. Clear filters resets local extras, not search; Clear all chip action clears both. Provider choice resets instance. Provider/instance options derive current parent list, not all provider configuration.

Order is custom(default), expiry ascending, unread descending, recent descending. Custom returns original order; sorted copies keep stored order on ties. Expiry0/nonpositive sorts last (infinity). Unread counts bag unread flags; recent=max(createdAt,normalized received times). Sort helper resolves bags case-insensitively, while some row metadata looks up storedEmails[address] directly; do not assume all views share its fallback.

Filter popover body-portaled, width min(280px,viewport−16), max480height capped to space. Prefer below unless<160px and more above; RTL-aware inline alignment,8px viewport clamps. Reposition captured scroll/resize, Escape closes/refocuses trigger. Roles menu/menuitemradio/menuitemcheckbox are used for period/provider/instance/renew/tag conditions. ActiveFilterChips exposes individual removal and Clear all. Search supports tag: shortcut through parent filtering.

## ORDERHELP-001 — Exact display-order helper contract

Evidence: complete features/address/address-list-order.ts and its five-case test file (including its two label-usage cases); named AddressesView filtering, unread callback and drag/drop consumers. This is display ordering, not a persisted reorder operation.

custom returns the original supplied array immediately, without reading bags or computing metrics. Other orders construct a lowercase bag Map from Object.entries(emails); later differently cased keys win that folded map. For each address, an exact-case emails[address.address] value takes precedence, even an empty array; otherwise try folded key, otherwise empty. There is no merging of case-variant bags.

Compute one metric per address ID. Duplicate IDs overwrite earlier metrics, so both duplicate rows later use the last one's metric. expiry uses expiresAt>0 as given, otherwise positive infinity, sorts ascending, and does not exclude already expired records. unread calls the supplied counter once per address, sorts descending; the real view counter counts truthy email.unread after array guard, not persisted read-state lookups. recent takes max of raw createdAt||0 and toMs(received_at)||0 across every supplied bag message, sorts descending. It does not use legacy created, lastUsed, archived bags not supplied, or independently filter deleted messages.

createdAt is not normalized by toMs here. Timestamp finiteness, duplicate-ID shape and arbitrary callback results are not validated by this helper; NaN comparator output does not establish a meaningful total ordering. A runtime order outside the typed union follows the recent branch. Equal metrics return comparator0 and retain input order; sort uses a new array and never mutates stored order. Zero/nonpositive expiry sorts with the other no-expiry rows at infinity.

The view applies provider/instance/autoExtend/tag/date filters before this helper; parent already supplies tab/search narrowing. listOrder starts custom in a component instance and is not persisted by this helper. Mouse drag can still start in selection mode under a sorted view, but row drop refuses reorder unless custom and no search. Keyboard reorder is disabled during sorted/search/selection modes. Thus a draggable row in selection is not proof that sorted display can rewrite custom order.

The [test mapping](../04-engineering/Testing-Specification.md) includes all five mixed-file unit cases and the full Organize/Address e2e file; e2e scenario declarations and requested screenshots are not fresh runs.

| ID               | Preconditions and action                                                                         | Expected implemented behavior                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| AC-ORDERHELP-001 | custom with original list and expensive/throwing counter.                                        | Return exact input reference before bag/metric work; no stored-order write.                                                             |
| AC-ORDERHELP-002 | Expiry deadlines past/future and0/negative/no expiry; equal metrics.                             | Positive earliest first, others infinity last; no expiry-status filtering, ties preserve supplied order.                                |
| AC-ORDERHELP-003 | Exact-case empty bag plus other folded match; multiple case-variant keys.                        | Exact-case value wins; otherwise last folded entry; no merged bag.                                                                      |
| AC-ORDERHELP-004 | Unread sort with callback and deleted/archived messages in supplied bag.                         | Counter called per address; real caller counts truthy unread without lifecycle filter; descending result.                               |
| AC-ORDERHELP-005 | Recent sort with createdAt seconds, legacy created only, newer received mail.                    | Raw createdAt baseline versus normalized received times; created/lastUsed not fallback; no independent data validation.                 |
| AC-ORDERHELP-006 | Duplicate address IDs or nonfinite metrics; runtime unknown order.                               | Last ID metric reused; comparator not schema/NaN sanitizer; unknown order uses recent branch.                                           |
| AC-ORDERHELP-007 | Apply local provider/date/tag extras, choose sort, then selection-drag/drop or keyboard reorder. | Sort only passed filtered list; row reorder refuses sorted/search and keyboard also selection, while selection drag may remain enabled. |
| AC-ORDERHELP-008 | Read helper order after sorting, remount view, compare rendered row stats with folded lookup.    | Input list unchanged; new component starts custom; metadata may still use exact-only bags, so no universal folded-lookup guarantee.     |

## ADDRESS-UI-002 — Rows, counts and loading

Rows min60px,36px avatar,14px bold email,12px expiry/provider/support/badges, trailing more menu. Avatar toggles bulk selection and flips to check. **There is no separate active-mailbox tick in this reviewed row:** no active mailbox prop/predicate controls the check. Current-open detail is not a separate selected avatar state here. Highlighted newly created email scrolls nearest and pulses1.6seconds twice.

Main row click opens detail unless selection mode, then toggles. Right-click enters/selects; hold500ms outside selection/search enters/selects and suppresses click400ms. Trailing more disables pointer events in selection. Sender stack groups/ranks domains, up to4icons20px overlapping6px plus remainder. Unread badge caps99+. Clicking stack also toggles selection. Tags use shared lowercase color/usage map and usage tooltip/count; tag click sends tag:name search. Unlike mailbox strip, this row does not suppress usage count. Nonlive status badges use deleted/error, expired/warning, archived/neutral. Status precedence deleted→archived→time-expired→live.

Positive remaining expiry displays compact time and tooltip. Renewable+autoExtend with no renewal count uses after-expiry caption; subsequent renewals include count. Disabled renewal uses expiry/disabled hint. Recent failure count and next retry supply retry text; effective lead minutes uses shared expiry window only for live, enabled, expiry.renewable records. These list captions are separate from the richer address-selector progressbar lifecycle label; do not replace all captions with one format by inference.

Initial empty loading shows max(1,ceil(list height/60px))skeletons, resize-aware. No records renders empty state; Generate action only on active parent tab. Existing rows remain while loading. Shared bottom safe/selection clearance+12px spacer keeps final row reachable. Scroll reports direction when delta>4px, atTop≤24px.

## ADDRESS-UI-003 — Selection, reorder and cross-tab drops

Selection requires local selectionMode and nonempty parent selectedAddresses. Escape exits and clears each ID through parent callbacks. Published actions: Unarchive when parent archived/expired else Archive; Delete/Tag/Export/Mark read/Mark unread. Matching total and Select all use **parent mgmtAddresses**, not locally filtered displayedAddresses. Thus local provider/date/tag extras can hide selected targets without changing the parent's select-all universe. This is an observed limitation, not a guarantee actions apply only visible rows.

Reorder uses stable source/target ID and before-target parent action. Mouse drag enabled in selection or custom-order/no-search; selection drag adds source if missing. Row drop reorders only custom/no-search. Keyboard reorder receives displayed IDs, disabled when noncustom/search/selection. Cross-tab drop captures selected parent records when source belongs to selection, otherwise one record. Live→Inactive dialog offers Archive/Delete/Cancel. Inactive→Live offers Unarchive if any archived/deleted and Renew if any status-expired/deadline elapsed; this visibility predicate does not itself validate provider renewal capability. Actions dispatch batch callbacks, close prompt and exit selection. Parent/runtime owns partial success and actual capability checks.

Row more menu: eligible Unarchive, otherwise Archive for nondeleted; Delete; Add tags; auto-renew toggle when method/capability supports; Download messages; Mark all unread/read enabled by mailbox-read-state. Menu labels use autoRenew keys even when a provider's separate detail label says autoExtend. Position reserves80px bottom, approximate200×320box, then shared floating menu owns placement. It is not a permanent inline row.

## ADDRESS-UI-004 — Detail regions and statistics

Scrollable detail with measured floating-toolbar clearance: address/domain/copy/QR card; expiry/failure banner; provider/open-provider/archived-or-deleted/renew/tags row; collapsed Lifecycle details; conditional Sender activity details; credentials/usage card; latest3mail preview or empty Check mail; View mailbox. Leading detail avatar32px square, sender activity24px icons, linked site icons20px. Lifecycle stats createdAgo, received (emails.length or stored received fallback), unread, truthy OTP count, renewal count, optional default-identity-uses-this marker.

Default identity marker loads identities and chooses isDefault or first, then compares explicit preferred email. This read is not a continuous identity-storage subscription. Usage map joins logins by address ID/email and site memory, async generation-guarded on new requests; fallback uses up to8known login domains. Expand list max160px; each site opens saved credentials filtered email+domain when loginCount>0, otherwise Site details. Separate buttons open all linked logins and identities. Recent mail sorts raw received_at descending, takes3and opens one message. View mailbox delegates to parent.

Banner order: elapsed positive expiry always error; otherwise enabled autoExtend with≥1failures,lastFailure within24h shows retry/failure warning; otherwise≤1hour expiry warning; no-expiry yields none. Expired/recent failure offers Renew now only when provider supports method. Busy guard awaits shared extend callback; that callback owns toast. Banner has no special exclusion for manually archived records, so display and background scheduling still require separate interpretation.

Detail floating toolbar order: Mark all read, Mark all unread, Archive/Unarchive when record exists, Delete, Refresh, Download. Reader-style XS fitter, labels optional in split. Read actions disable by counts; Refresh disables while loading. Detail Unarchive callback is not disabled by canUnarchive here, unlike list/menu eligibility. Parent validates outcome. Open provider uses stored instanceUrl to open a tab; this view adds no fresh network validator to that navigation.

## ADDRESS-UI-005 — Domain rewrite and undo

Domain menu exists only when provider multiDomain enabled with>1configured domains. Focusable address toolbar D toggles menu outside typing/modifiers; Escape closes. Active domain disables; options show optional address accent/check. QR supplies exact current email; Copy uses shared helper. Local part/domain forced LTR presentation.

Rewrite builds same-local-part@selected-domain. Under address lock reread raw address records, find ID then case-insensitive old email, and call migrateEmailBags with renamed addresses plus activeAddressId in coupled storage patch. Do not write address first and migrate later. Afterwards best-effort migrate accent from old email to ID, notify parent, mark mutation revision and show success Undo. Undo requires isUndoCurrent, rereads record by ID under lock and migrates reverse with current record fields plus original emailUser; newer work causes superseded toast. Undo failure logs/toasts, never claims reversed. Forward failure shows domain-change failure. Active ID is written to the rewritten record even if another inbox had been active; preserve actual path.

## ADDRESS-UI-006 — Management action feedback/navigation

Single delete captures storage snapshot, sends deleteAddress(preserveEmails=false), reports stable error on rejection, advances revision after success and reloads. If deleted record was active/selected, choose current ordinal neighbor/right then left among remaining active addresses; otherwise open inactive selector, onboarding when completely empty, or fallback selector. Undo current revision restores only original selected record through shared snapshot adapter and reloads without changing selection.

Single archive sends background, preserves returned previousAutoExtend for undo, reloads/marks revision. If active selected, choose first remaining active via normal selection then reopen drawer; none clears mail and opens inactive. Undo validates revision, sends unarchiveAddress with restoreAutoExtend and reports failure honestly. Unarchive/restore reload, advance revision and switch selector live; they do not themselves select that inbox. Extend checks provider method/capability, displays working toast then renewAddress and success/error. Other bulk helpers exist with their own direct-storage contracts; a helper's name does not prove it shares this RPC path.

Evidence: `src/features/address/address-management.ts`; full storage snapshot/undo contract in [State Management](../03-architecture/State-Management.md).

## Acceptance

| ID          | Scenario / expected                                 |
| ----------- | --------------------------------------------------- |
| AC-ADDR-001 | Unknown creation time under7day filter              | Remains visible                                                               |
| AC-ADDR-002 | Local provider filter hides records then Select all | Parent management universe still selected; recorded difference                |
| AC-ADDR-003 | Avatar click versus open current mailbox            | Check denotes bulk selection; no separate current-mailbox decoration inferred |
| AC-ADDR-004 | Sorted expiry/unread/recent then row drag           | Reorder blocked unless custom/no-search; tie order stable                     |
| AC-ADDR-005 | Drag selected addresses to other tab                | One prompt captures stable record set; batch callback gets all                |
| AC-ADDR-006 | Domain migration bag write fails                    | Coupled rewrite not falsely published; failure feedback                       |
| AC-ADDR-007 | Domain change then later mutation then old Undo     | Superseded; newer state preserved                                             |
| AC-ADDR-008 | Detail shows archived elapsed inbox                 | Banner/renew may appear; do not infer automatic unarchive                     |

Cases are authored, not executed by this task.

## Related mailbox selector

The mailbox's address selector and drawer use separate row/selection/status logic, specified in [Address Selector](Address-Selector.md). In particular, AddressCard has an active-inbox avatar tick in addition to marquee-selected styling, while the AddressesView row described above has a bulk-selection tick. The drawer's simpler expiry caption is not the progress-ring status formatter.
