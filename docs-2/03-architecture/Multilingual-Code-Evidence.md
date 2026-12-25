# Multilingual OTP and coupon evidence

Status: **IMPLEMENTED**, 2026-10-24. Extends
[the linked-token and promotion corrections](Promotions-Linked-Tokens-and-Mail-Spacing.md).

## REQ-MAILV6-001 — Supported-language corpus

The configured detection-language set is now English, German, French, Spanish,
Italian, Portuguese, Dutch, Russian, Japanese, Simplified Chinese, Traditional
Chinese, Korean, Arabic, Hindi, Turkish and Thai. Thai verification, expiry and
reference labels are added to `src/config/otp-detection-lexicon.json`; the other
15 languages remain. This includes every UI language (UI `zh` corresponds to the
Simplified Chinese corpus). The corpus's language-set assertions must fail when
a configured language is added without corresponding examples.

Text is normalized to NFC for extraction and shared evidence checking, including
decomposed accented verification labels. `VERIFICATION_KEYWORD_GROUP` is shared
by extraction and evidence validation. Latin/Cyrillic/Greek word boundaries stop
`Кодекс 482901` from matching the `код` keyword inside a different Russian word.
Adjacent CJK labels remain supported. No host-page form or UI translation API
is changed by this corpus addition.

## REQ-MAILV6-002 — Coupons remain separate from authentication

Extend explicit coupon-label recognition with Italian `codice sconto` and
`codice promozionale`, Portuguese `código de desconto`, Dutch `kortingscode` and
`promotiecode`, Russian `промокод` and `код скидки`, Korean `할인 코드` and
`쿠폰 코드`, Hindi `कूपन कोड` and `छूट कोड`, and Turkish `indirim kodu` and
`promosyon kodu`, including dotted/dotless Turkish I variants. Existing English,
German, French, Spanish, Arabic, Japanese, Chinese and Thai labels remain.

Label connectors include German `lautet`, Italian `è`, Portuguese `é`, Hindi
`है`, Japanese `は`, Traditional Chinese `為`, Korean `는`/`은`/`입니다` and the
existing language connectors. The optional connector cannot become the coupon
itself. Colon/full-width colon, equals, dash and hash delimiters are supported.
Latin connectors must end at a token boundary: `Coupon code ISLAND25` and
`Code promo ESPRIT20` retain the full coupon rather than consuming `IS` or `ES`.

Recognized coupons cannot become confirmed or uncertain OTPs. Distinct labelled
coupon sections retain order, case-preserving values and case-insensitive
deduplication. Multiple coupons do not invalidate a separately labelled genuine
verification code.

Coupon labels cannot span the subject/body separator. Body whitespace is folded
before matching, but a subject ending in `coupon` must not consume `Code promo`
from the body and hide its first coupon.

Generic English `use/apply/enter code` uses sentence-local authentication context
and the subject's authentication cues. A discount footer elsewhere cannot relabel
`Use code 482901 to sign in` as a coupon. Explicit coupon labels remain eligible;
generic redemption instructions with local checkout/discount evidence also remain
coupons. Body/block extraction carries the subject into the same shared checker.
Recognized coupon occurrences exclude candidates overlapping them, preventing
`SALE25 at checkout` from becoming the longer fake OTP `SALE25at`. A distinct
full-token occurrence such as `Your verification code: SALE25AT` stays eligible.

## REQ-MAILV6-003 — Reject coupon placeholders and partial tokens

Apply one eligibility predicate to the first labelled token and each comma/list
sibling. Ordinary absence markers (`NONE`, `NICHT`, `KEINER`, `AUCUN`, `NINGUNO`,
`NESSUNO`, `NENHUM`, `GEEN`, `YOK`, related grammatical variants and explicit
`NOT_REQUIRED`/`NOT_APPLICABLE`/`NOT_AVAILABLE`) do not create coupon badges.
Existing prose exclusions such as `VALID`, `and` and `for` also apply to siblings.

Require a complete token boundary against Unicode letters, marks and numbers:
`SAVE20é` cannot be truncated to `SAVE20`. Exclude coupon occurrences overlapping
currency/calendar/numeric/email/percentage evidence ranges, including
`Coupon code: 2026/10/24` or `Coupon code: 100%`. A later separately labelled
valid coupon remains available even if an earlier label has no eligible code.

## REQ-MAILV6-004 — Ordinary numeric evidence

Duration exclusions cover Italian, Portuguese, Dutch, Russian, Korean, Hindi and
Turkish forms alongside existing language units. Examples include `24 ore`,
`24 uur`, `24 saat`, `24 часа`, `24시간` and `24 घंटे`. Telephone labels add
Portuguese, Dutch, Russian, Korean and Hindi forms. A plain local number under
one of those labels is not an OTP even near verification wording.

Exclude complete numeric runs separated by decimal/thousands/date/colon
punctuation (`1234.56`, `1,234`, `2026/10/24`, `12:3456`), rather than extracting
their shorter numeric pieces. Percentage exclusions include ASCII `%`,
full-width `％` and Arabic `٪`. Email addresses such as `123456@example.com`
cannot supply an OTP from their local part. An independent genuine occurrence
is still eligible; exclusions are applied by occurrence, not by banning every
matching value throughout the message.

## REQ-MAILV6-005 — Shared validation of references and links

`NON_OTP_NUMBER_LABEL` and `NON_OTP_NUMBER_LABEL_AT_END` derive from the same
configured reference/order labels and are consumed by both extraction and shared
cached/AI candidate validation. Previously the local extractor rejected a labelled
order number while a supplied candidate could be supported by nearby verification
wording. A reference occurrence is now excluded unless its immediate label is
itself explicit verification wording. Separate genuine code occurrences survive.

`parseAnchors` gains optional `{ includeUnclosed: true }`. Its default remains
closed-anchor-only for all existing navigation and magic-link consumers. OTP
stripping opts in so `Your code: <a href="/confirm">123456` does not turn the
unclosed anchor's linked text into an OTP. The terminated opening tag extends to
EOF in that mode, preserving a single linear walk. This does not implement a
complete browser HTML parser or change malformed-link navigation behavior.

## REQ-MAILV6-006 — Regression and reconstruction contract

- Shared fixture: `tests/unit/fixtures/multilingual-mail-evidence.ts`.
- Unit matrix: `tests/unit/utils/multilingual-mail-evidence.test.ts`.
- Browser matrix: `tests/e2e/multilingual-mail-evidence.e2e.ts`.
- Active implementation: `src/utils/otp/email-code-evidence.ts`,
  `src/entrypoints/background/parsing/otp.ts`,
  `src/utils/email/html-scan.ts`, and the detection lexicon.

Each language tests genuine codes in subject/plain text/HTML: leading-zero
six-digit, four/seven/eight-digit, mixed alphanumeric, hyphenated and spaced
forms. Negative cases test coupon absence, percentages, Unicode suffixes,
durations, decimals, telephone/email addresses and supplied reference candidates.
Positive controls append an independent genuine code to those negative messages.
The browser matrix rescans production logical mail bags, replaces cached false
codes/coupons, checks persisted results, and renders both coupon and genuine-OTP
badges for every language using the same cases across engines.

Mixed-content cases also rescan an actual OTP with a discount footer and a generic
coupon with nearby prose. The former retains its OTP and clears its stale coupon;
the latter retains its coupon and clears the stale joined OTP.

These are finite heuristic corpora. Text-language support does not mean all
numbering systems or every natural-language phrase is recognized. Existing OTP
tokens remain 3–8 ASCII alphanumerics containing a digit, with supported space/
hyphen normalization. Coupon tokens remain 3–32 ASCII alphanumerics/underscores/
hyphens. This pass does not add recognition of non-ASCII code digits, infer
arbitrary coupon words or prove validity with an external website. Tests use
synthetic local mail and perform no real account creation or provider deletion.

The engine-preview harness declares UTF-8 on its synthetic background document.
Classic scripts otherwise inherit Windows-1252 on Chromium, corrupting localized
patterns even though native extension workers use UTF-8. The browser matrix
asserts that encoding before testing detection. This is a test-transport fix,
not a claim that native Firefox or Safari extension execution was tested here.

## Verified results — 2026-10-24

| Validation                         | Result                                                                                                  |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| New multilingual unit matrix       | 206 passed; 2,209 assertions                                                                            |
| Complete isolated unit suite       | 3,939 passed, 0 failed; 347 files                                                                       |
| Typecheck                          | 0 errors and 0 warnings; 881 TypeScript files checked                                                   |
| Formatter and Biome check          | Passed                                                                                                  |
| Audit                              | 28/28 gates passed; remote branch-protection lookup skipped because no repository remote was configured |
| Chrome, Firefox and Safari builds  | All passed; freshness checks passed; each target approximately 4.12 MB                                  |
| Three-engine preview regressions   | 21 passed: four multilingual groups and three existing promotion/rendering/spacing cases per engine     |
| Native unpacked Chromium extension | The same seven scenarios passed, including all 16 detection languages                                   |

The browser matrix uses the configured 50-message page size so each forty-message
language group is rendered without changing detection settings. It also checks a
coupon beginning with `IS` without a delimiter to detect connector truncation.
Preview execution uses production target bundles with simulated browser APIs;
native Chromium uses a fresh isolated extension profile. Neither establishes
native Safari/Firefox extension parity or acceptance of a code by a live website.

Reproduce the unit matrix with
`bun test --isolate tests/unit/utils/multilingual-mail-evidence.test.ts`.
Run the two browser files `tests/e2e/multilingual-mail-evidence.e2e.ts` and
`tests/e2e/promotion-and-mail-spacing.e2e.ts` with `playwright.mirror.config.ts`
for all three engines, then the default configuration's `extension-chrome`
project for native Chromium. Build all targets first and do not rebuild while
the tests read those outputs. Local logs are gitignored under
`.wxt/multilingual-{unit-final,audit-final,browser-release,native-release}.log`;
preview reports are under `.wxt/e2e-mirror/multilingual-release/`.
