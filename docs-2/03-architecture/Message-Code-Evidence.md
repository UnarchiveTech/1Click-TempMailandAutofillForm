# Message code evidence and classification

## MAILCODE-001 — Verification, possible codes and coupons

The message model distinguishes five independent facts:

| Field          | Meaning                                                                                              | Automatic verification behavior                                             |
| -------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `otp`          | A code-shaped result with recognized verification context                                            | Existing OTP expiry, cache, broadcast, opt-in autofill and copy rules apply |
| `otpCandidate` | A code-shaped result with no recognized verification context                                         | Manual copying from a warning badge only; classification clears `otp`       |
| `couponCode`   | An explicitly labelled promotional code                                                              | Manual copying from a separate coupon/ticket badge; not an OTP              |
| `isReminder`   | Recognized reminder wording in the subject/body                                                      | Passive Reminder badge; no new timer, notification or scheduled task        |
| `isDeal`       | Coupon evidence, recognized offer wording in the subject, or a narrower discount pattern in the body | Passive Deal badge; no coupon or verification token is invented             |

Optional fields preserve compatibility with older records. Classification returns explicit nulls for absent codes. The display mapper rechecks legacy recorded results against their original subject/body; it does not blindly trust an old `isOtp` flag. It does not fabricate a code when extraction found nothing.

Evidence: `src/utils/types.ts` Email; `src/utils/otp/email-code-evidence.ts`; `src/utils/email/email-mapper.ts`.

## MAILCODE-002 — Negative evidence and ambiguity

The [duration, telephone and unsubscribe continuation](Duration-Phone-Deals-and-Unsubscribe.md) extends this contract with localized duration-unit rejection, explicit telephone-link exclusion, independently detected Deal badges and details-only sender unsubscribe actions. Its mirror report proves identical scenarios across three engines, separately from native extension coverage.

The local detector retains its existing keyword, HTML-block, subject, standalone and expiry fallback ordering. Every proposed candidate now passes a shared evidence check. Known non-code shapes include discount amounts such as `20off`/`20on`, ordinal suffixes, short clock/time-unit text, compact AM/PM ranges, and sequential word-number families such as group1/group2/group3. An explicitly labelled verification token may legitimately resemble a group name. A rejected first keyword match does not prevent searching later matches for a real code.

Existing local calendar masks still cover localized month names, numeric/ISO/CJK dates and valid compact dates. The shared evidence check also rejects a year occurrence in a written/numeric/CJK calendar context before accepting nearby generic verification words. A separately labelled genuine code of `2026` remains possible even when the same year appears in an expiry date.

The existing multilingual OTP keyword lexicon supplies recognized context. Unknown language is uncertainty, not proof of validity or invalidity: an extracted standalone token can become `otpCandidate`. A message without a detected token gets no OTP badge. None of these heuristics prove a site's acceptance, detect every language, or guarantee that every supported-looking code is genuine.

Evidence: `src/entrypoints/background/parsing/otp.ts`; `createOtpEvidenceChecker`, `assessOtpEvidence`. The checker normalizes the input and collects coupon evidence once per extraction pass, without a process-wide message cache.

## MAILCODE-003 — Coupon and reminder rules

Coupon labels cover English, German, French, Spanish, Arabic, Japanese, Chinese and Thai vocabulary. A use/apply/enter-code construction additionally requires commercial context such as a discount or offer. Tokens are 3–32 ASCII letters/digits/underscores/hyphens; pure letters are allowed for coupons. Instruction words such as below/here/expires are excluded. The first labelled coupon is displayed; every recognized coupon token is excluded from OTP classification. A real verification code and a different coupon can coexist in the same email. A percentage discount with no code does not invent a coupon.

Reminder matching recognizes explicit localized reminder wording in subjects and a smaller corpus of reminder/due/appointment statements in bodies. This is a heuristic category. Reminder, coupon and OTP metadata may coexist. Detection does not infer an exact appointment time or schedule a notification.

Evidence: label/pattern declarations and `classifyEmailCodes` in `email-code-evidence.ts`.

## MAILCODE-004 — Persistence, rescanning and effects

`storeNewMessages` classifies copies of incoming messages before its storage lock and before notification, automation, analytics, cache and broadcast side effects. Uncertain results retain the candidate but clear `otp` and `isOtp`, so new-mail consumers cannot treat them as supported OTPs. Ordinary email-received handling remains available.

The existing manual rescan applies the same classification to current stored and archived messages under the existing snapshot/merge locking contract. It replaces obsolete metadata, including `isDeal`, and reconciles the global latest-OTP cache through the pre-existing rescan logic. Clear all OTPs clears both `otp` and `otpCandidate`; coupon/reminder/deal metadata is retained. Display-time reclassification does not itself persist a migration or rewrite a previously populated background/session cache; use the existing rescan to repair persisted historical detections.

Both configured local and AI detections pass through this storage boundary; known bad AI-reported shapes do not bypass it. This is not a claim that the AI provider itself became accurate, nor that every historical raw-storage consumer runs a migration on read.

Evidence: `src/entrypoints/background/address/email-storage.ts` storeNewMessages/rescanStoredEmails/clearAllOtps; existing DSL detection callers remain unchanged.

## MAILCODE-005 — Badge contract

`MessageCodeBadges.svelte` is shared by mailbox list rows and message-detail metadata. Supported codes render `OTP: value`. Possible codes prepend the warning icon, use warning colors and expose localized possible-code/manual-copy guidance. Coupon badges use the official Material Symbols Outlined `local_activity` ticket glyph, a Coupon label and the code. Reminder uses a schedule icon and localized Reminder label.

Code badges support Enter/Space and pointer copying, stop row propagation, and preserve the existing sensitive-clipboard purge path. Coupon copying uses generic copy success/failure feedback. Supported and possible code copying can use the caller's existing OTP copy action. A single pointer click does not copy on both mousedown and click. Badges remain compact; values can truncate visually while their accessible name retains the value. The existing hide-OTP-label preference also hides possible OTP badges; coupons/reminders remain independent.

New copy/warning/category strings exist in all eight UI locales. No separate top-level page or reminder settings are added.

## BACKUPMARKER-001 — Validation-discovered repair

A repeat full-suite run exposed an intermittent, unrelated cross-device restore failure: a valid `_enc_:`-marked sidToken failed the heuristic non-printable-byte threshold and was silently left under the backup key, without being counted as a failure. The isolated backup suite passed on rerun. A deterministic fixture with a fixed test-only zero key and ASCII nonce reproduced the misclassification; its raw ciphertext has only about 22.6% non-printable bytes, below the heuristic's 35% threshold.

`reencryptCiphertextStores` and its matching `inspectCiphertextStores` boundary now treat `_enc_:` as authoritative. Explicitly marked values must attempt decryption regardless of the heuristic. A malformed or foreign-key marked value contributes to the failure counter rather than being mistaken for legacy plaintext; without an available key, inspection counts the marked value structurally as migratable. Prefixes and input immutability are preserved. Unmarked legacy values retain their existing heuristic, including its documented ambiguity. No key derivation, cipher or parameter changed.

Evidence: `src/utils/security/crypto.ts`, both matching prefix checks; `tests/unit/utils/crypto-reencrypt.test.ts`, AC-BACKUPMARKER-001 (valid printable-looking encrypted data) and AC-BACKUPMARKER-002 (malformed marked data). Both new assertions failed before the repair; the combined re-encryption/backup suites then passed all 80 tests. The earlier failed full run is retained in `.wxt/message-codes-units-verified.log`; before/after evidence is in `.wxt/message-codes-marker-before.log` and `message-codes-marker-after.log`.

## Acceptance and verification

| ID              | Acceptance                                                                                                                        | Evidence                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| AC-MAILCODE-001 | Discounts, given November/range dates, 5 pm–6 pm, 3h ago and repeated groups are rejected in subject, body and HTML forms         | `tests/unit/utils/email-code-evidence.test.ts`; existing OTP detector suite             |
| AC-MAILCODE-002 | Unknown-context result retains a candidate, clears automatic OTP fields and never broadcasts/populates latestOtp on new ingestion | Evidence unit suite; `email-storage-seen-loop.test.ts`                                  |
| AC-MAILCODE-003 | Eight-language coupon/reminder examples classify independently; real OTP and coupon coexist                                       | Evidence unit suite                                                                     |
| AC-MAILCODE-004 | Warning is accessible, keyboard copy fires once, coupon uses ticket geometry and Reminder text is rendered                        | `tests/unit/components/composites/message-code-badges.test.ts`                          |
| AC-MAILCODE-005 | Built UI displays the four badge states, 14px ticket geometry, keyboard opening and separate detail badges at popup size          | `tests/e2e/message-code-badges.e2e.ts`; native Chromium execution and screenshots below |

Verified on 2026-10-21:

- Full isolated suite: **3,521 passed, zero failed**, 19,519 assertions across 321 files (`.wxt/message-codes-units-complete.log`). This includes the two deterministic backup-marker regressions.
- Audit: **28/28** (`.wxt/message-codes-audit-complete.log`), including translation completeness and generated minimal dictionaries. Typecheck: zero errors/warnings. Scoped formatting/repository check and Chrome/Firefox/Safari builds passed (`.wxt/message-codes-typecheck-final.log`, `message-codes-check-final.log`, `message-codes-builds-final.log`).
- Native Chromium extension: **5/5 browser tests passed** in 23.4 seconds, covering the new badge journey, both existing per-site OTP auto-copy cases, recipient/grouping keyboard history, and expiry non-revival/settings. The old history fixtures now include their real code text; all original assertions are retained. Evidence: `.wxt/message-codes-complete.log` and its screenshot directory. The installed Chromium-1243 executable was selected explicitly because the runner's preferred Chromium-1248 download was absent.
- Screenshots were taken from the rebuilt popup document at 360×600 with test mail and transitions completed by Playwright's screenshot capture option. The actual warning, coupon/ticket and Reminder detail badges were visually inspected. The popup document ran as a browser tab; this is not proof of native browser-action container behavior or native Firefox/Safari UI coverage. No external signup/provider operation was performed.

Retained visual evidence inside this specification: [possible OTP warning](../05-traceability/evidence/message-codes/message-uncertain-detail.png), [coupon badge](../05-traceability/evidence/message-codes/message-coupon-detail.png), [Reminder without a year OTP](../05-traceability/evidence/message-codes/message-reminder-detail.png).

Preservation checks compare the task-start unstaged binary diff outside intentionally edited files and the staged binary-diff hash. The staged hash remains `55a37d9efa9c558c7a90abf464f53bc82f635e23fbac98c74dde441f7b9bd21e`; unrelated unstaged blocks are unchanged. No files were staged or committed. Frozen reconstruction evidence remains historical; it was not regenerated to hide source changes. These finite results establish the tested examples, not perfect classification of arbitrary mail.
