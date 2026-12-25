# Duration, telephone, Deal and Unsubscribe behavior

Status: **IMPLEMENTED**, 2026-10-21. Extends [message code evidence](Message-Code-Evidence.md) without changing code expiry, user opt-in or clipboard policy.

## MAILCODE-006 — Reject durations and telephone evidence

The shared candidate checker rejects numbers joined to known duration words, including `24horas` and `18months`, and numeric occurrences immediately followed by a recognized duration unit. Its English/Spanish/French/German/Arabic/Japanese/Chinese/Thai corpus covers seconds, minutes, hours, days, weeks, months and years in their declared forms. Case and ordinary intervening whitespace do not turn a duration into a code. This is a finite vocabulary; it is not universal language understanding.

Before extracting a local OTP, remove complete telephone-anchor spans with `tel:` destinations, including entity-encoded schemes. Their labels and nested numeric blocks are not verification evidence. The evidence checker independently removes the same spans before checking already stored or AI-reported candidates, preventing an AI result from restoring a number found only in a telephone anchor.

Other telephone evidence is occurrence-based. A bounded numeric run is a telephone range when immediately preceded by a recognized contact label (Phone, Teléfono, telephone, mobile, call, fax, Telefon and localized equivalents), prefixed by `+`, or shaped as a longer telephone number. Labelled short telephone numbers are excluded too; an opening area-code parenthesis between the label and digits does not defeat that label. A closing area-code parenthesis followed by more digits is also telephone evidence for short local numbers, such as `(123) 4567`. Other longer unlabelled runs require at least nine digits and either one contiguous run or at least three groups of at most four digits each. This avoids misclassifying two adjacent six-digit code blocks as a telephone. A truncated numeric candidate contained only inside such a range is also rejected. A genuine code enclosed wholly in parentheses, such as `Your verification code: (482901)`, is retained.

If every occurrence is excluded, clear both `otp` and `otpCandidate`; no warning OTP badge should remain for known telephone/duration prose. A separately labelled legitimate OTP remains usable even if the same digits also occur in a telephone anchor/contact line. Bare six/eight-digit numbers without telephone evidence remain potentially legitimate codes under the existing supported/uncertain rules. Fully malformed/unclosed telephone anchors, unrecognized contact phrasing and arbitrary international formatting are not guaranteed to be classified perfectly.

New ingestion uses this classification before automatic side effects. Display mapping reclassifies existing rows. Manual Rescan updates persisted active/archived history and reconciles the old latest-OTP cache. There is no new automatic migration of every historical background/session cache on installation.

Evidence: `src/utils/otp/email-code-evidence.ts` (`durationCode`, `durationAfter`, `stripTelephoneLinks`, `phoneRanges`, checker); `src/entrypoints/background/parsing/otp.ts`; `email-storage.ts` ingestion/rescan; `email-mapper.ts`.

## MAILCODE-007 — Deal category

Optional `Email.isDeal` is computed independently of OTP/reminder metadata. It is true for a detected coupon, declared offer/sale/discount/deal wording in the subject, or one of the narrower numerical-discount body patterns. The passive localized Deal badge uses the shared Badge primitive and ticket icon. A deal without a coupon gets no invented coupon code. Deal and Coupon/Reminder/OTP can coexist. Promotion matching is heuristic and does not establish financial value or legitimacy.

`MessageCodeBadges.svelte` renders Deal in mailbox rows and reader metadata. The mailbox's badge-row visibility predicate includes `mail.isDeal`; offer-only messages must not hide the entire row. The rescan merge compares and updates `isDeal`, even if the OTP result is unchanged. Shared display projection carries the derived classification.

## REQ-UNSUB-001 — Sender-provided action in message details only

`findUnsubscribeLink` considers the raw MIME header section when supplied by the provider, unfolding continuation lines. A `List-Unsubscribe` header's angle-bracket destinations are tried in HTTPS, HTTP, then email order. Header parsing stops at the first blank line; body prose pretending to be a header does not qualify. If no actionable header destination exists, inspect closed HTML anchors for localized unsubscribe/opt-out wording in the visible label or decoded URL pathname/query. Relative, executable and unsupported schemes are omitted; no endpoint is invented.

`MessageUnsubscribeBadge.svelte` renders one native button containing the neutral mail-icon Badge when an action exists. It is used in the reader's current-message header and, for older thread messages, alongside their body controls. It has no mailbox-list consumer. The localized tooltip discloses the destination and possible confirmation. Native button keyboard activation follows the same action as pointer activation and stops row propagation.

Click opens the sender's HTTP(S) page or mailto draft through the browser tab API. Sender flows may unsubscribe directly or require confirmation; email-only flows may require the user to send the prepared message. The extension does not automatically submit arbitrary forms, send email, perform RFC8058 POST requests, or display an unverified “Unsubscribed” success. Opening failure logs and shows the existing localized operation-failed toast. This is an actionable shortcut to the supplied unsubscribe flow, not proof that every sender has removed the address.

Evidence: `src/utils/email/unsubscribe-link.ts`; `MessageUnsubscribeBadge.svelte`; reader call sites; eight UI locale dictionaries. `demo/unsubscribe-test.html` is a local inert confirmation fixture, not a real mailing service.

## Matching test matrix and acceptance

The same `tests/e2e/message-evidence-mirror.e2e.ts` file runs unconditionally in all three projects in `playwright.mirror.config.ts`. No engine-specific branches, weaker assertions or skip paths are used in this file.

| Acceptance ID   | Identical scenario / assertions                                                                                                                                                                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-MAILCODE-006 | Rescan nine duration/telephone fixtures seeded with obsolete OTP values; verify both stored fields are null, no list/detail OTP badge, and a real repeated-number verification code survives. The corpus covers 24 horas, 18 months, 1234 segundos, Phone:123456, Teléfono:12345678, +1 (202) 555-0199, 020 1234 5678, a tel:123456 anchor and Tel:(123)4567. |
| AC-MAILCODE-007 | A Spanish offer without a coupon renders Deal in list and detail, with no OTP.                                                                                                                                                                                                                                                                                |
| AC-UNSUB-001    | Unsubscribe is absent from the mailbox list, present in detail, reachable with Enter, and opens the exact local sender-action URL with its confirmation page. No unverified success is displayed.                                                                                                                                                             |

Unit evidence adds localized units, eight-language unsubscribe labels, header preference/unfolding, protocol rejection, repeated digits, genuine eight-digit OTPs, responsive badge rendering and visible navigation failure. The malformed/unclosed HTML and arbitrary telephone/language space is not exhaustively enumerated.

### Verified execution

| Lane                        | Results                                                                                                                                                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium engine preview     | 2/2 identical scenarios pass, zero skipped.                                                                                                                                         |
| Firefox engine preview      | 2/2 identical scenarios pass, zero skipped.                                                                                                                                         |
| WebKit engine preview       | 2/2 identical scenarios pass, zero skipped.                                                                                                                                         |
| Native Chromium extension   | Same two scenarios pass with the actual loaded extension and background worker.                                                                                                     |
| Isolated full unit suite    | 3,566 pass; zero failures; 19,671 assertions across 324 files.                                                                                                                      |
| Typecheck/check/audit/build | Zero type errors/warnings; formatting/lint pass; audit 28/28; Chrome/Firefox/Safari builds pass. Remote branch-protection verification still skips without a configured repository. |

Retained task logs: `.wxt/duration-mirror-verified-final.log`, `duration-native-verified.log`, `duration-all-tests-final.log`, `duration-typecheck-final.log`, `duration-check-final.log`, `duration-audit-verified.log`, `duration-builds-final.log`. The [parity report](../05-traceability/evidence/duration-deals/mirror-coverage.json) records each project, scenario and result. This establishes 100% scenario mirroring for this feature file, not 100% application test coverage. All three builds retain the pre-existing warning about the shared styles JavaScript chunk exceeding 500kB (now approximately 543kB, previously approximately 541kB); the warning has not been suppressed.

Engine previews execute each browser target's production UI/background bundles using simulated extension APIs. Firefox/WebKit preview passes are not native installed-extension/permission proof; WebKit on Windows is not Safari.app. Native Chromium additionally exercises real extension APIs. Screenshots render popup.html in a browser tab at 360px, not the browser toolbar popup container. No actual mailing-list subscription was changed.

![Native Chromium Deal and Unsubscribe](../05-traceability/evidence/duration-deals/native-chromium.png)

![Firefox engine preview](../05-traceability/evidence/duration-deals/firefox.png)

![WebKit engine preview](../05-traceability/evidence/duration-deals/webkit.png)
