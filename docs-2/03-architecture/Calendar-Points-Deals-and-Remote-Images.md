# Calendar ranges, points, detailed deals and guarded remote images

Status: **IMPLEMENTED**, reviewed 2026-10-24. Supersedes the affected generic Deal
and direct reader-image descriptions in earlier snapshots. Existing OTP, Coupon,
Reminder, Newsletter and Magic Link behavior remains independent.

## REQ-MAILV3-001 — Calendar and points exclusions

The shared calendar vocabulary derives full/short/contextual month names from
the runtime's supported OTP locales, preserving standalone suffixes such as
`月`/`월` as well as contextual inflections. Mask day ranges with a named month before
collapsing digit separators: `24 - 31 October`, `24–31 Oct`, `October 24—31`,
and equivalent supported month names. Years are optional on these range forms.
Calendar days must be 1–31. The candidate evidence checker uses the same ranges,
so a previously stored or AI-produced `2431` cannot bypass the exclusion.

Numeric points expressions (`0 pts`, `1234 points`, compact `0pts`, Spanish
`puntos`, German `Punkte`, Arabic/Japanese/Chinese/Thai points labels) are excluded
as whole occurrences. An independent, explicitly supported occurrence of the
same token can remain valid. A genuinely labelled spaced code `24 - 31` without
a calendar month is still supported. Existing other date/duration/phone guards
remain active; these rules do not assert complete natural-language understanding.

Evidence: `calendar-ranges.ts`, `otp.ts`, `email-code-evidence.ts`.

## REQ-MAILV3-002 — Structured Deal evidence

`Email.dealSummary` is optional/null or one of:

```json
[
  { "kind": "percentage", "min": 12, "max": 30 },
  { "kind": "price", "original": "$80.00", "current": "$68.00" },
  { "kind": "multiple" }
]
```

Compute locally during ingestion, display projection and explicit rescans.
Rescans persist summary changes even when OTP/link results are unchanged. The
MIME HTML part takes precedence when available. No sender website is fetched to
determine prices or discounts. `isDeal` remains the compatible generic flag.

Recognition and precedence:

1. Explicit `s`, `del`, `strike` or quoted inline `text-decoration`/`-line:
   line-through` mark old prices. Ignore script/style/head/template/noscript
   content and comments. A quote-aware tag walk tracks nested strike state and
   stops at 128 nested elements; it never executes markup.
2. More than one struck price yields **Multiple Deals**, including repeated
   identical offers. Only a single struck price is eligible for a price-pair badge.
3. One old price plus the next unstruck price gives a price summary only when
   both share their nearest tracked product/block group, currency notation,
   and at most 80 intervening text characters; the new value must be lower.
   No strikethrough means no inferred price reduction. Currency support is
   `$`, `€`, `£`, `¥`, `₹`, and USD/EUR/GBP/JPY/INR suffixes. Dot/comma decimal
   and grouped-thousands forms are recognized; preserve displayed price strings.
4. Otherwise, inspect subject and body percentages with discount wording
   (off/save/discount and supported translated forms). With corroborating
   discount context, `12% on hats` also contributes. Ignore unrelated tax,
   battery and progress percentages. Accept positive values up to 100, including
   decimal-comma amounts and explicit ranges such as `12–30% off`.
5. Show the minimum–maximum range, or a single value when equal. Format numbers
   using the selected UI locale. A generic Deal remains when detail evidence
   is absent; a coupon may independently establish that generic flag.

Both mailbox rows and reader headers reuse `MessageCodeBadges`: localized
`Deal: 30% off`, `Deal: 12–30% off`, or `Deal: ` followed by a semantic `<s>` old
price and the new price. Multiple Deals is localized in all eight languages.
CSS-class-only strikethrough and arbitrary currency/locale formats are
**UNVERIFIED/unsupported** for price-pair extraction; never invent a pair for them.

The [locale overlay](../02-interface/copy/mail-deals-and-images-locales.json)
preserves all five added strings exactly in all eight UI locales, including the
guarded/direct explanation and blocked-resource feedback. Merge it into the
earlier locale catalogs when reconstructing this version.

Evidence: `deal-summary.ts`, `email-code-evidence.ts`, `types.ts`,
`email-storage.ts`, `email-mapper.ts`, `MessageCodeBadges.svelte`.

## REQ-MAILV3-003 — Reader image fetch mode

Settings → Mail → HTML rendering includes **Fetch remote images through the
extension**, persisted as boolean `htmlRenderingSettings.guardRemoteImages`.
Default/reset: true. Older stored settings lacking the flag inherit true.
The switch's hint explicitly describes both modes. Saving uses the existing
retrying writer and failure rollback; storage events update open readers.
This setting concerns external resources embedded in received email, not mail
provider API requests or downloads deliberately opened by the user.

### Guarded mode

- Sanitize HTML/CSS first using the existing DOMPurify/css-tree path. Parse
  sanitized output into an inert template. Remove remote source URLs and
  `srcset`, background and poster attributes before rendering anything live.
- Keep permitted inline data images. At most 50 HTTPS image elements per
  message are eligible; repeated URLs share one read. Load at most four unique
  images concurrently, processing thread messages sequentially. A per-message
  returned-data budget of 28 MiB (base64 included) stops further scheduling.
- `fetchEmailImage` is extension-page-only, outside the content-script handler
  allowlist. The background requires an existing host permission, validates
  HTTPS/public URL and current DNS resolution, and refuses redirects. It never
  opens a permission prompt because a sender supplied a URL.
- Fetch with browser-managed User-Agent, `credentials: omit`, `no-referrer`,
  `cache: no-store`, a 10-second deadline covering body consumption, and a
  streamed 5 MiB limit. Abort/cancel outstanding response processing on exit.
- Accept only PNG/JPEG/GIF/WebP/AVIF/icon MIME types. Return a base64 data URL;
  the UI validates that data URL shape before assigning it. Decoding happens
  as an image, never by executing a returned document. SVG, HTML, scripts and
  remote streaming audio/video are refused. MIME acceptance is not malware
  scanning or a signature guarantee; browser image-decoder security applies.
- Refused/missing/oversized resources stay without a remote `src`. Display a
  localized `role=status` explanation with the Settings location. Never retry
  directly after a guarded refusal. Image visibility/Load images remains a
  separate control. Superseded or destroyed readers cannot start more queued
  requests or publish old results; already-sent requests retain their deadline.
- No durable URL/data cache is added. Runtime payload logging redacts the `url`
  field, and the handler's failure log omits email-controlled URL/error prose.

### Direct mode

Switching the guard off restores sanitized resource URLs in the existing reader.
Browser loading rules and CSP apply. CSS resource functions remain blocked by
the sanitizer. This is an explicit compatibility choice, not an automatic
fallback; images still need to be enabled separately.

Favicons continue through their existing guarded background handler with DNS
validation, redirects refused, deadline/body cap and local image-data rendering.
They now explicitly omit credentials and referrers too. The reader switch does
not weaken the favicon path.

### Security and browser boundary

User-Agent is request identification, not a proxy or sandbox. Both modes expose
the user's IP to requested hosts. No custom UA spoof or external relay is added.
The browser sends its normal request UA; adding a `User-Agent` fetch header is
not a portable cross-browser guarantee. Chrome/Firefox/Safari apply their own
host-permission and network policies; absent grants or unsupported resources
fail visibly. Shadow DOM provides style isolation; sanitization and inert image
rendering remain the content boundary. DNS validation cannot pin a connection's
resolved address against all DNS time-of-check/time-of-use changes.

Primary API references: [MDN User-Agent](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/User-Agent),
[Chrome declarative request API](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest),
[Apple request-header modification](https://developer.apple.com/videos/play/wwdc2023/10119/).
Custom header rewriting is deliberately outside this feature. Existing identity
UA-spoof session rules in `background/index.ts` remain independent and may affect
these requests where the browser applies those rules; this feature does not
override, promise or extend their coverage.

## Acceptance and evidence

| ID              | Requirement | Preconditions / steps                                                                              | Expected                                                                                     |
| --------------- | ----------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| TEST-MAILV3-001 | 001         | Feed calendar/points strings through extraction and candidate assessment, with auth sender/context | No OTP; independent real code survives                                                       |
| TEST-MAILV3-002 | 002         | Mixed discount, tax, duplicate offers, decimal percentages                                         | Corroborated discount min/max; ignore unrelated percentages                                  |
| TEST-MAILV3-003 | 002         | One/multiple explicit price strikes, mixed currencies, higher and unrelated prices                 | Single semantic strike pair, Multiple Deals, or no invented detail                           |
| TEST-MAILV3-004 | 003         | Mock granted/refused DNS/host permission and streamed bodies                                       | No unauthorized fetch; credential/referrer omission, deadline, size/type refusals            |
| TEST-MAILV3-005 | 003         | Prepare sanitized remote resources before loading, then resolve runtime result                     | No live remote URLs; one read per URL; accept only image data; stale renders do not schedule |
| TEST-MAILV3-006 | All         | Rescan stored negative candidates, open mailbox rows/readers in each engine                        | Cleared OTPs and identical rich Deal controls                                                |
| TEST-MAILV3-007 | 003         | Denied-host image in guarded mode, then explicitly select direct mode                              | Visible refusal and zero image requests, then a browser image request with User-Agent        |

Test sources: `deal-and-calendar-evidence.test.ts`, `remote-images.test.ts`,
`email-image.test.ts`, `message-code-badges.test.ts`,
`deal-details-and-remote-images.e2e.ts`, and `message-evidence-mirror.e2e.ts`.
`guarded-email-image.e2e.ts` additionally supplies controlled DNS/image responses
for a manifest-permitted HTTPS host, seeds a cookie, captures actual request
headers, and asserts that a decodable local PNG data URL is rendered with no
cookie or referrer on the request. This is controlled network evidence, not a
live provider availability or arbitrary-server safety claim.
Browser mirror runs exercise production bundles with simulated extension APIs;
native Chromium runs exercise the installed unpacked extension separately.
Native Firefox/Safari permission behavior requires their native lanes and is
not established by a Firefox/WebKit engine-preview result alone.

Visual evidence is indexed in [Deal and remote-image captures](../05-traceability/evidence/deals-remote-images/README.md).

## Verified results — 2026-10-24

- Full isolated unit suite: **3,699 passed, 0 failed**, 344 files, 20,662 assertions.
  This includes the final standalone-month suffix correction and its two new cases.
- Typecheck: **0 Svelte errors/warnings**, **872 TypeScript files** checked.
- Formatting and Biome check passed. Audit: **28/28 gates passed**. The remote
  branch-protection check reports its existing skip because no repository remote
  is configured; this is not evidence of GitHub branch-protection settings.
- Chrome, Firefox and Safari bundles all built successfully, **4.10 MB each**,
  with build freshness and nav-flag checks passing.
- Final rebuilt bundles: **12/12 engine-preview checks**, four identical workflows
  per Chromium/Firefox/WebKit engine, plus **4/4 native Chromium checks**. These
  cover the setting with keyboard persistence, stored-result rescanning and
  row/header Deal rendering, guarded refusal/direct compatibility, and successful
  credential-free background image loading. The earlier broader reader/coupon/
  verification pass also completed **30/30**, plus the first **3/3** successful
  guarded-image checks, before the final month-vocabulary refinement.
- **16 screenshots** retained, each measured **360×600**. **240** local links in
  this specification, its evidence index and `SPEC-INDEX.md` resolved. All **40**
  locale-overlay values exactly matched the eight source dictionaries.

Ignored local execution logs use `.wxt/deals-full-unit-final.log`,
`deals-typecheck-final.log`, `deals-build-final.log`, `deals-audit-final.log`,
`deals-final-browser.log` and `deals-final-native.log`. These logs are developer
evidence, not required inputs to reconstruct the behavior above.
