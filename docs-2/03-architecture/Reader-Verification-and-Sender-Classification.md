# Reader, verification and sender classification

2026-10-24 update: [Mailbox labels and cleanup](Mailbox-Labels-Scrolling-and-Cleanup.md) supersedes generic magic-link action text, next-chevron direction and selector scrolling, and extends currency/calendar exclusions and coupon lists.

Status: **IMPLEMENTED**, reviewed 2026-10-23. This continuation supersedes affected
historical reader, preview, code-evidence and verification-strip descriptions.

## REQ-READERV2-001 — One place for message actions

`MailView.svelte` has no bottom verification strip. OTP/coupon controls remain in
the message header. Its Sign-in link control opens the best detected link using
the existing signup-verification association; the Links dialog retains Copy and
other detected links. Header links/media controls are the sole entry points for
the current message; duplicate body-level buttons are removed. Attachments remain
separate. Older thread messages have their own compact badge/action row so their
codes and links do not become inaccessible when the duplicate sections disappear.

The sender control copies on one click, touch activation or Enter/Space; it no
longer requires a desktop double click. A false clipboard result reports failure.
Sender hover counts include locally stored and archived messages, excluding
deleted records. Compare parsed, normalized mailbox addresses, and deduplicate
message IDs within each recipient inbox. A generation guard prevents an earlier
asynchronous read from replacing the next message's counts. With zero other-inbox
messages, omit that part of the tooltip; with positive counts, retain both parts.
This explicit global read happens when the displayed message/inbox changes.

## REQ-READERV2-002 — Complete code candidates

`otp.ts` ranks equally supported candidates with six-digit numeric codes first,
then six-character mixed codes and other lengths. Explicit/class/context evidence still matters: an unrelated six-digit
number does not override a strongly identified code. Complete seven/eight-digit
codes remain complete; shorter codes remain supported. `email-code-evidence.ts`
requires an occurrence of the whole candidate and rejects a prefix/suffix inside
a contiguous or horizontally grouped number. Block boundaries remain boundaries
when examining evidence, so independent code blocks are not joined into one number.

Duration units following a hyphen are excluded, including `170-Year`. Existing
date, time, telephone, coupon, percentage, handle and repeated-label exclusions
remain; numeric candidates followed by measurement units are also excluded.
Unknown context can still produce a manual-only uncertain candidate, but a
candidate absent from the message or embedded in a larger number is rejected.

## REQ-READERV2-003 — Sender signals and Newsletter

Parse the sender mailbox, then split its local part at dot, underscore, plus and
hyphen. A complete `newsletter` or `newsletters` token marks Newsletter.
The 2026-10-24 correction explicitly excludes `news`, including `news+weekly`:
an informational sender is insufficient evidence of a newsletter.
Subject/body mentions and a domain containing those words do not mark it.
`newsroom` and `mynews` are not token matches. This heuristic is not authentication
of the From header and does not assert that every newsletter uses these addresses.

Complete local-part tokens `account`, `accounts`, `verification`, `verify`, `auth`
or `authentication` provide additional code evidence. They can support an isolated
six-digit candidate, after non-code rejection, and add one point to an already
auth-shaped magic link on the same registrable domain. They never create a link
from an article/unsubscribe URL or override a hard exclusion. Generic no-reply
senders retain ordinary content-based detection.

The `isNewsletter` boolean is calculated during ingestion, display projection and
explicit rescans. It appears beside the other message badges. A rescan persists a
changed classification even when no OTP/link changed. Existing stored messages
need no schema migration; display projection derives the boolean.

## REQ-READERV2-004 — Readable subject and preview text

`cleanEmailDisplayText` decodes entities once unless a provider already marked the
selected text field decoded, removes script/style/head blocks and markup, and
collapses whitespace. Output is always text, never executable HTML.
`emailBodyPreview` and `emailHoverPreview` share normalization and a WeakMap cache.
Cache validity includes plain/HTML/body/raw-source values and the applicable
decoded-field flag. Decode flags for the plain `body` field do not apply to
`body_html`. Raw MIME HTML takes precedence over damaged provider values.

The mapper projects a cleaned subject and plain body and marks those projected
fields decoded. It retains raw HTML/source separately for the sanitizer and
reader; cleaning list previews does not replace formatted reader HTML.

## REQ-READERV2-005 — Responsive received-email classes

The supplied Reddit EML includes `.m-shell`/`.td` mobile rules but previously lost
the target classes during sanitization. `sanitizeHtml` now preserves `class` only
when the isolated `allowStyleBlocks` path is enabled and styles are allowed.
Light-DOM/print sanitization continues removing classes. IDs remain stripped.
The same css-tree resource and overlay restrictions remain in force; enabling
classes does not permit URL loads, style imports, scripts or remote images.

## REQ-READERV2-006 — Two-row Mailbox verification summary

The Mailbox dock retains Verification, while the standalone reader omits it.
First row: previous chevron, website favicon, website name with expiry underneath,
OTP Copy or link Open action, next-item chevron. Both controls use the requested
left-chevron glyph; their accessible names and disabled boundaries distinguish
previous and next. Second row: recipient address at the inline start and See all
at the end. See all toggles the existing grouped Verification History panel.

The name opens the source message. OTP Copy uses the existing purge/toast path;
link Open keeps its inbox association. Selection stays on the same item when new
mail arrives. Known expiry counts down each second using localized duration
tokens; narrow columns wrap the expiry line. Unknown detected expiry shows
`Expiry: N/A`. The extension's configured age cap still applies for eligibility,
including to an item whose actual expiry is unknown; elapsed items remain marked
Time limit reached and manually accessible in history. `VerificationItem` retains
both the effective capped `expiresAt` and optional `detectedExpiresAt`.

## REQ-READERV2-007 — Evidence-based website names

The isolated extension UI requests `getEmailWebsiteName` for the selected item's
domain. Only extension-page callers may use that handler. If an HTTPS host grant
already exists, background reads the domain's root page without cookies or a
referrer. It never requests a new permission while reading mail. DNS/private-host
validation and validated redirect handling apply, with at most two hops and only
the original/explicit www host. The complete operation has a five-second abort;
read at most 256 KiB, stopping at the end of the head. No page script or embedded
resource executes. A five-minute, 100-host memory cache also coalesces in-flight
reads. Failure retains the local fallback without blocking Copy/Open.

Inspect og:site_name, application-name and short title segments. A candidate must
explain the complete registrable-domain label through full words or initials;
for example New + York + Times can match `nytimes`. Metadata on the requested
site provides corroboration, not a cryptographic brand identity. Unrelated names
are discarded. Without usable permitted metadata, try the matching sender display
name or short styled headings in the MIME-decoded email. Ordinary capitalized
phrases can supply a name only when the same complete phrase appears in both
subject and body and matches the domain. Phrases from a script without letter
case (kana, Han, Hangul, Thai, Arabic, Hebrew and the rest) are proposed under
that same corroboration rule, so a name those scripts can never start a
capitalized run no longer goes unexamined; such a phrase always leaves a
non-ASCII letter, so this passage runs only when the registrable label itself
carries a non-ASCII letter and stays off for an ASCII label, which no caseless
phrase can spell. This optional analysis examines at most 512 subject
characters, 16,000 body characters and 128 capitalized runs, plus at most 16
caseless runs and 512 caseless proposals of up to 24 characters. A lone acronym
or unrelated prose is insufficient. Finally, format the domain label
(`digitalpat.org` → Digitalpat). No brand
dictionary or AI-generated name is substituted. Without a host grant, the remote
metadata step is skipped entirely.

## Acceptance and evidence

- `tests/unit/utils/reader-detection-polish.test.ts`: whole-number priority,
  non-code cases, sender signals, Newsletter, clean previews and name matching.
- `tests/unit/entrypoints/background/parsing/website-name.test.ts`: host-grant
  refusal, in-flight coalescing, credential/referrer policy and domain validation.
- `tests/unit/utils/sanitize-html.test.ts`: class-backed responsive rules retain
  layout while dropping resource URLs, overlays and images.
- `tests/e2e/reader-detection-polish.e2e.ts`: clean list/header, unique actions,
  zero/positive other-inbox counts, sender keyboard activation, two-row countdown
  and history, plus the supplied Reddit EML at popup/app sizes.
- `tests/e2e/verification-history.e2e.ts`: existing grouped-history behaviors now
  enter through the See all control's Verification history accessible name.

### Verified runs, 2026-10-23

| Check                    | Result                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Typecheck                | Zero Svelte errors/warnings; 863 TypeScript files passed                                                       |
| Biome format/check       | Passed                                                                                                         |
| Audit                    | 28/28 gates passed; remote branch-protection check skipped because no repository remote was configured         |
| Build                    | Chrome, Firefox and Safari passed; each bundle reports 4.08 MB; navigation/freshness checks passed             |
| Full isolated unit suite | 3,674 passed, zero failed; 341 files and 20,504 assertions                                                     |
| Broad browser matrix     | 78/78 passed, 26 each in Chromium/Firefox/WebKit, including autofill, coupon/MIME and links/access regressions |
| Final focused matrix     | 21/21 passed, seven per engine, after final name-fallback/code-priority review                                 |
| Native Chromium          | 5/5 passed, loading the installed extension's reader and history                                               |

[Twelve screenshots and evidence limits](../05-traceability/evidence/reader-verification/README.md)
record the final reader, verification summary and actual supplied Reddit template.
Preview-engine coverage does not establish native Safari installation or remote
token acceptance. Website metadata checks use bounded mocked responses in unit
tests; these runs do not establish every real site's title or brand identity.
