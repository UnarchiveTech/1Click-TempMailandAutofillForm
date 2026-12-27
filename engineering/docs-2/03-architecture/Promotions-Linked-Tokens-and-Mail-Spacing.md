# Promotions, linked tokens and mail spacing

Status: **IMPLEMENTED**, 2026-10-24. Supersedes affected historical OTP
URL-proximity, `news` sender classification and reader-clearance descriptions.

## REQ-MAILV5-001 — Word and promotion evidence

An ASCII-shaped candidate must not start/end inside a Latin, Greek or Cyrillic
word, combining accent or adjacent numeric token. JavaScript's ASCII `\b` is
insufficient: `Eleições 2026:` must not produce `es2026`. Existing adjacent CJK
verification-label behavior remains. Independent labelled codes still survive.

Arithmetic promotions `2+1 GRATIS!?` and `2 + 1 FREE!` are excluded, including
normalized `1GRATIS`/`1FREE` substrings. Existing currency, calendar, telephone,
duration, points and percentage exclusions remain.

Source: `src/utils/otp/email-code-evidence.ts`, `createOtpEvidenceChecker`,
`nonCodeRanges`; `src/entrypoints/background/parsing/otp.ts`, `extractOTP`.

## REQ-MAILV5-002 — Multiple coupons and discounts

Within commercial context, `using code` joins `use`, `apply` and `enter code`.
Coupons in separate sections retain message order and case-insensitive
deduplication. The supplied BOGOF mail yields **FABFREE**, **60TREAT**, **PUMPIT**,
with neither OTP nor uncertain OTP for 60TREAT. The prior detector recognized
only PUMPIT (the user's “oumpit” report refers to this code).

Deal plain-text extraction inserts spaces at tag boundaries, preventing
`OFFusing` concatenation. `30% when buying a bundle` is eligible with independent
discount context. The supplied mail's 30%, 60%, 75% become **Deal: 30–75% off**.
Unrelated tax/battery percentages remain excluded. Multiple coupons do not
invalidate an independently explicit authentication code; promotional tokens
cannot become either OTP badge variant.

Source: `email-code-evidence.ts`, `extractCouponCodes`;
`src/utils/email/deal-summary.ts`, `plain`, `extractDealSummary`.

## REQ-MAILV5-003 — URLs are link evidence

Remove anchors carrying `href`, including visible linked text, from OTP evidence.
Exclude protocol URLs, `www.` URLs and bare hostname/path URLs. Apply before
structural/text extraction and in shared cached/AI candidate validation. A code
inside a path/query or numeric link label alone cannot become an OTP. A separate
standalone labelled occurrence remains eligible. Coupon/magic-link extraction
continues to use original content. This intentionally supersedes historical
expectations that `Verify at https://example.com/123456` yields an OTP.

Source: `stripOtpLinks`, `extractOTP`, `createOtpEvidenceChecker`.

## REQ-MAILV5-004 — Newsletter sender restriction

Only whole `newsletter`/`newsletters` local-part tokens imply Newsletter.
`news@example.com`, `news+weekly@example.com`, display-name mentions and
subject/body keywords do not. Authentication sender hints remain additional
evidence, never an override of exclusions. Source: `senderMailSignals`.

## REQ-MAILV5-005 — Subject and spacing contracts

The supplied Japanese subject already trims through `cleanEmailDisplayText`.
Regression cases cover spaces, full-width spaces and decoded NBSP. Mailbox
subject markup no longer adds whitespace before the cleaned subject. No repeated
entity decoding or new MIME-header decoder is introduced.

Retain equal **8px** shell gutters at a 360px viewport. Selector-card 8px internal
padding and row 10px horizontal padding serve their own contents. Search has no
extra top inset after the selector's bottom margin. Mailbox tabs use 4px
top/bottom padding; ordinary and cross-inbox list frames have zero extra top
padding. These are mailbox overrides; other pages' spacing is unchanged.

Updated by [mail presentation and experimental API compatibility](WebMCP-Mail-Presentation-and-Translation.md):
the mailbox no longer opts into shared balanced scrollbar compensation. Search,
tabs and the list frame retain the shell's 8px horizontal inset; native scrollbars
consume their ordinary inline-end space inside the list. They no longer add a
second inline-start inset or margins around the search/tabs. Other views retain
their shared scrollbar behavior.

Reader formerly combined 80px fixed bottom padding, a measured toolbar spacer
and an additional flex gap. Remove the fixed padding and cancel the gap before
the spacer. Retain `bottom safe area + measured toolbar height + 12px` so the
last line remains reachable above controls. Measure the toolbar on mount and
apply spacer changes immediately; a 200ms height transition formerly left
insufficient clearance during fast WebKit scrolling. Later measurements remain
frame-batched. Sender-authored trailing whitespace is not discarded.

Source: `src/ui/views/mailbox/MailboxView.svelte`, `MailView.svelte`;
`src/styles/scroll-gutters.css` and AppShell supply shared gutters.

## Verification and limits

`tests/unit/utils/promotion-and-link-evidence.test.ts` covers exclusions,
independent real codes, separate coupon sections, discount range and trimming.
`tests/e2e/promotion-and-mail-spacing.e2e.ts` exercises production rescan, badges
and geometry at 360×600. Optional `MAIL_PROMOTION_EML_FILE` supplies the private
BOGOF email locally; CI uses synthetic evidence. Private raw EMLs are not copied
into repository fixtures. No sender URL is visited.

Before-change Chromium preview measurement: selector/list/row edges x=8,
width=344; search/tabs/list top padding=8px. Reader bottom padding=80px,
spacer≈53.3px, final-body-to-scroll-end gap≈156px. Final geometry in all three
preview engines and native Chromium: spacer=54px, body bottom=526, toolbar top=546,
scroller bottom=592. The line remains 20px above the toolbar. All **18 preview
checks** and **8 native Chromium checks** pass; native execution includes both
private supplied EMLs. Typecheck reports zero Svelte errors/warnings and no errors
in 878 TypeScript files; Chrome, Firefox and Safari builds succeed.

[Fourteen retained 360×600 images](../05-traceability/evidence/promotion-spacing/README.md)
include before/after captures and synthetic mail only. Private raw-email captures
remain in ignored local output. Engine previews are not native Safari/Firefox
extension-installation evidence. The first complete unit run had one unchanged
source-discovery test exceed its 5-second limit (3,732 passed); final suite status
is recorded below without weakening its timeout or assertions.

Final complete run: **3,733 passed, zero failures**, 346 unit files and 20,838
assertions; **28/28 audit gates** pass. The source-discovery test passed unchanged
on the complete rerun. Fourteen PNG dimensions and 389 local links in the index,
requirements matrix and new evidence/specification documents were validated.
Build freshness is confirmed for all three targets. Existing shared changes are
preserved and nothing is staged or committed.
