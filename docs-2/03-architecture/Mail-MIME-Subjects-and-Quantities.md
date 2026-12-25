# MIME text, mailbox subjects and quantity exclusions

Status: **IMPLEMENTED**, 2026-10-24. Extends
[multilingual code evidence](Multilingual-Code-Evidence.md).

## REQ-MAILV7-001 — Decode the text MIME part

`mime-text.ts` decodes transfer-encoded bytes before the declared charset.
Base64 and quoted-printable retain the existing UTF-8 and legacy-charset paths.
Raw UTF-8 strings are already JavaScript Unicode and must not be reinterpreted
as single-byte text. Legacy raw byte strings still pass through their declared
decoder, including ISO-2022-JP with `Content-Transfer-Encoding: 7bit`.

`mime-html.ts` shares one bounded multipart traversal for HTML and plain text:
maximum depth 12, maximum 256 visited parts, folded/unquoted boundaries accepted,
attachment parts excluded. The first inline part of the requested type wins.
Headerless HTML retains its prior compatibility path; an envelope without a
Content-Type can supply default plain text. A malformed base64 part returns null
and leaves provider fallback content available. Unsupported charset labels retain
the prior UTF-8 decoder fallback.

The supplied SP message declares ISO-2022-JP and is Japanese. Its ASCII escape
sequences are encoding instructions, not missing font glyphs. Decoded plain MIME
text now reaches provider ingestion, list/hover previews, reader formatting and
shared code classification. The reader escapes it before linkification/HTML
insertion. Raw source remains unchanged for export. Bytes already irreversibly
lost by an upstream provider cannot be reconstructed from replacement characters.

Evidence: `src/utils/email/mime-{text,html}.ts`, `body-preview.ts`,
`src/utils/dsl/email-fetcher.ts`, `src/ui/views/mailbox/MailView.svelte`, and
`src/utils/otp/email-code-evidence.ts`.

## REQ-MAILV7-002 — Decode international subjects and emoji

RFC 2047 B/Q encoded words use their declared charset. Whitespace between
adjacent encoded words is ignored; Q underscores represent spaces. Failed header
decoding preserves the encoded word rather than deleting content. Header reads
are limited to the envelope before its first blank line and reject envelopes
larger than 256 KiB. A `Subject:` line in the body cannot override the subject.

`emailSubjectText` prefers the original MIME Subject when available, otherwise
the provider subject. It decodes MIME words and applies the existing inert
display-text normalization/trim, respecting provider entity-decoding metadata.
The mapper and reader use this helper; ingestion also decodes subject and sender
display names. Shared code classification decodes its subject before checking
the supplied candidate. UTF-8 emoji, combining accents and CJK/Hangul text remain
Unicode throughout this path. Existing emoji font fallbacks are retained.

Evidence: `mime-text.ts`, `mail-subject.ts`, `email-mapper.ts`, provider ingestion
and the reader. This does not implement arbitrary repair of already corrupted
mojibake or guarantee that an operating system has every emoji glyph.

## REQ-MAILV7-003 — Quantities and commercial fragments cannot become OTPs

Apply the exclusions in the shared candidate checker, including cached/AI
candidates, rather than only in local extraction. A joined candidate such as
`36CANS` or `100butts` cannot gain support from an ordinary spaced quantity in
prose without an immediate explicit verification label. A nearby generic
reference to a QR code does not establish an authentication secret.

Currency symbols or the word `off` in the same bounded local text paragraph also
exclude an unlabelled candidate. Commercial quantity words such as cans/bottles/
packs/each remain negative evidence. Explicitly labelled verification occurrences
and separate genuine occurrences survive; a distant sale footer must not remove
the real code. This is local occurrence-based evidence, not a blanket ban on an
entire outer HTML element or on every alphanumeric value in a promotional mail.

Reproductions: Flash Sale's supplied `36CANS` candidate was uncertain; the Worm
message's `100butts` candidate was supported by nearby generic code wording.
Current local extraction already returned no OTP for both complete messages.
The Worm message also contains unlinked prose mentioning the quantity, so stripping
the heading's anchor alone could not correct shared candidate validation. Both
supplied candidates are now rejected. Existing hyperlink exclusions remain.

Evidence: `src/utils/otp/email-code-evidence.ts`; real-code and multilingual
positive controls prevent indiscriminate removal of authentication codes.

## REQ-MAILV7-004 — Website prefix belongs to mailbox presentation

Main mailbox and cross-inbox search row subjects display `[Website] Subject`.
Use `emailWebsiteName` and the parsed sender domain, including its existing
domain-correlated brand evidence and formatted-domain fallback. No new metadata
fetch or permission request occurs while rendering a row.

Do not prefix when the subject already mentions the brand or domain label,
ignoring case, compatibility forms and common separators. Cased names require
word boundaries (`Art` is not present in `party`); caseless names can occur
without spaces. Unknown senders do not invent a brand. The WeakMap cache dies
with its message and invalidates when relevant source fields change.

The prefix does not modify stored subjects, reader titles, exported MIME,
classification or search semantics. Search highlighting still escapes user text.
A displayed brand is a presentation hint, not authenticated sender identity.
Evidence: `mail-subject.ts`, existing `website-name.ts`, both row templates in
`MailboxView.svelte`.

## REQ-MAILV7-005 — Unicode-safe EML download names

`emailExportFilename` retains international letters, accents, spaces and emoji,
normalizes NFC and replaces Windows/path-invalid characters, control characters
and bidi override/isolate controls. Remove leading/trailing dots/spaces and guard
reserved device names. Do not replace every non-ASCII character with `_`.

Truncate by a UTF-8 byte budget: 160 bytes for a reader/single-message filename;
150 for a ZIP subject and 70 for its address component; 90 for an inbox export
base local part. `Intl.Segmenter`, when available, preserves complete graphemes;
older engines fall back to whole code points. Extensions and ZIP index separators
remain outside those component budgets. ZIP and text fallback use the same rules.
The original subject supplies names, never the UI-only brand prefix.

The reader delays object-URL revocation for 60 seconds, matching the existing
bulk export policy for asynchronous Firefox/Safari download startup. Original
raw MIME content is still emitted unchanged apart from its pre-existing terminal
newline rule. Evidence: `export-filename.ts`, `features/address/inbox-export.ts`,
`MailView.svelte`.

## REQ-MAILV7-006 — Regression and visual evidence contract

`tests/unit/utils/mime-unicode-quantity.test.ts` covers MIME charsets, emoji B/Q
headers and bodies, malformed headers, plain multipart attachment exclusion,
stale quantity candidates and independent real codes, brand deduplication/cache
invalidation, and Unicode/path/byte/grapheme filename behavior. Retain the entire
existing multilingual positive/negative matrix.

`tests/e2e/mail-unicode-quantity.e2e.ts` verifies production rescan results,
mailbox/reader text, absence of false badges, real EML download names and local
brand prefix behavior. It captures 360×600 reader screenshots. Its default mails
are synthetic. Optional `MAIL_SP_EML_FILE`, `MAIL_FLASH_EML_FILE` and
`MAIL_WORM_EML_FILE` inputs exercise the supplied local files without committing
their raw contents. Browser previews run the same assertions on Chromium,
Firefox and WebKit production target bundles; native Chromium is a separate lane.
Preview WebKit is not a native Safari extension test.

## Verified results — 2026-10-24

- The complete isolated unit suite passed: **3,965 tests, zero failures**, across
  348 files. The new unit file contributes 25 explicit regression cases.
- Typecheck passed with zero errors/warnings and 886 TypeScript files checked.
  Formatter/check passed, and all three production builds passed freshness checks.
- Audit passed **28/28** gates. Its remote branch-protection lookup was skipped
  because this checkout has no configured repository remote.
- The final original-file run passed **33 engine-preview tests**: the four new
  MIME/branding cases, four multilingual groups and three existing promotion/
  spacing cases on each of Chromium, Firefox and WebKit.
- The same eleven scenarios passed in the **native unpacked Chromium extension**.
  Actual EML downloads retained Japanese subject characters and the Flash Sale
  emoji in their suggested filenames. Original files were read without editing.
- Original-file 360×600 screenshots were inspected: Japanese text is readable,
  the Flash Sale subject/body emoji survive, and the reported false OTP badges
  are absent. Its actual coupons remain separate coupon badges. Sender/inbox
  transport metadata is synthetic; the MIME source and rendered body are from
  the supplied files.

Regression-driver corrections are intentional: opening a row means clicking its
subject, since its centre can contain an independent coupon-copy button. The
reader assertion targets the extension's `div.email-body[data-selectable-text]`
host; a sender can also name its own shadow-DOM layout tables `email-body`.
Existing subject-text expectations now include the requested list-only brand
prefix; reader-subject and spacing assertions remain unchanged.

Local logs are gitignored under `.wxt/mail-unicode-{unit,audit,browser-final,
native-real}.log`. Preview reports/screenshots are under
`.wxt/e2e-mirror/mail-unicode-final/`; native artifacts use the default
`test-results/` directory. Reproduce the three browser files named above through
`playwright.mirror.config.ts`, then the default `extension-chrome` project, after
building all targets. Do not rebuild while a test consumes the output. This
evidence does not establish native Firefox/Safari extension execution or every
possible charset, glyph or natural-language code pattern.
