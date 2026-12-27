# Mailbox labels, scrolling and age-based cleanup

Reviewed: 2026-10-24. **IMPLEMENTED**, with validation results below. Supersedes older descriptions of unconditional permanent age deletion and reversed selector scrolling.

## Requirements

| ID             | Observable behavior and evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-MAILV4-001 | Prices and adjoining prose are not OTPs. Currency matching uses Unicode `\p{Sc}`, including euro, pound, rupee, yen and won. Dates without years (`Oct 18`, `18 October`) are excluded by shared calendar patterns used by extraction and cached/AI evidence validation. A separate real code remains eligible. Evidence: `src/utils/otp/calendar-ranges.ts`, `email-code-evidence.ts`, `src/entrypoints/background/parsing/otp.ts`.                                                                                                |
| REQ-MAILV4-002 | Every explicitly detected coupon receives a separate copy badge. English plural coupon/code/voucher labels and uppercase alphabetic siblings in labelled lists are supported. Repeated mentions are deduplicated case-insensitively. Evidence: `extractCouponCodes`, `MessageCodeBadges.svelte`.                                                                                                                                                                                                                                    |
| REQ-MAILV4-003 | Magic-link actions show original anchor/button text with a link icon. Labels are entity-decoded, markup-stripped, whitespace-normalized and capped at 80 characters. Missing, raw-URL or hostname-only labels use the existing localized fallback. The original label survives into verification history. Existing user-click navigation, expiry and signup association remain. Evidence: `src/utils/email/magic-link-label.ts`, `MailView.svelte`, `MailboxView.svelte`, `VerificationHistory.svelte`, `collectVerificationItems`. |
| REQ-MAILV4-004 | Verification previous points left; next points right. Both retain logical-direction flipping for RTL. Evidence: `MailboxView.svelte`.                                                                                                                                                                                                                                                                                                                                                                                               |
| REQ-MAILV4-005 | Downward list scrolling beyond the origin collapses the selector and action row; upward scrolling restores them. Collapsed selector is inert with zero margin/padding/height. The search header loses its extra top padding. A 250 ms guard ignores scroll clamps caused by resizing during the 200 ms transition. Reduced-motion preference removes the CSS transition. Evidence: `handleAddressBarScroll` and list scroll handler.                                                                                                |
| REQ-MAILV4-006 | Settings → Storage & Performance offers existing retention presets plus Custom duration (integer 0–365 days), followed by Move to Bin / Move to Archive / Permanently delete. Unknown/missing action defaults to Bin. Permanent deletion is an explicit choice with an irreversible-action warning. Evidence: `StoragePerformanceView.svelte`, `src/utils/email/mail-cleanup.ts`.                                                                                                                                                   |
| REQ-MAILV4-007 | Independent Bin retention defaults to 30 days from entering Bin. Integers 0–3650 are supported; 0 disables Bin age deletion. Missing/invalid/future Bin timestamps receive a full grace period starting at cleanup time. Evidence: `cleanupEmail`, `cleanupOldStoredEmails`.                                                                                                                                                                                                                                                        |

## Persistence, scheduling and processing

Exact localized additions and the clarified keep-Inbox option are preserved in the [eight-language copy overlay](../02-interface/copy/mailbox-cleanup-locales.json). This is a partial overlay on the existing dictionaries, not a replacement dictionary.

Existing scalar `emailRetentionDays`: default 30; 0 disables ordinary age cleanup; positive stored values normalize to 1–365. Presets: 7/14/30/60/90/180/365. A valid custom value saves on blur; invalid/empty input restores the current value.

New setting, included in existing settings backup/export/import allowlists:

```json
{ "mailCleanupSettings": { "action": "bin", "binDays": 30 } }
```

`action` is `bin | archive | delete`; unknown values become `bin`. Invalid Bin duration becomes 30. Finite nonnegative durations are rounded/capped at 3650. Saves merge through the existing retrying read/modify/write helper, disable controls while pending, and show localized success/failure feedback. Other extension surfaces' writes update the open view through storage-change events.

The existing service-worker cleanup alarm starts five minutes after creation when absent and repeats every six hours. Thresholds establish eligibility, not exact-second execution. Existing manual and quota-recovery callers share this routine. Mail and current policy are reread inside the existing email-storage lock. Logical-bag writes update associated metadata; persistence failures log and propagate so manual cleanup cannot falsely report success.

| State                                                                 | Result                                                                                                      |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Bin, valid timestamp, retention 0                                     | Keep independently of receipt age.                                                                          |
| Bin, elapsed duration at least `binDays`                              | Permanently remove; ordinary retention/action cannot shorten this clock.                                    |
| Bin, invalid/missing/future timestamp                                 | Keep and persist `local_deleted_at: now`.                                                                   |
| Ordinary Inbox mail newer than threshold                              | Keep.                                                                                                       |
| Old Inbox mail, Bin action                                            | Set `local_deleted: true` and `local_deleted_at: now`; retain logical bag.                                  |
| Old Inbox mail, Archive action                                        | Set `local_archived: true` and `local_archived_at: now`; repeated passes are idempotent.                    |
| Already locally archived or in saved archived bag, Bin/Archive action | Keep.                                                                                                       |
| Old mail, explicit Delete action                                      | Remove from its logical bag. Existing saved-archived-bag retention remains three times the ordinary period. |
| Invalid threshold/message age                                         | Keep.                                                                                                       |

Inbox age uses normalized receipt time, falling back to `stored_at` only when receipt time is absent. Fetching an old message today does not make it new. Archived-bag age uses `archived_at`, otherwise receipt time. These local policies do not request deletion from providers or remove operating-system downloads. Existing storage caps and quota hygiene remain separate; disabling age retention does not disable them.

The old-mail banner counts eligibility under the chosen action, excludes already archived records for idempotent Archive, and labels its action Apply. Bin expiry still runs with ordinary retention disabled.

Provider refresh reconciliation preserves local Archive/Bin flags and timestamps while accepting refreshed provider content. A provider-listed ID already present in the durable processed-ID list but absent from retained local mail is excluded rather than reviving a removed/evicted message. Local mail and processed IDs are snapshotted together under the same email lock to avoid mistaking concurrent ingestion for retirement. The existing processed-ID list remains bounded; this is not an unlimited provider-side deletion ledger. Evidence: `mergeProviderMessage` and `address-manager.ts`.

Upward wheel, vertical touch movement and in-list ArrowUp/PageUp/Home intent also restore the selector when collapse has made a short list fit completely and no native scroll event can occur. These do not prevent normal scrolling, keyboard dispatch or horizontal swipe handling.

## Detection boundaries

Exclusions apply per occurrence: `€123456` does not veto a separate `Your verification code: 123456`. Calendar/currency evaluation is local and provider-independent. Coupon detection requires explicit evidence; arbitrary uppercase prose alone is insufficient. Existing `couponCodes`/first-`couponCode` compatibility and clipboard purge feedback remain.

A sender's button label is display data, not proof of a safe destination or completed verification. It is rendered as text. Hostname/raw-URL fallback avoids exposing authentication tokens as button labels. Detection thresholds, expiry, inbox association and signup-confirmation tracking remain unchanged.

## Acceptance and validation

- `tests/unit/utils/mailbox-followup.test.ts`: currencies/dates, independent real codes, plural multi-coupon lists, inert original link text/history, Bin grace periods, archive idempotence, explicit permanent deletion and invalid thresholds.
- `tests/unit/features/address/email-storage-cleanup.test.ts`: actual ID-keyed bags, safe missing policy, archived preservation, persisted Archive, Bin expiry with ordinary retention disabled. Older permanent-cleanup cases explicitly select Delete.
- `tests/e2e/mailbox-followup.e2e.ts`: production rescan, multiple coupons/link labels, wheel scrolling and gap geometry, keyboard settings persistence, background Bin cleanup.

Verified for this revision:

| Check                       | Result                                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Typecheck                   | 0 Svelte errors/warnings; 876 TypeScript files without errors.                                                             |
| Unit suite                  | 3,719 passed, 0 failed; 345 files; 20,755 assertions.                                                                      |
| Audit                       | All 28 gates passed.                                                                                                       |
| Builds                      | Chrome, Firefox and Safari bundles built successfully, approximately 4.11 MB each; navigation and freshness checks passed. |
| Browser engine previews     | All 15 checks passed: the same five scenarios in Chromium, Firefox and WebKit.                                             |
| Unpacked Chromium extension | All 8 checks passed: the five new scenarios plus three reader/verification regressions.                                    |
| Documentation copy          | All 88 locale-overlay values match their active dictionaries exactly.                                                      |

Screenshots and the exact captured states are retained in [visual evidence](../05-traceability/evidence/mailbox-cleanup/README.md). The full suite initially caught two date-mask regressions: partial masking left a year behind, and numeric month fragments truncated a spaced OTP. Both were fixed, with the original regression expectations preserved. The initial settings browser failure was a test that focused an option directly instead of navigating the listbox's active choice; normal keyboard navigation now passes in all three engines.

Browser previews simulate extension transport; native Chromium loads the unpacked extension. WebKit preview does not establish native Safari support. Provider-refresh state preservation is covered by the shared merge helper's unit assertions and source wiring; these browser journeys do not exercise live provider services.

## Limits

Heuristics cannot guarantee correct classification for every language/template. Cleanup does not delete provider-hosted copies. Browser alarm delivery can delay work beyond its eligibility deadline. Quota caps remain independent. Blind reconstruction and native Safari execution have not been performed for this revision.
