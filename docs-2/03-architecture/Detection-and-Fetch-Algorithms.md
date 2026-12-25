# Detection and fetch algorithms

Status: **IMPLEMENTED** for the source paths described. This supplements [API](API-Specification.md) and [Backup/Detection](../01-product/Backup-and-Detection.md); it does not assert perfect detection of arbitrary email. Exact multilingual keyword lists are supplied in [the detection lexicon](configuration/otp-detection-lexicon.json). Matching words are recognition data, independent of the user's UI language.

## ALG-OTP-001 — Candidate normalization and modes

Default mode is balanced; invalid configured mode normalizes to balanced. Numeric accepts digits only. Alphanumeric accepts digits or mixed Latin letters/digits, rejecting pure words; balanced also rejects pure Latin-letter strings. The current extracted alphabet is ASCII letters/digits, with internal single spaces/hyphens allowed before normalization; remove those separators and require 3–8 characters. This does not promise arbitrary-script digit or pure-letter OTP support.

Subject preprocessing decodes HTML entities, removes tags, folds whitespace including ideographic spaces and trims. Body preprocessing removes script/style blocks, turns opening br/p/div/h1–6 into line breaks, removes remaining tags, decodes entities, folds horizontal spaces and repeated line breaks. Before text matching, mask date/telephone/time/IP forms, then collapse spaces/hyphens **between digits only**. Do not merge ordinary letter-separated prose into a code.

Date exclusions include ISO and day-first numeric dates, time-of-day, dotted IPv4 shapes, phone-shaped ten-digit groups, localized written month dates, CJK/Korean year-month-day and valid `YYYYMMDD` in years 1900–2199. Month names derive at module initialization from long/short/day-month-year Intl formatting for English US and each keyword language, in UTC. Unsupported Intl locales are skipped. A compact date immediately preceded by an explicit OTP label remains eligible; written dates stay excluded. Calendar validity is checked by UTC round-trip, not only digit shape.

## ALG-OTP-002 — Ordered extraction

With master extraction disabled, return null. A coupon/promotion subject containing off/discount/voucher/coupon/sale plus body instruction to use/apply/enter a code is rejected unless subject explicitly says verification/verify/one-time/login code/sign-in code/OTP.

Order is observable and must be preserved:

1. Anchored HTML block candidate from the raw body.
2. Subject text patterns, in the order below.
3. Body text patterns, in the same order without subject-only fallback.
4. Unanchored structural block fallback, after all labeled text opportunities.
5. Null when no mode-compatible result exists.

For each text input, try:

| Order           | Pattern family                                                            | Bounds / rejection                                                                                                                                                                                                              |
| --------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1               | OTP keyword, up to 75 arbitrary characters, colon/full-width colon, code  | 3–8 alphanumeric characters; reject pure-letter words and immediate non-OTP number label                                                                                                                                        |
| 2               | Optional possessive + OTP keyword + optional is/below/equals/colon + code | Same alphabet/length/number-label rules                                                                                                                                                                                         |
| 3               | OTP keyword, up to 50 arbitrary characters, numeric code                  | 3–8 digits                                                                                                                                                                                                                      |
| 4               | A whole trimmed line containing a code                                    | 4–8 canonical characters, raw line length 4–15; exclude years 1900–2099, nearby non-OTP labels and postal/ZIP forms. Mixed-letter code in a larger message requires keyword context within 100 characters before/after the line |
| 5, subject only | Entire subject is code, optionally prefixed Re/Fw/Fwd and colon           | No arbitrary prose around code; 3–8 canonical characters                                                                                                                                                                        |
| Final fallback  | Code followed within 100 characters by localized expiry wording           | 3–8 contiguous alphanumeric characters containing a digit                                                                                                                                                                       |

Latin OTP keywords are bounded against adjacent ASCII letters, so `pin` inside `shipping` is not context. Keywords are deduplicated and sorted longest first; their spaces match ordinary/ideographic whitespace. Non-OTP label corpus covers order/invoice/reference and related numbers; suffix recognition includes punctuation, number/no/id and copula forms. Detection selects the first match for each family, not a global confidence score across all text tokens. Mode filtering happens after a path returns its candidate; it does not search every later candidate of that same family for a compatible one.

## ALG-OTP-003 — Structured block candidate

Remove HTML comments. Candidate paired tags are div, p, td, th, h1–h6, strong, b, li, article, section, main, header, footer. Strip nested tags/entities to spaces; collapse whitespace. Inner text must be 3–8 raw characters under the structural shape check, contain a digit, and normalize to a valid code. Therefore text and structural paths have different separator-length bounds.

An OTP-like class/id token (OTP/code, pin, pass/password/passcode, verify/confirmation/security/token/auth/one-time families) gives distance zero. Otherwise exclude nearby non-OTP labels and date-like content; locate the candidate in a tag-stripped window extending up to 600 raw characters on either side and compute absolute distance to each OTP keyword. Pick the smallest distance; ties retain the earlier block. A class/id hint is the strongest anchor. An unanchored mixed candidate is only retained if the entire normalized body is that candidate. Unanchored 1900–2099 years are discarded; the first other unanchored candidate is returned only in the final fallback pass.

Evidence: `src/entrypoints/background/parsing/otp.ts`: `extractOTP`, `findOtpInText`, `extractFromBlockTags`, date/number masking helpers. A source comment claiming class hints/expiry wording guarantee authenticity must not be interpreted as a security guarantee.

## ALG-LINK-001 — Collection, normalization and rejection

Master magic-link detection defaults enabled. Reject emails over 14 days old when a positive numeric received timestamp exists (seconds are converted when below 10^12); missing/invalid/nonpositive timestamp does not activate that guard. This is the extractor's hard ceiling, separate from the verification strip's configurable shorter visibility lifetime.

Collect anchor hrefs (quoted or unquoted) using the shared linear HTML scanner; strip tags/script/style from anchor labels and cap labels at 80 characters. Also collect bare HTTP(S) URLs from tag-stripped body, plain body and decoded subject. Keep source encounter order. Normalize by entity decode, **one** percent-decode pass, stripping common surrounding punctuation and resolving `//` to HTTPS. Only valid HTTP/HTTPS URLs survive; HTTP is not silently upgraded.

Hard reject social marketing hosts facebook/twitter/x/instagram/linkedin/youtube/tiktok `.com` (optional www), known generic identity-provider login hosts (Google accounts, Microsoft login, Apple ID, AWS signin), and GitHub `/login` paths. The local scorer also hard rejects tracking/unsubscribe/privacy/policy/terms/asset/pixel/beacon destinations, regardless of subsequent positive signals. The shared rejection helper alone does the negative-path hard rejection only with its strict option; reproduce the actual scorer's additional rejection, not its outdated comment claiming a mere −8 penalty.

Product/collection/article/post/news/blog/landingpage paths require an auth-action label or positive subject. All other candidates must have an auth-action path component, auth-action label or positive subject; a random token/query value alone is insufficient. Query **values** do not classify purpose. Verify kind derives from path/query-key names/label; signin kind likewise; subject can boost score but cannot turn every link into verify kind.

## ALG-LINK-002 — Ranking

| Signal                                                                                      |                            Score |
| ------------------------------------------------------------------------------------------- | -------------------------------: |
| HTTPS / HTTP                                                                                |                          +1 / −2 |
| Positive auth-like pathname token                                                           |                          +5 once |
| Each positive query-key occurrence                                                          |                               +3 |
| Auth-like query value length >=16                                                           | +2 per recognized key occurrence |
| Each path segment >=20 containing a >=20-character Latin alphanumeric/underscore/hyphen run |                               +2 |
| Exact positive anchor phrase, or starts login/signin/verify/confirm/activate action         |                               +4 |
| Otherwise label contains login/signin/verify/confirm/activate/continue/magic                |                               +3 |
| Positive subject (magic/signin/verify/welcome/passwordless families)                        |                               +2 |
| Negative transactional/bulk/code/security-alert subject                                     |                               −8 |
| Verify kind / signin kind                                                                   |                          +4 / +1 |

Positive query keys: token, k, key, auth, sid, session, magic, ml, verify, confirm, uid, user_id, jwt, access_token, login_token, sso, state. `t`, `code`, `hash` are deliberately absent. Exact corpora/regular expressions are also recorded as declarations in [Constant Catalog](Constant-Catalog.json).

Require score >=6. Deduplicate by normalized URL, keeping higher score; preserve an existing meaningful label if a higher-scoring duplicate is bare, and otherwise prefer a longer label over the current one (any meaningful label can replace a host-only label). Sort descending score, keep at most three. `extractBestMagicLink` additionally prefers the first verify-kind candidate within **two points** of the top score; this is broader than an exact tie despite the short source comment.

Evidence: `src/entrypoints/background/parsing/magic-link.ts`: `scoreUrl`, collection/normalization, `extractMagicLinks`, `extractBestMagicLink`; `src/utils/email/html-scan.ts`. Detection never itself navigates to the result; UI click/navigation policy is separate.

## ALG-OTP-004 — Content boundary

The canonical content code trim removes all whitespace/hyphens and accepts 3–16 ASCII alphanumeric characters containing at least one digit. Its deliberately wider bound does not change the extractor's 3–8 limit. Cached-watcher freshness requires finite positive received time and finite watcher-start time; strictly greater than1e12 denotes milliseconds, otherwise multiply by1000. Require received >= watcher start −2s and <= now + shared2minute future-skew allowance. Missing timestamps fail this watcher check. This arrival-time predicate has no independent maximum age. Live fillOTP broadcasts carry no received-at field and therefore cannot apply that same predicate. Metadata shown in the panel caps to60 UTF-16 units with ellipsis by default.

Generic recipient matching extracts a bare address from angle brackets, trims/lowercases and accepts when either expected or incoming recipient is absent; otherwise requires exact address equality. Cross-tab wait-panel matching is stricter: both strings must be present before the generic equality test. Do not replace one contract with the other merely because they share a helper.

Evidence: `src/entrypoints/content/otp/otp-code.ts`, `otp-recipient.ts`; [Security](Security-Specification.md). [Host DOM and OTP support](Host-DOM-and-OTP-Support.md#hostdom-005--live-broadcast-is-best-effort-receiving-paths-differ) specifies each receiving lane and the raw-presence versus parsed-address distinction.

## ALG-FETCH-001 — Single-step providers

Construct context from token and address ID; use record instance URL only when multi-instance is enabled. Initialize configured pagination parameter to offset 0 or page 1 and pageSize. **There is no page-advance loop in either current fetch path**; pagination metadata is initial request parameter support, not complete pagination traversal.

Execute the configured operation once and record provider latency. If dataPath and responseMapping are both configured, extract and map that array; otherwise accept a direct array or `result` array. Null/nonarray results can become empty, but the configured-path branch logs JSON.stringify(rawData).substring before its missing-value check: undefined from a missing path can throw there instead. Map fields and attachments, run a batched detector for all messages, attach nonempty results, infer missing sender display name from `Name <address>`, and return filtered messages. Mapping absence produces empty mapped objects rather than raw pass-through. This path does not itself persist the resulting full list; its caller performs ingest.

## ALG-FETCH-002 — Multi-step providers

Use token or sidToken and optional record instance URL; missing token is allowed through to the configured operation. Optional select-mailbox operation receives configured mailbox variable, using emailUser or local part. List context carries seq from numeric lastSequence or zero plus initial pagination variables. Missing list operation or ID field returns empty after a diagnostic. Read list array from configured list path; collect list-level attachment flags.

Known IDs combine the current active bag and durable seen-ID set, resolving address casing. This prevents retained-provider mail evicted locally from being redownloaded each poll. For unknown IDs, require detail operation, ID parameter and response mapping; fetch details with a maximum of four workers, preserve list order, and record latency. First detail failure stops new scheduling; already running workers finish, then the operation rejects with the first error. No partial new-message batch is stored by this path after that rejection.

Optional raw-source operation runs per detail. Its failure logs and falls back to provider HTML. If raw MIME contains an HTML part recognized by the local decoder, that HTML replaces provider-filtered HTML; do not assume this lightweight helper implements every MIME structure. Build stored records with ID, sender, subject, HTML/plain/raw source, received timestamp, stored time, attachment manifest and combined hasAttachment. Batch detection runs after all successful details, then new messages are stored. Sequence tracking updates addresses under their lock using configured maximum or last listed sequence. Finally reread the stored bag and apply filters, so response includes existing and newly stored mail.

## ALG-FETCH-003 — Timestamp precedence

Try mapped date field first (numeric unchanged or supported date string), timestamp field second, fallback timestamp third, current detail/list item's `ts` fourth, and current Unix seconds last. Numeric timestamp strings must be all digits and positive; other strings use Date parsing. Positive numbers normalize through the shared seconds converter. Date strings with date plus time use ISO normalization: preserve Z or signed HHMM/HH:MM zone, insert T and normalize colon in offset; absent zone means UTC. Time-only strings use today's UTC date. A list-level timestamp is not a replacement for each detail item's own timestamp.

Evidence: `src/utils/dsl/email-fetcher.ts`: `fetchEmails`, both fetch paths, `mapWithConcurrency`, `parseTimestamp`, `parseDateString`, `updateSequenceNumber`.

Full DSL precision and tests: [DSLASSERT-001–007](../04-engineering/Provider-DSL-Mapping-and-MIME-Assertions.md) supplies every path/template/request/response/transform/flag/MIME/timestamp/fetch/sequence contract and maps all102bodies from two full helper files. Numeric date_field is returned unchanged (unlike timestamp conversion); MIME is a narrow ASCII-byte decoder, not a full charset/nested parser; metric/sequence failures can reject after mail storage. No native provider or multi-step concurrency test is inferred from the single empty pagination fixture.

## Acceptance

| ID         | Preconditions / steps                                                                                            | Expected                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| AC-ALG-001 | Footer year before labeled subject/body OTP; coupons, dates, postal/order numbers; separated mixed/numeric codes | Labeled OTP wins; exclusions do not become codes; exact source ordering/mode behavior preserved |
| AC-ALG-002 | Same OTP fixture under all modes and with extraction off                                                         | Numeric/mixed acceptance and master disable follow stated rules                                 |
| AC-ALG-003 | Auth link, unsubscribe/tracker, generic IdP login, article with random query and real verify link                | Hard rejects stay rejected; threshold/ranking and verify-within-two preference preserved        |
| AC-ALG-004 | 14-day-plus mail; missing timestamp; verification strip with shorter cap                                         | Extractor and strip retain separate age policies                                                |
| AC-ALG-005 | Six new detail IDs, one fails; record running-worker peak                                                        | <=4 concurrent; no new batch stored on failure; first error returned                            |
| AC-ALG-006 | Known ID exists only in durable seen set                                                                         | No detail refetch for that ID                                                                   |
| AC-ALG-007 | Configured page/offset metadata on response advertising more pages                                               | Only initial request occurs; do not claim current full pagination                               |
| AC-ALG-008 | Negative-offset timestamp, time-only timestamp, missing detail timestamp                                         | Correct UTC conversion and per-item/current-time fallback                                       |

Existing relevant test owners: `tests/unit/entrypoints/background/parsing/otp.test.ts`, `magic-link.test.ts`, `tests/unit/utils/dsl/email-fetcher.test.ts`, content `otp-code.test.ts`/`otp-recipient.test.ts`. These were not executed for this task; the acceptance table specifies reconstruction checks rather than claiming every row already has a complete existing assertion.

Complete local assertion map: [Detector Extraction and Corpus Assertions](../04-engineering/Detector-Extraction-and-Corpus-Assertions.md) now defines all123bodies in both OTP/magic suites against complete source, with exact runtime state, class/subject priority, attribute/date exclusions, first-query-value scoring, label-without-rescore and age behavior. Timing assertions are500ms per each of five magic inputs/1,000ms newsletter, not proof of arbitrary-input linearity. Detection is not code authenticity, server expiry or sender authorization. Every DSL assertion is separately mapped in its full owner above.
