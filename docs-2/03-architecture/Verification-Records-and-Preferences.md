# Verification records, expiry and preference ownership

Status: **IMPLEMENTED** from complete verification-items, verification-policy, otp-code, otp-magic-expiry and use-verification-preferences helpers, plus complete VerificationHistory and VerificationSettings components. Named MailboxView, email-mapper and mailbox-rule consumers were checked at their relevant sections. Provider instance/timing helpers were also read completely as corroboration of separate metadata contracts. No live account, clipboard, provider, browser or test execution occurred.

This chapter supplements [verification product behavior](../01-product/Backup-and-Detection.md#feat-018--verification-history-and-grouping), [host-page OTP panels](../02-interface/Verification-Panel-and-Tour.md), [mail presentation](Mail-Presentation-and-Print.md), [preference editors](../02-interface/Settings-Subpages.md#pref-ui-003--verification-age-settings-control) and [clipboard lifecycle](Clipboard-Lifecycle-and-Verification.md). The mailbox history and the host-page waiting panel have different admission and interaction rules.

## VERHELP-001 — Shared sentinel versus code plausibility

NO_OTP_SENTINEL is exactly six ASCII hyphens. isRealOtp accepts a string with nonempty trimmed content whose trimmed value is not that sentinel. It returns a boolean/type predicate without returning a cleaned code. Padded real text is admitted unchanged. It does not require digits, restrict length/character set, check freshness or prove a code is usable on a website. Content OTP filling has a separate stricter shape validator.

The history collector currently uses a different inline predicate: truthy otp.trim() and raw otp not exactly the sentinel. A padded sentinel therefore passes that collector even though isRealOtp rejects it. The underlying value is retained; the main strip removes whitespace for its visible button text but its copy handler passes the original value. Do not document universal sentinel normalization across all consumers.

Evidence: complete src/utils/otp/otp-code.ts and src/features/address/verification-items.ts; MailboxView copy button/handler; mailbox-rules uses isRealOtp with the effective expiry policy before choosing an automatic copy.

## VERHELP-002 — Estimated expiry and effective maximum age

The English text heuristic, its four ordered regex families, fallback 10/15/5-minute hints and receipt normalization are specified in [MAILHELP-002](Mail-Presentation-and-Print.md). Estimate and eligibility are distinct. A “valid for 99 hours” phrase can yield 99 hours because the numeric bound is applied before unit conversion; it is not a 24-hour duration cap. A minute-pattern match wins before an hour-pattern match because pattern order is fixed, rather than selecting the nearest or shortest phrase.

estimateExpiresAt uses positive receipt converted through toMs, otherwise Date.now, and adds the estimate or returns null when no duration is found. The email display mapper avoids calling it for missing receipt, preserving unknown age. Existing truthy provider expiry takes precedence in that mapper. The helper itself does not clamp a detected estimate to the user's age setting.

normalizeVerificationPreferences accepts an object-like input, reads a finite numeric maxAgeMinutes, rounds it and clamps to 1–1440; otherwise default 30. Numeric strings do not count. Only exact grouping=website selects website; every other value selects address. Return a new two-field object; drop extra fields. The source constant holds 30/address.

verificationExpiresAt normalizes receivedAt with toMs (strictly greater than 50,000,000,000 already milliseconds; otherwise seconds). Reject a nonfinite/nonpositive result or receipt strictly greater than now+120,000 by returning 0. Exactly two minutes ahead is permitted. Normalize the supplied maximum and compute receipt+minutes×60,000. For finite positive numeric detectedExpiry, return the smaller of this cap and its toMs value; otherwise use the cap. No requirement says detected expiry must follow receipt; an earlier positive detected time makes the item expired. The caller supplies now; this helper does not validate that argument or move receipt forward when mail is reread.

formatRemaining returns machine token expired at/below zero. Otherwise ceil remaining time to whole minutes, minimum one, then use the localized compact duration formatter. Thus a positive subminute window reads one minute and 90 seconds reads two minutes. Nonfinite deltas fall through to the shared formatter's nonfinite-to-zero behavior, not a dedicated invalid/expired result.

## VERHELP-003 — History item projection and identity

collectVerificationItems receives an array of inbox address/email arrays, maximum minutes and now. It produces every admitted code/link item; there is no helper-owned history count cap, timer, storage access or network call. Typed inputs are assumed: it does not perform complete runtime schema validation of arbitrary inboxes/emails/links.

Skip an email when local_deleted is truthy. Keep archived messages for history. OTP admission is the inline predicate above; store the original value. For website metadata prefer truthy from_address, otherwise from, otherwise empty. Use the first angle-bracket address when present, otherwise that string; take the substring after the last @, trim/lowercase, require a dot and no whitespace/angle brackets/slash, then getRootDomain. A bare dotted host without an @ can pass; this is association metadata, not sender authentication.

For every magicLinks entry, parse its URL and admit only HTTP(S). Keep the original URL string, derive website from parsed hostname and use link.expiresAt || email.otpExpiresAt as the detected time. There is no score threshold, host ownership, credential-component, public-address or received-message authentication check in this collector. Falsey link expiry such as 0 falls back to email expiry; a truthy invalid/negative value reaches verificationExpiresAt, whose rejection then falls back to the age cap.

| Output field    | Construction                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| id              | JSON array of lowercased inbox address, email.id, kind and exact value                               |
| kind/value      | otp with original code or link with original URL                                                     |
| address/website | Original inbox address and derived site root/fallback empty                                          |
| email           | Shallow email copy; preserve truthy original_inbox, otherwise inbox address                          |
| receivedAt      | Shared toMs of receipt                                                                               |
| expiresAt       | Effective expiry above                                                                               |
| status          | Initially current only when expiry > now, otherwise expired; lane pass can demote current to earlier |

Deduplicate by that exact ID before adding. Inbox casing is normalized for identity, but whitespace is not trimmed; code whitespace and distinct URL spellings remain distinct values. First occurrence wins even if the later duplicate carries a better body/expiry/archive flag. Nested objects/arrays still share references through the shallow copy. One email can yield an OTP and multiple links; their IDs distinguish kind/value.

Sort items by normalized receipt descending, relying on stable ties to retain input/provider order. No message-ID lexical sorting or secondary confidence score occurs here. Receipt rejection for effective age does not remove the item before sorting/lane reservation.

## VERHELP-004 — Lane reservation and grouping

Walk the sorted items once, using lane=[lowercased inbox, website || email.from || email.id, kind]. For each lane retain the first message ID. A current item becomes earlier if its email is locally archived or a different retained message ID already owns that lane. An expired item stays expired, but still reserves the lane. This is why a newer expired/archived item prevents an older longer-valid item from becoming current.

Reservation is by **message ID**, not individual item ID or value. Multiple links from the same latest email can all be current. A duplicate message ID with a changed code also does not establish “different newer message” in this pass. Missing/falsey IDs are not separately repaired. A far-future receipt can produce expiry 0 yet sort first and reserve the lane, suppressing older otherwise-current items. These are active projection rules, not proof that untrusted timestamps are accurate.

groupVerificationItems does not alter status, filter expiry or deduplicate. Address mode uses exact original address as outer key and website as inner key; website mode reverses them. Maintain Map insertion order, section order and supplied item order. Counts include all items, including earlier/expired. Address mode stably sorts currentAddress case-insensitively to the front; other groups retain order. Groups with case-varied address spellings remain distinct despite case-insensitive ID/lane/priority handling. Empty site keys remain available for an Unknown website UI label. No sort by group size/alphabet or implicit “latest only” projection exists.

## VERHELP-005 — Separate magic-link collector and reachability

collectVerificationMagicLinks is an exported pure helper with its own rules: nonarray input→empty; omit truthy locally archived/deleted emails; deduplicate on exact URL string across the supplied list; prefer larger **raw** received_at (default falsey 0), then larger score on equal raw receipt; preserve first on exact ties. Return candidates sorted by raw receipt descending, then score descending.

Candidates carry URL, label, score, host (falsey→empty), original email reference and link expiry || email OTP expiry || null. No URL parse/scheme check, effective maximum age, current/earlier lane, recipient separation or mixed-second/millisecond normalization exists here. It is not interchangeable with collectVerificationItems.

A repository src symbol search found only this declaration, with tests importing it; no application importer/call was found. The pure exported behavior is **IMPLEMENTED**, while using it as the current mailbox collection path is **NOT IMPLEMENTED in observed consumers**. MailboxView uses collectVerificationItems. Do not reconstruct two competing active link lists because a tested helper exists.

## VERHELP-006 — Preference controller and save acknowledgement

Each useVerificationPreferences instance starts from a copy of the defaults and saving=false. On mount register a local storage-change listener before reading verificationPreferences. Any matching local change increments revision and normalizes the new value. Apply initial read only if still mounted and no intervening matching event occurred. A rejected read logs and invokes the supplied failure callback only while mounted. Cleanup marks disposed and removes listener.

save(partial) returns immediately if this instance is saving. Otherwise mark saving, updateStoredObject on verificationPreferences with a normalizer/parser and normalized current+partial merge, then assign the returned preferences. This preserves the other current preference rather than writing an old two-field snapshot. It is not an optimistic field update. Failure logs and calls onFailure; finally clears saving. There is no explicit success boolean: ignored, successful and normally handled failed saves all resolve without a result value.

Initial-read revision protection does not extend to the save result. Storage events can update local state while a save awaits; a later returning result can assign over that newer local event. Saving is instance-local, not a global UI busy flag; the storage helper owns write serialization. A save already started is not canceled on unmount, and its result/error callback is not disposed-guarded. No direct controller unit test was found by the scoped symbol search; do not treat pure preference normalization tests as controller race tests.

VerificationSettings uses a number field min1/max1440/step1. Disable while saving. On blur, invalid validity/valueAsNumber restores the currently stored normalized value without saving; valid value calls save. Enter blurs the field. The mailbox grouping buttons call the same controller with grouping only and disable while saving. Both callers provide localized generic failure feedback.

## VERHELP-007 — Rendered history and mailbox selection boundaries

VerificationHistory derives groups, starts showHistory=false and does not persist that local disclosure choice. Grouping is persisted externally. It offers a pressed-state address/website button pair, then history toggle when there are items, loading status, error alert and an empty message when not loading with no groups. Loading/error do not suppress existing groups; error and empty can coexist. Group header count and section count are **all-item** totals even when only current rows are visible.

Native details gets open=true when showHistory or any section has a current item whose expiry is still > supplied now. Native summary supports keyboard collapse/expand. Without history, filter rows by that same predicate; with history show every item. Display status independently overrides to expired when expiry <= now, otherwise uses stored status. Show receipt relative/full-time tooltip, status/remaining time, code or site label, Copy and Open source message; link rows also have Open magic link. Optional row choice delegates onChoose.

Manual Copy/Open/Choose actions are not disabled for earlier/expired items. Copy uses the sensitive clipboard helper and localized success/failure feedback, catching exceptions. This age policy controls automatic/current presentation, not remote revocation or a ban on a user retrieving an old code.

MailboxView's global history read occurs only while expanded, front strip=verification and dock not edge-collapsed. Read active+archived logical maps, concatenate active before archive for each address, then collect. Request generation invalidates on effect replacement/close/selection/storage/disposal. Matching local bag/index changes invalidate immediately and debounce new reads 100 ms. New read errors log/toast; stale responses do not repopulate history. This does not make active/archive reads a single atomic storage snapshot.

The collapsed strip collects current inbox emails with Date.now at derivation. A separate one-second clock updates visible expiry/current-button identification and is passed to history; the helper itself has no ticking state. Selection resets when mailbox changes, otherwise retains a still-present selected ID even when it becomes earlier/expired. If missing, choose the first status=current item. Previous/Next traverse all collected items with boundary disabling, rather than only currently valid entries.

Choosing another inbox awaits selection and tick, then checks that the target is still selected and item still exists before collapsing history. Opening a source message resolves original inbox against live address metadata, reports failure when absent, switches if needed and rechecks after await before opening detail. This protects that asynchronous navigation from a newer inbox choice. Copying the selected OTP has no extra expiry check; the button's current-specific ID changes when expiry/status fails, but the manual copy control remains.

Clear all OTPs requests confirmation when a confirm callback exists, otherwise runs directly. On successful or absent response (only a truthy response with success=false throws), invalidate old reads, clear local global-history inboxes, increment revision and toast; failure logs/toasts. This UI acknowledgement is not proof of every background storage deletion, which belongs to the runtime handler.

Evidence: complete VerificationHistory/VerificationSettings; MailboxView history effect/storage listener, current/history derivations, strip clock, selection/actions and strip markup. Complete verification-history e2e source covers two scenarios; native pixels/screen-reader announcements and failure races were not executed.

## Source-derived acceptance cases

| ID             | Preconditions / action                                                                                                               | Expected current behavior                                                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| AC-VERHELP-001 | Shared sentinel helper sees padded real text, padded sentinel and arbitrary nonempty prose.                                          | Real/prose admitted unchanged by predicate; padded sentinel rejected; no code syntax/freshness guarantee.                                 |
| AC-VERHELP-002 | History collector receives exact versus padded sentinel.                                                                             | Exact omitted; padded sentinel currently admitted by inline raw comparison.                                                               |
| AC-VERHELP-003 | Normalize numeric string, NaN/Infinity, fractional/negative/large maximum and unknown grouping.                                      | Nonfinite/nonnumber defaults30; round/clamp1–1440; only exact website selects that mode.                                                  |
| AC-VERHELP-004 | Receipt in seconds/ms, zero/nonfinite and exactly/over two minutes future.                                                           | Shared unit threshold; invalid/nonpositive/over-skew expiry0; exact boundary admitted.                                                    |
| AC-VERHELP-005 | Detected expiry absent/later/earlier than cap or before receipt; reread at later time.                                               | Earlier positive detected time wins, invalid detected time uses cap, receipt never refreshed by reread.                                   |
| AC-VERHELP-006 | Text mentions minutes and hours,99 hours, no duration; positive90second countdown.                                                   | Ordered heuristic rather than nearest phrase;99hours estimate possible; no phrase null; countdown rounds to2minutes.                      |
| AC-VERHELP-007 | Same lowercased inbox/message/kind/value repeated with differing metadata; values differ only whitespace.                            | First exact item wins without metadata merge; differing raw values remain distinct; source email shallow-copied.                          |
| AC-VERHELP-008 | OTP sender has from_address/display address/bare domain; link has HTTP(S), nonHTTP scheme or credential URL.                         | Metadata extraction/site root; only protocol/parsing required for link admission; no score/authenticity/public-IP policy here.            |
| AC-VERHELP-009 | Newer expired or archived record and older still-valid code share lane; newer future-invalid receipt sorts first.                    | Newer reserves lane; older becomes earlier; invalid future candidate can reserve despite expiry0.                                         |
| AC-VERHELP-010 | Newest message carries several same-site links; two messages reuse same ID with different values.                                    | Lane message-ID identity can leave multiple items current; not a single-current-value guarantee.                                          |
| AC-VERHELP-011 | Group mixed recipients/kinds/sites, case-varied address spelling and current mailbox.                                                | Exact-key nesting preserves all rows; counts include history; case-insensitive current priority does not merge exact-key groups.          |
| AC-VERHELP-012 | Separate magic-link collector sees newer lower-score duplicate, equal-date higher-score duplicate, archive/delete and malformed URL. | Raw newest then score wins; archive/delete omitted; URL syntax and age not validated; current application path does not call this helper. |
| AC-VERHELP-013 | Storage event arrives before initial preference read finishes; component unmounts before completion.                                 | Revision/disposed protection prevents stale initial assignment; listener removed; read failure callback only while mounted.               |
| AC-VERHELP-014 | Save grouping while maximum changed; issue second save during pending; save fails.                                                   | RMW merges current preference; second ignored; failure feedback and saving reset; no success boolean.                                     |
| AC-VERHELP-015 | New storage event arrives during save or controller unmounts during save.                                                            | Save result/error callback has no corresponding revision/disposal guard; pending operation not canceled.                                  |
| AC-VERHELP-016 | Invalid/valid number field blur and Enter; grouping save pending.                                                                    | Invalid restores current value/no write; valid/Enter-blur save; relevant controls disabled during pending.                                |
| AC-VERHELP-017 | History default, expanded history, no-current group and loading/error with existing rows.                                            | Current-only rows until toggle; all-item counts retained; native details disclosure; error/loading do not erase groups.                   |
| AC-VERHELP-018 | User manually copies/opens earlier or expired item, or retains selection as it expires.                                              | Actions remain reachable; status/current identifier changes independently; no automatic promotion of older lane.                          |
| AC-VERHELP-019 | In-flight global history read followed by close/bag event; source inbox switch superseded by user selection.                         | Generation/debounce reject stale read; post-await inbox checks prevent stale source navigation.                                           |
| AC-VERHELP-020 | Confirm clear all; background returns false, missing response or success.                                                            | False result error feedback; missing/success follows local-clear/revision/toast branch; handler owns durable deletion.                    |

These authored cases are not fresh passing tests. Seven complete assertion files, including the provider metadata/timing corroboration, are mapped in [Testing Specification](../04-engineering/Testing-Specification.md#reviewed-existing-assertions--verification-records-and-provider-metadata). Current limitations and missing evidence are tracked in GAP-152–159 in the [gap ledger](../05-traceability/Documentation-Gaps.md).
