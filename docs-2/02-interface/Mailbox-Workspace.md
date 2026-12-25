# Mailbox list, selection and strip dock

Post-browser correction (2026-10-21): website-specific strip context resolves only HTTP(S) active tabs outside the extension's own resource root. Internal/extension/missing/invalid URLs produce an empty domain, so site-access and domain-specific preferences are not offered for those documents. The existing mount-time lookup and website behavior are retained. See [FIX-018 and browser acceptance](../05-traceability/Browser-E2E-Validation.md).

Scope SCR-003. **IMPLEMENTED** from the complete MailboxView owner and its dock/history/tag helpers; fresh rendering/browser execution **UNVERIFIED**. Evidence: `src/ui/views/mailbox/MailboxView.svelte`, `src/ui/blocks/mail/{MailboxStripDock,VerificationHistory,ResponsiveMailboxTags}.svelte`, `src/features/address/{verification-items,use-verification-preferences.svelte}.ts`. Read [mail logic](../01-product/Mail-Rules-and-Libraries.md), [reader](Message-Reader.md), [design declarations](Design-Tokens.json) and [control contracts](../05-traceability/UI-Control-Catalog.md) alongside this behavior.

## MAILBOX-UI-001 — Regions and address controls

Layout: address card/actions, search/filter toolbar, optional status/label tabs, flexing list. Bottom strip dock overlays list above safe navigation, centered with NAV_FLOAT_CONTENT_WIDTH_CSS; measured height adds list clearance. Transparent wrapper passes clicks, content restores interaction. Parent scrollChromeHidden fades/translates/hides it; reduced motion disables this transition.

Resolve selected address by exact then case-insensitive email. Card background highest surface normally, tertiary-container archived, error-container deleted. Fitted actions: Copy, QR, Archive/Unarchive, Delete/Restore. Unarchive respects canUnarchive; deleted shows Restore. Renewal toggle requires supported method and nondeleted record; archived can explicitly re-enable through shared disposition prompt. No separate On/Off text. Tags deduplicate lowercase names and measure hidden TagPill DOM widths after locale/fonts/resize; fit as many as possible and add remainder to final pill. Suppress usage count here, keep tooltip. Empty uses Add tags.

Pin/collapse and action rows hide during search focus/selection. Persist actionRowCollapsed; hover selector/actions reveals collapsed rows. First hide can show explanatory Don't show again dialog. At scrollTop≤24selector restores; beyond that, upward movement collapses selector and closes drawer, downward restores. This is the actual local predicate, distinct from parent chrome hiding.

## MAILBOX-UI-002 — Layout menu, loading and reset

Search toolbar adds attachment library and layout menu. Menu toggles favicons, labels, OTP badges, attachments, threads, starred-only, verification/autofill strips; page size10/20/30/50/100; date/name/email/subject sort directions; Reset. Nested flyouts open on click and, with enough inline space, hover. Page-size write failure rolls back size/count and toasts. Other preference writes do not universally share rollback.

Reset shows favicons/labels/OTP/attachments/verification/autofill, disables threads/starred-only, clears expanded threads, sorts newest, page20 and closes menus. Legacy OTP/magic hide flags clear too. Warm sync mirrors prevent flash; cold state hydrates asynchronously. Legacy hide migration hides verification only when **both** previous OTP/magic flags true.

Initial empty loading skeleton count=max(1,ceil(height/60px)), resize-aware. Existing rows survive loading. Empty states depend on tab; Clear filters button checks only raw query/OTP/attachment here, not all criteria. No-result recovery drops last whitespace-discovered shortcut token, reparses remaining query and offers recovery only if matches return. Full query parser is quote-aware; this pill-discovery helper is narrower. Expired nonarchived/nondeleted inbox or refresh failure adds `health` as the first strip-dock tab, with an attention dot and localized expiry/failure label. Its panel is a polite live status; Retry only for nonexpiry failure, disabled during loading/retry. There is no separate health banner above the email list. Recovery removes the tab and normal dock selection fallback applies. Existing explicit strip selection/collapse is preserved rather than forced open on every refresh.

## MAILBOX-UI-003 — Main rows, preview and reachability

Rows min60px,36px avatar/select control,14px bold subject,12px sender/time/preview/badges,20px star in24px control. Selected/current/highlighted/unread use shared state contract. Favicon off uses letter; selection flips avatar to check. OTP badge copies, attachment shows first filename/type emoji/+others, magic badge indicates link, labels first+overflow. Local-only icon sits with preview. Reusable highlighting escapes content before injecting marks, but current mailbox term derivation retains no ordinary free-text terms: parser emits shortcut tokens and the consumer discards colon terms. Do not infer visible free-text marks from the renderer alone. Click or own-target Enter/Space toggles when selecting, otherwise opens grouped thread/single message; nested controls do not open row.

The verification-code badge displays the localized word “Code” and copies the value. On fine-pointer devices, the row star appears on hover or when the star itself receives keyboard-visible focus; focus elsewhere in a previously selected row does not keep it visible.

Tooltip waits250ms, width288px, estimates2×row height, chooses above if bottom overflows, clamps left8px but not fully right. Scroll/leave hides. Expanded mode grows same preview to4lines on hover instead.

Default page20;>50logical rows virtualize with72px estimate,34px gap/header, overscan8; smaller lists render full progressively exposed rows. Measure full wrappers including header. Filter/tab/address/sort resets scroll+measurements; arrival/thread expansion invalidates heights without moving scroll. Cursor queue renders/scrolls next row and avoids taking focus back from a new dialog. Small-list sentinel adds50rendered; page Load more adds page size. Offline note uses UTC HH:mm and requires next−previous receipt>5min and fully-offline range; this directional subtraction does not produce equivalent gaps in descending order.

## MAILBOX-UI-004 — Selection, drag and gestures

Stable-key set alone defines count/active. Main IDs are message IDs; cross-mailbox keys inbox-lowercase+NUL+ID. Select all covers full filtered universe including unrendered matches. Criteria/tab/mailbox changes clear selection and expanded threads. Published actions: Restore for archive/deleted otherwise Archive; Star/Label always; Delete except deleted. Context-menu Escape runs before selection Escape. Unmount unregisters surface.

Dragging an unselected main row adds it to existing selection. All-folder drop navigates only; Inbox restores when source archive/deleted; Archive/Delete invokes action unless already there. Label drop appends to all selected. Bulk archive/delete/restore starts callback then immediately deselects; parent owns completion feedback. Bulk Star reads latest stored set, all-on if any missing else all-off, and keeps selection. Single Star serializes locally and reloads on error.

Long press500ms selects/opens context menu; movement/release cancels, completed gesture suppresses clicks500ms. Main right-click selects; cross-mailbox handler also opens menu. Menu creates sender rule, retaining selection through navigation. Swipe deadzone10px, clamp±120px, commit>|80|,240ms delay or0reduced-motion. LTR left Delete/right Archive; RTL reversed; archived/deleted both Restore. Marquee requires primary pointer, enabled gestures/preference, noninteractive target; threshold crossing replaces selection with intersecting **rendered** rows. Blur/cancel clears listeners; do not claim offscreen marquee selection.

Multi-label dialog starts blank: nonempty comma-parsed labels merge; blank removes. Single edit replaces. New-color catalog write is best-effort, then optimistic assignment/affected-key undo. This owner lacks reader dialog's save-busy guard/catalog rollback. Commit failure rolls UI back/toasts but resolves normally, so caller may still close. Undo restores affected keys in current map without generation validation; see gap ledger.

## MAILBOX-UI-005 — Cross-mailbox differences

Right-clicking a mailbox label, including a label in the overflow menu or the wide sidebar, opens the shared label editor without navigating away. The same editor is used in Organize and updates the label name, color and icon; duplicate names are rejected.

Focusing mailbox search opens the expanded search surface. The extension header remains; address actions, mailbox tabs, strip dock and floating navigation are hidden while it is open. Search scope starts at the current address; its inline underlined selector displays the first selected address and a +N remainder when multiple are selected. Its dropdown lists searchable addresses with checkboxes and an all email addresses option. Selecting individual addresses restricts groups to those addresses; All tracks the available addresses. Search includes non-deleted inbox and archived messages. Existing search input, shortcuts, filter chips, saved filters and grouped result rows remain. A floating bottom action island shows Close and conditionally shows Clear when search criteria are active. Clear resets the criteria while retaining the address scope; Close or Escape restores the previous mailbox filters and scroll position. Selecting a result closes search and opens that message. Selection actions remain available; the bottom search buttons move above the selection strip when necessary. The address scope is session-local and does not switch the active mailbox.

Outside the expanded surface, any nonempty raw query still enables grouped search. Current mailbox appears first, others descending matches;50initial rows/group,+50Load more, inner max40vh. Group rows show avatar/subject/sender/time/star, not full main badge/thread/gesture markup. Select all includes collapsed groups and unrendered matching rows.

Builder applies query/structured criteria and status but **not activeLabelFilter/showStarredOnly**. storedLocally takes default inbox predicate in its status switch. These filters therefore differ from the main list. Its DOM keyboard contract also lacks the main data-selectable-row wrappers. Do not silently specify cross-mode parity that active code does not supply.

## MAILBOX-UI-006 — Dock categories

Fixed category order and visibility:

| Category     | Eligibility/actions                                                                                                                                       |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Health       | Selected inbox expired or refresh failed. First category, attention dot, explanation and Retry for nonexpiry failure                                      |
| Verification | Current-address items or expanded global history; preference visible. Code/link, prev/next/history/permissions/clear                                      |
| Autofill     | formDetected, session show, preference visible. Fill selected identity, separate chooser/Create identity, close                                           |
| Saved login  | Most recent domain-allowed login/current host/session show. Fill, close                                                                                   |
| Filter       | Local hasActiveListFilters/session show. Save quick filter, Clear, close                                                                                  |
| Renewal      | Expired supported/nonarchived/autoExtend off, request in progress or failover hint. Always/Once/Dismiss/other-provider create                             |
| Suggestion   | First nondismissed hint unless merged with current renewal. Renew/Archive/Create/dismiss                                                                  |
| Site access  | Current host. Site-scoped Allow all / Allow once / Never choices; see [current permission contract](../03-architecture/Message-Links-and-Site-Consent.md) |

Preserve active category until no longer eligible, then first. Whole dock hides during selection/search focus. Persist collapse but retain category row. Multiple categories: tablist, roving tabindex, Home/End, RTL-aware wrapping arrows, focus/scroll selected tab and reveal content. Single category: labeled region. Content max min(20rem,45vh). Collapse write failure toasts but does not roll local value back.

Filter-strip predicate omits unreadOnly/attachment/recipient/subject/negative criteria; FilterList has broader state. Quick Save hides immediately after callback invocation, not confirmed write. Renewal dismissal resets on address change. Always enables shared toggle first and returns, avoiding duplicate immediate renew; Once awaits callback. Local renewal errors log; parent can toast.

One-time identity suggestion uses first domain hint/override matching root/exact/suffix and persists selection; this convenience predicate is not credential authorization. Chooser disables while saving and rolls back on rejection. Current-tab hostname is read at owner initialization; that helper alone does not continuously track browser tab switches.

## MAILBOX-UI-007 — Verification and grants

Age default30min, rounded/clamped1–1440; grouping address(default)/website. Expiry=min(detected positive expiry,received+cap); receipt invalid/nonpositive or>2min future yields0. Deduplicate inbox/ID/kind/value; newest stable-sort reserves inbox/site-or-fallback/kind lane even after expiry, so older cannot become current. Archived fresh items earlier; deleted omitted. Group address→site or site→address, current mailbox first in address mode.

Compact selection preserves ID when present, otherwise first status=current. Countdown1s can mark expired without rebuilding collection; copy/open handlers do not separately disable on expiry. Global maps read only while history expanded/front/notcollapsed; generation invalidates stale results, bag changes debounce100ms. History initially shows current/unexpired; Show history reveals earlier/expired with manual Copy/Open message/Open link still available. Manual action is not a validity guarantee. Choose history item switches/rechecks mailbox then selects/closes; missing source shows failure.

OTP fill grant uses directional scope; autocopy is exact normalized host. WebMCP now uses three explicit choices in a responsive group: Allow all for this exact host, Allow once for this tab until navigation/close, and Never until changed. An exact decision overrides inherited grants without removing a parent's permission for other hosts; shared cross-context locking protects persistent decisions. Save failures log/toast. See [site consent contract](../03-architecture/Message-Links-and-Site-Consent.md#req-consent-001--three-explicit-choices). Clear all confirms, calls background, invalidates old reads and reports result. Attention compares first-item ID; selecting category marks seen for this session. Preferences initial read is revision-guarded against storage events; busy saves normalize a merged stored value, retaining old state on error.

## Acceptance

| ID          | Scenario / expected                                                                |
| ----------- | ---------------------------------------------------------------------------------- |
| AC-MBOX-001 | Selection while header hovered hides action rows and pin                           |
| AC-MBOX-002 | Drag6th with5selected applies action to6                                           |
| AC-MBOX-003 | Small30and virtual100list: every row reachable, cursor crosses DOM boundary        |
| AC-MBOX-004 | Query with starred/label/stored-locally verifies documented cross-mode differences |
| AC-MBOX-005 | Old verification read finishes after clear: no stale publication                   |
| AC-MBOX-006 | Collapsed dock, RTL arrows/Home/End: category remains/reveals content              |
| AC-MBOX-007 | Always with autoExtend off makes one shared toggle/immediate renew                 |
| AC-MBOX-008 | Multi-label blank removes; nonempty merges                                         |
| AC-MBOX-009 | Expired history displays expiry; manual actions are not guaranteed valid           |
| AC-MBOX-010 | Recipient-only filter distinguishes FilterList from filter-strip eligibility       |

Cases are specified, not freshly executed.
