# Message reader and per-message dialogs

Current entity decoding, selection toolbar and Media links gallery behavior is specified in [Reader, gallery and page guides](Reader-Gallery-and-Page-Guides.md); it supersedes corresponding historical details below.

The 2026-10-23 continuation [Reader, verification and sender classification](../03-architecture/Reader-Verification-and-Sender-Classification.md) supersedes reader-strip, sender-click/count, preview and received-email class behavior below. The current reader has no verification strip or duplicate body Links/Media buttons; header controls and older-thread badge rows retain access.

Scope: SCR-006 mail reader, shared by standalone mailView and split detail. **IMPLEMENTED** source behavior, without fresh rendered/screen-reader verification. Evidence: `src/ui/views/mailbox/MailView.svelte`, `src/ui/components/composites/EmailBody.svelte`. See [UI Specification](UI-Specification.md), [Design Tokens](Design-Tokens.json) and [Control Catalog](../05-traceability/UI-Control-Catalog.md) for shared shells and exact declarations.

## READER-001 — Ownership and visible order

The current action target is selectedThread[0]; caller supplies newest-first order. Empty selection renders a compact no-message state. Otherwise render sticky subject card, scrolling thread bodies, optional unified verification region, bottom floating detail toolbar, previous/next edge chevrons and owned dialogs. Subject may display two lines. Double-click/touch-end on subject or sender copies it; Enter/Space also activates their role=button controls. Star is an independent aria-pressed button. Sender row includes20px favicon, sender-count tooltip and supplied display time with full locale-date tooltip.

Header badge order: OTP value, links favicon/count badge, magic-link presence, assigned labels, Add labels, local/offline state. Links badge ranks hosts by extracted-link count, shows up to3overlapping16px favicons, +remaining-host count and total links. Local-only means local_only or elapsed messageExpiresAt; age prefers local_only_since, local_deleted_at, stored_at, then received time. Thread count appears for multiple messages.

Thread bodies preserve supplied order. First thread header says latest; older entries use reverse position. Each body may show Load images, attachments, isolated body, links entry and its own labels. Download href accepts absolute HTTP(S) here; malformed/other schemes show metadata only. Anchor uses download, target=_blank, rel=noreferrer. This renderer does not itself reject URL credentials; the separate attachment-library builder has a stricter predicate.

Toolbar order: Archive, Delete, Download, Print, Forward, Mark unread, Create rule. XS responsive fitting; labels only when showToolbarLabels. Archive/delete/unread/previous/next delegate to caller; Create rule passes current sender. Disable chevrons at boundaries. Content clearance includes measured toolbar height, bottom safe area and12px. Scroll owner captures initial messageScrollKey/scrollTop, waits tick+animation frame for shadow layout, restores once, then publishes only to that captured key. Outgoing tab teardown cannot save into incoming tab's key.

## READER-002 — Body derivation and image policy

Prefer body_html. Otherwise HTML-looking body/body_plain is treated as HTML; plain text is escaped before HTTP(S) linkification and wrapped with pre-wrap, break-word, inherited font,14px type and1.6line height. HTML passes sanitizeHtml with allowStyleBlocks=true, resolved dark theme and allowImages=(showImages or per-message override), then safe bare-URL linkification. Never pass raw email to EmailBody.

Missing/unreadable showImages defaults true here. With false, an img tag or recognized legacy image marker enables Load images. Click adds its ID to an in-memory set and re-sanitizes without changing the preference. Re-sanitize on thread replacement, showImages change, htmlRenderingSettings change after sanitizer reload, and data-theme change. Dispose storage/theme/selection/store listeners on unmount.

EmailBody creates an open shadow root, keeps typography style first and replaces other children with a contextual fragment only when HTML differs. Remove anchor title attributes to avoid double tooltips; reapply persisted body-only zoom and allow text selection. Shadow DOM contains styles; sanitizer is the security boundary. Base14px/1.55, headings24/20/18/16px weight700, paragraph/list bottom12px, pre/code13px monospace, images max-width100%/radius4px, blockquote start rule3px. Exact remaining values are in Design-Tokens.json.

## READER-003 — Shadow-link preview and text selection

Shadow mouse/focus listeners see original anchors despite document retargeting. After250ms, show body-portaled destination host/full-URL tooltip for HTTP(S). Parsing resolves relative href against document origin before protocol filtering; relative source text is not an unconditional rejection. Center below anchor with6px gap, clamp8px to viewport and move above if needed. Inverse surface/ink,12px/1.45,7×10px padding, radius8px, maximum min(360px,92vw), tooltip layer, pointer-events none,120ms opacity. Hide on click, captured scroll, resize, blur, focus departure without continuing hover, detached anchor and teardown. Hidden tooltip is aria-hidden; helper adds no aria-describedby link.

Selected document text of1–499characters with measurable range shows Copy/Search mailbox bubble centered on range, with minimum left16px/top40px. Copy schedules purge; Search invokes parent. Both remove selection. Fixed dialog-layer bubble has no independent modal semantics or focus trap.

## READER-004 — Links and labels dialogs

Links dialog opens for a message with ordinary links, maxWidth=md, activity dialog:other. Split first-seen URLs into website/social groups; omit empty groups. Header Copy all joins URLs with newlines. Rows:36px favicon, truncated label/URL with full titles, Open-in-new and Copy. Inner max-height min(65vh,28rem). Ordinary Open validates HTTP(S) and creates a tab; only a URL explicitly detected as a magic link in its source message uses openSignupVerificationLink and address association. Media links opens a separate instance of the shared dialog with locally classified image/audio/video URLs, without remote media previews; actual attachment downloads are omitted from these lists. Success means navigation requested, not token acceptance. [Classification and consent continuation](../03-architecture/Message-Links-and-Site-Consent.md) provides the exact rules and acceptance criteria.

Labels dialog maxWidth=xs/activity dialog:label starts with current labels joined by comma. Existing choices append text. Parse comma-separated trims, drop empties, deduplicate exact spellings. New-catalog detection is case-insensitive. Picker follows first new label's hash until touched; color applies to newly created catalog entries, not existing colors. Busy-guard save constructs assignment map, writes expanded catalog first if needed, then assignments. Publish and close after success. Failure attempts catalog rollback when written, logs rollback error separately and shows operation failure. This is compensation, not a cross-context transaction or guarded undo. Header gear closes then navigates to label management. Cancel clears drafts; no independent dirty-discard confirmation exists in this owner.

## READER-005 — Copy, export, forwarding and print

OTP/magic Copy checks clipboard helper's boolean. Copy-all-links, subject, sender and selected-text handlers await it but do not all inspect that boolean, so some can announce success after false. No copy proves OS clipboard-history removal.

Download dialog maxWidth=xs/activity dialog:other closes before EML, Markdown or PDF/Print dispatch. EML looks up globally active address, not necessarily original inbox, then calls single-EML generator; no active address logs/returns. Filename replaces non-ASCII-alphanumeric/space characters in first50subject characters, then .eml. Markdown exports current message with localized From/Date, subject heading, ID and limited conversion: headings1–4, anchors, images, bold/italic/code/blockquote/paragraph/list/break and common entities. Filename is lowercase ASCII hyphen slug or email.md. It is not a full Markdown renderer. Blob downloads are initiated then revoked; toast denotes initiation.

Forward opens system mailto composer with localized forwarded subject/fields and current message.body or no-content text; no SMTP send. App Print sanitizes again and uses print helper. Popup/sidepanel opens app.html with printInbox/printEmail: window.open during gesture, then tabs.create fallback. Failure logs/toasts; successful sidepanel handoff toasts, popup does not because focus loss closes it. Print/PDF dialog and final save remain outside extension control.

## Acceptance

| ID            | Scenario / expected                                                                      |
| ------------- | ---------------------------------------------------------------------------------------- |
| AC-READER-001 | Thread3: actions target first; all bodies present; links selects its own message         |
| AC-READER-002 | Missing showImages enables; false blocks per sanitizer; per-message override stays local |
| AC-READER-003 | Switch tab during pending scroll restore: old instance cannot publish next key           |
| AC-READER-004 | Tooltip then scroll/remove body: hide without ghost at0,0                                |
| AC-READER-005 | Catalog write succeeds, assignments fail: retain dialog/error, attempt compensation      |
| AC-READER-006 | Popup window.open blocked: app-tab fallback; both fail gives feedback                    |
| AC-READER-007 | Copy all returns false: current handler can announce success; record limitation          |
| AC-READER-008 | EML from nonactive mailbox: verify active-address metadata dependency                    |

These are specified reconstruction checks, not executed results.

Exact projection, link extraction/classification, scanner/preview/stack behavior and print-intent timing/cleanup are specified in [Mail Presentation and Print](../03-architecture/Mail-Presentation-and-Print.md). The ≥250 ms print blocking heuristic is not proof of a saved PDF or cross-browser native-dialog parity.
