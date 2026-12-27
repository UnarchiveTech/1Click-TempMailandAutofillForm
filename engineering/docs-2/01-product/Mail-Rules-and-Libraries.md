# Mail, search, automation and libraries

Status: **IMPLEMENTED** for the paths specified. Evidence: `entrypoints/background/address/email-storage.ts`; `features/address/{email-filters,use-saved-search-filters,mailbox-rules,message-tabs,verification-items}.ts`; `utils/{search/search-shortcuts,email/email-threads}.ts`; `ui/views/mailbox/{MailboxView,MailView}.svelte`; `features/attachments/attachment-library.ts`; `features/login-info/related-messages.ts`; `features/intelligence/{site-rules,address-usage}.ts`.

## FEAT-019 — Durable message ingestion

Under the email-storage lock resolve the mailbox's stable address ID; unregistered addresses cannot receive persisted bags. Deduplicate message IDs against stored bag, archived bag, durable seen-ID list and the current batch **within that mailbox only**. The same provider message ID in two inboxes is two records. Fill missing original_inbox, append and sort newest first, cap the current bag at the catalogued constant, and persist bag plus seen IDs in one storage write. Seen IDs prevent old provider messages from repeatedly becoming “new” while those IDs remain retained. The list is bounded at1000; after both bag and seen eviction this is not perpetual suppression.

[Mail Ingest and Remaining Helper Assertions](../04-engineering/Mail-Ingest-and-Remaining-Helper-Assertions.md) maps ten full files/53 test bodies, exact finite oracles and current rescan/cleanup/reuse/preview boundaries. No fresh run is inferred.

On persistence failure, retention cleanup runs and the messages are merged again into freshly read bags; if needed trim oldest mail down to at most20messages (bounded by normal cap). Only durable success triggers rules, notifications, analytics and OTP delivery. Exhausted storage attempts log and attempt to roll back the untracked new batch so later polling can retry. Side effects run outside the email-bag lock and do not block other bag mutations.

New-message side effects execute in order: inbox rules; latest new OTP broadcast/cache and optional sender-domain auto-copy; activity; guarded last-message timestamp; notification policy/snooze/digest; analytics increments. Latest OTP cache update rechecks under a separate lock and only replaces an older receipt. This pipeline's comparison sites sometimes use raw received_at; provider normalization remains significant. Snooze gates OS notifications, not OTP delivery. Notification-policy failure is logged and fails open to notifying the batch. Rules' silence removes messages from the notification set, including digest inclusion.

Digest applies when policy requests it and more than one notification remains. All-OTP digest uses OTP-only copy, mixed digest counts both classes, other-only digest shows at most three subjects/senders. Individual IDs encode message+address IDs, never full token-bearing magic URLs; click handling re-resolves the stored URL. Notification sound obeys its preference. Activity records OTP as masked bullets, not the actual code. Notification counters count requests made by this pipeline and are not proof that the OS displayed them.

### MAIL-STORAGE-001 — Lifecycle moves, retention and rescans

The email-storage owner resolves stable address ID first and otherwise uses case-insensitive logical address keys. Clearing an expired inbox's stored mail is an **archive move**, not permanent deletion: add archived=true, archived_at=now and original_inbox, append to its archived bag, remove stored bag. The combined archiveStoredEmailsAndCommitAddresses path commits supplied raw/encrypted-token address records with both logical maps under the email lock, preventing half of that specific lifecycle move from persisting. Other callers may use separate writes; do not generalize the coupled guarantee.

Archive cap is500messages across all bags. Sort newest by normalized archived_at, falling back to normalized received_at, keep exact object identities rather than message IDs (IDs can repeat across inboxes), remove emptied bags and log a warning with evicted count. Restore resolves current address ID or retained index ID, deduplicates against already stored message IDs within that bag, strips archived markers and marks restored history local_only with the best available local-history timestamp. The ID-backed restore writes stored then archived-empty sequentially under the lock; the legacy logical-map branch uses the coupled aggregate writer. Lock serialization alone is not crash-atomicity across those two writes.

Retention defaults active30days, archived90days. Nonpositive independently means keep all. Active age uses stored_at or normalized received_at; archive age uses archived_at as stored or normalized received_at. Keep strictly newer than cutoff, so equal timestamp is deletable. Enforce the archive hard cap even after ordinary retention. Commit errors log without throwing out of the cleanup helper's inner persistence catch. A quota failure in getStoredEmails or archive triggers retention cleanup and retry; retrieval retries only once. Deleted-count preview uses one supplied retention across both classes, not two independent windows.

Clear-all-OTPs sets otp=null in stored and archived messages and removes latestOtp under email→latest-OTP lock order. It does not simultaneously clear every isOtp flag or magic-link metadata. Rescan snapshots selected stored messages (archived optional) under lock, releases the lock for batched detection with cache bypass, publishes best-effort chunk progress, then re-reads current maps under lock and merges by address/class/message ID. Messages deleted or moved across classes during detection are skipped. Update otp/isOtp and magicLinks/hasMagicLink only when changed. Summary scanned is snapshot length; detected counts are changed records with a resulting positive detection, not every unchanged existing code/link.

After rescan, reconcile latestOtp against current **stored** bags only under its lock: retain cached entry if still represented and not older than a candidate, replace with newest remaining code, remove if none. This selection uses stored received_at comparisons; it is not a new freshness filter at this stage. Progress marker clears after successful detector return or no-op; detector exceptions depend on outer runtime-handler cleanup. No rescan-side notification proves remote code validity.

Storage breakdown scans serialized values using Blob size, not the browser's exact key+value quota accounting. Categories: recognized email bags/readEmails; enumerated settings/identity keys; cached success favicon/providerInstances; everything else. Returned category numbers are MiB-scale values although totalBytes and breakdown are bytes. Do not label every category value as raw bytes.

Evidence: `src/entrypoints/background/address/email-storage.ts`: clearStoredEmails/archiveStoredEmailsAndCommitAddresses/restoreArchivedEmailsToStored/enforceMaxArchivedEmailsLimit/cleanupOldStoredEmails/getEmailsToBeDeleted/clearAllOtps/rescanStoredEmails/getStorageUsage. These source-derived acceptance cases are not fresh execution results:

| Test ID     | Requirement      | Preconditions / steps                                                                      | Expected current behavior                                                                                                |
| ----------- | ---------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| AC-MAIL-009 | MAIL-STORAGE-001 | Repeat provider message IDs across mailbox bags; exceed the500global archived-message cap. | Cap using exact scoped message identity and newest retention, without deleting another bag's same-ID record by ID alone. |
| AC-MAIL-010 | MAIL-STORAGE-001 | Delete or move a message after rescan snapshots it but before detection merges.            | Skip snapshot targets no longer present in their original mailbox/class.                                                 |
| AC-MAIL-011 | MAIL-STORAGE-001 | Set one class's retention to0 while the other retains a positive limit.                    | 0disables age-based cleanup independently for that class; separate size caps still apply.                                |
| AC-MAIL-012 | MAIL-STORAGE-001 | Clear all OTPs with stored/archive messages and a global OTP cache.                        | Remove code values/cache as implemented; do not assume all isOtp or magic-link metadata is cleared.                      |

## FEAT-020 — Mailbox browsing and search

The mailbox is a list of messages for the selected address with optional subject-based threads; actions, verification/address strips and navigation adapt to selection and viewport. Status tabs are inbox, archived, deleted, storedLocally and all. Deleted wins; archived is local_archived, stored-locally includes local_only or local_archived and excludes deleted. Counts derive from the filtered dataset, not an independent server total. Label and starred filters then narrow the chosen status tab.

Default page size20; options10/20/30/50/100 are persisted. At more than50logical displayed rows use virtualization with estimate72px ordinary row,34px gap/header, overscan8, prefix-sum offsets and binary-search visible range. At50or fewer use progressively exposed full rows rather than a frozen virtual slice. Sort/filter changes reset visible count; mailbox switch resets tab/label/star/thread selection and forwarded filters. Load-more expands by current page size. Preserve scroll geometry with before/after spacers; variable-height changes invalidate measurements.

### RULE-012 — Query grammar

Supported tokens are `is:otp`, `is:unread`, `has:attachment`, `from:value`, `to:value`, `subject:value`, plus `!` forms. Tokenization respects single/double quotes and escaped matching quote/backslash inside quotes. Last assignment to the same scalar slot wins. **Negated boolean tokens clear a positive filter; they do not implement “only non-OTP/read/no-attachment.”** Negated from/to/subject are exclusion conditions. Remaining tokens join as one free-text substring.

Address matching: an @ term exactly matches the parsed bare address; a dotted domain term matches its exact domain or subdomain boundary; a dotless term remains substring matching. Display-name From values parse angle-bracket email. Free text case-insensitively searches subject, from/name, plain/body text and assigned/embedded labels/tags. All specified criteria combine with AND; multi-sender list matches any selected sender substring. Date-from is inclusive; date-to includes the day through +24h−1ms. Sorting supports newest/oldest, sender name/email ascending/descending and subject ascending/descending; equal keys resolve by string message ID. Input arrays are not sorted in place.

Text normalization cache admits at most4096 email objects and8Mi code units, validates source fields, and stops admitting when full rather than churning every search. Bodies are not lowercased for an empty query. These are performance bounds, not a result cap.

Any nonempty raw mailbox query enables cross-mailbox grouping from loaded stored maps and known addresses. Strip query shortcuts for free-text filtering, apply structured criteria per bag, preserve original_inbox, include current mailbox even with0matches, put current first then others by match count. Initially expose50matches per group, with50more per request. Selection universe includes **all matching groups**, not only rendered rows. Cross-mailbox selection keys include lowercased inbox + NUL + message ID. Changing filtering clears stale selection. A group collapse does not redefine an account's identity.

Save filters with name validation up to64chars, every structured criterion including senderEmail and unreadOnly, selected senders/dates/sort. Loading reconciles boolean query pills with flags, restoring explicit criteria and older query-encoded sender values. Duplicate filter handling reports the duplicate rather than falsely reporting a new save. CRUD failures log and toast. One current clearFilters path does not explicitly call setUnreadOnly(false); do not assume that helper alone clears every criterion (see gaps).

### RULE-013 — Thread grouping

Normalize subjects by repeatedly removing supported reply/forward prefixes (re, fw/fwd, aw and supplied multilingual equivalents), lowercase and collapse whitespace. Same normalized subject joins when participants overlap, or when within72hours of the thread's latest message **and sender domains equal**. Participants are based on from/from_name metadata, not RFC Message-ID/In-Reply-To reconstruction. Latest message is the newest; thread unread count aggregates members. Sort threads newest first. Thread IDs combine normalized subject and first assigned message ID. Row lookup maps index latest/nested IDs once.

## FEAT-021 — Read and act on messages

The complete reviewed reader owner, dialog interactions, shadow-link tooltip and export limitations are specified in [Message Reader](../02-interface/Message-Reader.md).

Read view owns current thread/message, subject/sender/date, OTP badge, magic-link actions, links badge opening a modal, labels, star, attachment metadata/download controls and sanitized body. Bodies render into an open shadow root; sanitized style blocks remain scoped there. Plain text is escaped before HTTP(S) linkification. Global HTML-rendering flags and theme changes cause re-sanitization. Image visibility is controlled separately: **MailView treats missing showImages as true** and offers per-message Load images when off. The sanitizer's img:false flag default alone does not describe MailView's observable default.

Links are listed in a dialog with favicon/fallback avatar, URL/label, copy/open actions; copying all joins URLs with newlines. HTTP(S) links may open; unsupported schemes cannot become download hrefs. Magic-link opening goes through the background's verification-link binding so a later confirmation page can update signup tracking. Open is an external navigation, not proof that the token was accepted. Sender counts load current mailbox only, generation-guarded; “other mailbox” count deliberately stays0 to avoid loading all bags.

Star keys and labels are mailbox-scoped, preserving same provider IDs across inboxes. Labels are comma-separated, trimmed and deduplicated; new catalog colors are written before assignment with best-effort compensation if the assignment fails. Bulk selection resolves every selected message and passes complete target arrays to archive/delete/restore callbacks, then clears selection. Bulk star makes all starred if any are unstarred, otherwise removes stars, against the latest stored list. Label undo currently merges affected keys from a snapshot; it lacks a visible generation check in this path and is recorded as a risk, not a universal guarantee of safe undo.

Swipe gestures when enabled: horizontal deadzone10px, clamp120px, commit beyond80px. LTR left deletes/right archives; RTL reverses. In archived/deleted tabs either direction restores. Animate240ms unless reduced motion. Long-press selects and opens context actions. Keyboard Escape cancels the newest transient selection/menu before page navigation. Printing from popup/sidepanel hands off to full app; exports include Markdown/EML and other export-wizard formats. Message tabs scope key by first message's mailbox+ID, preserve per-tab scroll, and on close choose next tab to the right, then nearest left, then first surviving tab.

## FEAT-022 — Inbox rules

Maximum40, first enabled matching rule in stored order wins **per message**. New rules prepend with version2 sender semantics; old sender rules lacking matchingVersion2 map to senderOrRecipient. Match case-insensitive substring over selected sender, senderOrRecipient, recipient, subject, body or anywhere; sender and recipient allowlists independently constrain full email, exact domain or @domain. These allowlists do not inherit the search domain-subdomain rule by assumption.

Actions: add a message label; schedule the **polling address record's mailbox** archive Ndays after first match; silence OS notification; copy newest fresh matching OTP once per batch independent of global autoCopy; open a prefilled forwarding mailto draft. Normally the record is the recipient; when original_inbox differs, matching/label ownership use that original recipient but archive still uses record.id/address. Forward does not send SMTP mail; at most one draft/rule/minute in the background module's current lifetime, including a cooldown consumed by a failed attempt. Action failures are logged/counted separately from match counts; successful match does not prove each action landed. Routine action catches and the outer ingestion catch preserve the mail pipeline; the leaf's Never throws comment does not cover every malformed matcher input.

Archive schedules retain first match time instead of extending on every matching mail. Store multiple site/mailbox source deadlines per address and execute earliest. Editing delay recomputes from scheduledAt; changing match signature, disabling or removing source removes its schedule. A one-shot archive alarm exists independently of mail polling, minimum1second. Before processing, revalidate current rules under site→mailbox→schedule lock. Consume due schedules only after processing succeeds; failure leaves retryable entries.

## FEAT-023 — Site rules and site/address relationships

Detailed helper precision: [Automation Rules and Deadlines](../03-architecture/Automation-Rules-and-Deadlines.md) specifies editor versus upsert/raw-save validation, actual match/allowlist and legacy version behavior, persistence-before-reconciliation, per-action count units, captured copy clock, draft cooldowns, raw signatures/multiple source deadlines, due-callback acknowledgement and shallow statistic shapes. Four complete existing test files are mapped with their native API/fixture limits.

Maximum40site rules, first enabled match. Domain pattern exact or wildcard/suffix with includeSubdomains defaulttrue; use shared directional public-suffix-safe matcher. Exact scope compares normalized host only. Rules may choose an identity, provider and archive delay. New rule prepends; move up/down adjusts priority; imported rules are disabled. Rules do not create a separate site account or guarantee signup success.

Address usage aggregates saved credentials by stable address ID or case-insensitive email and merges remembered site profiles. Per normalized domain retain login count, last-use max timestamp, memory flag and last identity/email; order newest first. This is recorded usage, not browser-history surveillance and not proof every possible account is known.

Sites subtab derives rows from saved logins, profiles, site-rule patterns, learned rejected-domain records and explicit WebMCP site decisions. It joins only addresses/identities still present, resolves persistent WebMCP grant coverage using the shared consent predicate, sorts by last-used then domain, and searches domain/address/identity/rejected domains/login username/name. Expand one domain; preserve selected domain while clearing query if domain still exists. Per-site actions link to credentials/inbox and copy email, and clear learned rejection domains. Legacy raw webmcp-only grants without another site source do not themselves create a row; new explicit decisions do. Temporary tab permission is not rendered as permanent access here.

## FEAT-024 — Attachment library

Build an **on-demand metadata index**, not a second persisted download repository. Merge archived then active maps by lowercased inbox+message ID; active bag wins duplicate metadata, retaining an older attachment manifest when a new list-only response lacks one. Exclude locally deleted messages. One entry per attachment; a hasAttachment message with no manifest gets a null/unknown attachment entry. Infer type from MIME (ignore parameters) unless generic octet-stream, then known filename extension or `.extension`; known labels uppercase extension. Sort newest received then stable key. Query NFKC+lowercase whitespace terms, all terms must occur in filename/type/from/name/subject/inbox; optional exact type and case-insensitive inbox filters. Do not fetch remote files during indexing. Download URLs must be HTTP(S) without embedded credentials; user initiates navigation. This feature does not inspect the OS Downloads directory or full-text index file contents.

## FEAT-025 — Related-message timeline

From a saved login, inspect only its email mailbox in stored+archived maps; active duplicate wins. Match sender registrable site or extracted magic-link registrable site to login domain; subject mention alone cannot associate mail. Shared-host tenant boundaries remain significant. Exclude deleted; sort newest first. Categories are hints: OTP/magic→verification, security subject terms, receipt/payment subject terms, confirmation subject terms, otherwise other. Classification is not authenticity or authorization. Missing message bodies are not fetched merely by this pure builder.

## LIBRARYHELP-001 — Merge, identity and manifest precision

The attachment builder scopes keys to JSON.stringify([lowercaseInbox,message.id]), without trimming inbox. The timeline instead trims/lowercases login email and bag addresses for matching/key scope. Whitespace-padded bag names can therefore behave differently between helpers. Neither helper deduplicates by subject, filename or received time. They iterate archived maps first, stored second, and each map's object/bag order; later same-key records spread over earlier fields without an explicit newest-version comparison. Missing properties retain earlier fields; an explicitly present undefined/false property can replace them. local_deleted filtering occurs after merge: an archived tombstone remains when omitted by newer record, but explicit false can override it. The comment that deleted messages never resurface is not an immutable deletion ledger.

Attachment builder separately selects a nonempty new attachments array; otherwise keep previous manifest, including when new array is empty. It then filters manifest members to truthy objects only, not a validated filename/MIME/URL shape. A nonempty invalid new manifest can displace an older useful manifest before that filter. Nonempty object members each become an entry; otherwise truthy hasAttachment produces one null placeholder, else no entries. No input mutation/deep-clone guarantee: message is shallow copied, attachment objects remain references.

Entry key is JSON.stringify([scopedMessageKey,partNumber??'',manifestIndex]); duplicate filename/part number can still yield separate rows, but changing manifest order/index can change key and source-preview identity. Attachment archived flag uses current bag OR current message flags with strict===true; it does not use prior merged flags. Related archived flag uses bag OR truthy merged flags. The same merged message can consequently carry different badge semantics in the two helpers. This distinction is active code, not a unified lifecycle rewrite by documentation.

Both rank via generic toMs(received_at) descending, then key.localeCompare. Output order on ties is the runtime's string comparison, not a new provider sequence or locale-aware mail order. Typed maps/bags and messages are assumed; neither pure builder provides universal corrupt-storage validation. Dialog refresh catches thrown builder errors and shows its load-error state.

## LIBRARYHELP-002 — File types, search and navigation

Explicit nonempty MIME, lowercased/trimmed before first semicolon, wins over filename except application/octet-stream. Filename extension must end the string and match ASCII letters/digits. Fallback map: pdf→application/pdf; txt→text/plain; csv→text/csv; jpg/jpeg→image/jpeg; png/gif/webp→image subtype; zip→application/zip; doc→application/msword; docx→application/vnd.openxmlformats-officedocument.wordprocessingml.document; xlsx→application/vnd.openxmlformats-officedocument.spreadsheetml.sheet. Unknown extension returns dotted lowercase extension, otherwise original generic/empty MIME. No byte sniffing, filename sanitization or trailing-whitespace trim. Type label uses first mapping match, so image/jpeg displays JPG, not JPEG.

Attachment search haystack contains filename, resolved type, from, from_name, subject and bag address, retaining only strings; join newline then NFKC/lowercase. Search is whitespace-split AND of substrings across that whole text, without quoted-phrase or mail-token grammar. Type filter is exact and case-sensitive; inbox filter lowercases but does not trim. Empty query matches all otherwise eligible rows. No attachment contents, size or download URL is searched.

attachmentDownloadUrl uses URL parsing, requires absolute HTTP(S) and rejects embedded username/password. It preserves canonical query/fragment and does not restrict private/public host or perform extension safe-fetch/DNS validation, since it opens a user-requested tab rather than fetching into privileged storage. It does not prove the destination is available, file content safe, filename chosen or disk write complete. No remote request is performed while constructing/filtering this metadata index.

## LIBRARYHELP-003 — Association and category precision

Timeline association uses senderDomainOf: first @ followed by characters until whitespace or >, lowercased with leading www removed; then registrable-site comparator normalizes and uses the project's curated public-suffix set/fallback. This is not verification of From authenticity or complete public-suffix coverage. Extracted magicLinks are already supplied records, not rescanned here; parse only HTTP(S) hostname. Association does not require a positive score, unexpired link or hasMagicLink=true. Invalid URL is ignored; a credential-bearing HTTP(S) link can still contribute its hostname because this helper only associates metadata and does not navigate it.

Category first accepts any truthy otp or hasMagicLink, without freshness/OTP-shape validation. Then subject substring corpora in order: security/suspicious/password/new sign-in or login plus French/Spanish/German/Japanese/Chinese/Thai/Arabic security phrases; receipt/invoice/order/payment plus the implemented translated receipt words; verification/confirmation/activation plus translated confirmation words; else other. Security wins a mixed security+receipt subject. No word boundaries or body scan: a larger word containing order can classify as receipt. Existing magicLinks array alone can associate a message without forcing verification category when hasMagicLink is false/absent.

Exact subject patterns, each case-insensitive, in evaluation order:

```text
security:
security|suspicious|password|new (?:sign.?in|login)|sécurité|seguridad|sicherheit|セキュリティ|安全|ความปลอดภัย|أمان
receipt:
receipt|invoice|order|payment|reçu|facture|recibo|factura|rechnung|領収|請求|发票|收据|ใบเสร็จ|فاتورة
verification subject fallback:
verif|confirm|activation|bestätig|確認|验证|ยืนยัน|تحقق
```

Timeline UI query independently searches only subject/from/from_name with NFKC/lowercase AND terms. It does not use the attachment haystack, domain/login identity line, mailbox, body or link URLs. Category filter and query intersect. Full field order, paging and preview behavior are in the dialog contract.

## LIBRARYHELP-004 — Evidence and live-owner boundaries

Both complete builders, both dialogs and MessageSourcePreview were reread. Unit attachment/timeline files were reread completely; attachment-library.e2e.ts and selected-features.e2e.ts were fully inspected, including their clipboard/shortcut sections. Existing tests were not run and no screenshots were newly produced. Detailed assertion mapping is in Testing Specification.

MailboxView mounts the attachment dialog from its opener flag. SavedLoginsView captures login id/domain/email on Related messages and clears it if vault locks or no exact matching current record remains; rendering also requires unlocked. The dialog itself has no automatic login-prop refresh effect. This is a parent-owned closure safeguard, not independent dynamic login-change handling in the pure helper.

## Acceptance cases

| ID          | Setup/action                                              | Expected                                                                      |
| ----------- | --------------------------------------------------------- | ----------------------------------------------------------------------------- |
| AC-MAIL-001 | Two inboxes receive equal provider ID                     | Persist and notify each independently                                         |
| AC-MAIL-002 | Seen mail evicted, provider returns it again              | No new-message side effects repeat                                            |
| AC-MAIL-003 | Storage writes fail completely                            | No notification falsely claims durable receipt                                |
| AC-MAIL-004 | 30messages, page20 then Load more                         | All30reachable; no frozen viewport slice                                      |
| AC-MAIL-005 | Search from:github.com with attacker suffixes             | github.com/subdomains match; notgithub.com and github.com.evil fail           |
| AC-MAIL-006 | !is:otp versus !from:spam.example                         | Former clears OTP-only; latter excludes sender scope                          |
| AC-MAIL-007 | Cross-inbox query>50matches/group, select all/archive     | Full matching universe selected, including offscreen rows; IDs mailbox-scoped |
| AC-MAIL-008 | Same subject from unrelated domains within72h             | No grouping solely on time                                                    |
| AC-RULE-001 | Two enabled matching rules                                | Only first rule controls each message                                         |
| AC-RULE-002 | Rule silence plus fresh OTP                               | Notification suppressed; OTP delivery still attempted                         |
| AC-RULE-003 | Rule archive deadline, more matching mail, disable source | Deadline not pushed out; disabling source removes that contribution           |
| AC-LIB-001  | Active duplicate lacks attachment manifest                | Retain known archived manifest; no remote request while indexing              |
| AC-LIB-002  | Related site name only in unrelated subject               | Not associated without sender/link-site match                                 |

For complete library dialog layout, filter/pagination defaults, storage refresh and source-preview focus/scroll behavior, see [Library and WebDAV Dialogs](../02-interface/Library-and-WebDAV-Dialogs.md).

| Test ID        | Requirement     | Preconditions and actions                                                                           | Expected current behavior                                                                                                                        |
| -------------- | --------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-LIBHELP-001 | LIBRARYHELP-001 | Archived/stored duplicates, padded/case-varied inboxes and explicit false/undefined deletion        | Exact per-helper mailbox scope and shallow overwrite; tombstone honored after merge, not immutable across explicit override                      |
| AC-LIBHELP-002 | LIBRARYHELP-001 | New empty/invalid manifest, duplicate filename/partNumber, reorder attachment indices               | Empty preserves old manifest; nonempty invalid list can displace it; object-only filter; index participates in key and source continuity         |
| AC-LIBHELP-003 | LIBRARYHELP-001 | Prior archived flag omitted in active duplicate, truthy nonboolean current flag                     | Attachment badge reads current strict flags; timeline reads truthy merged flags; no invented common predicate                                    |
| AC-LIBHELP-004 | LIBRARYHELP-002 | Explicit MIME conflicts with extension, JPEG alias, filename trailing whitespace, unknown extension | MIME wins except generic; first image/jpeg label JPG; exact suffix match; no sniffing or arbitrary extension support                             |
| AC-LIBHELP-005 | LIBRARYHELP-002 | NFKC/case/multiple terms, query syntax, exact type/inbox and unsafe/user-requested URL              | AND metadata substrings, no mail grammar/content search; type exact/inbox untrimmed; HTTP(S) credential-free navigation distinct from safe-fetch |
| AC-LIBHELP-006 | LIBRARYHELP-003 | Matching sender/link host with expired/score0 link, missing magic flag and mixed subject terms      | Association from supplied site metadata only; no freshness/authenticity proof; category uses flags then security→receipt→verification corpora    |
| AC-LIBHELP-007 | LIBRARYHELP-004 | Lock vault/change/delete captured saved login while related dialog open                             | Parent clears mismatched/locked snapshot; helper alone does not subscribe to prop mutation or read credentials                                   |
| AC-LIBHELP-008 | LIBRARYHELP-004 | Open preview/remove source; filtered attachment paging versus related search and Escape             | Existing dialog lifecycle applies; same modal/plain text preview, retained list/filter state and focus fallback, no new remote body fetch        |
