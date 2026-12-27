# WebMCP, mail presentation and browser translation

Research and implementation review: **2026-10-24**. This document supersedes
the earlier mailbox scrollbar compensation and subdomain Google-icon fallback
descriptions. Existing unrelated features and uncommitted edits are preserved.

## REQ-MAILV8-001 — Experimental WebMCP compatibility

**IMPLEMENTED:** active page registration prefers a callable
`document.modelContext.registerTool`, then a callable legacy navigator surface.
The nine existing tools, argument schemas, JSON-string result convention and
background consent/inbox/gesture checks remain. A registration AbortSignal owns
the tools until pagehide; BFCache restoration registers them again. Partial
registration logs the actual success count. Each execution accepts its optional
signal: an already cancelled call sends nothing, while later cancellation removes
the pending waiter/timer and rejects with AbortError. Replies arriving after that
are ignored. Pagehide also retires pending waiters. Create and burn carry
`consequentialHint`; external message outputs retain `untrustedContentHint`.

**Limit:** aborting a waiter does not roll back an operation already dispatched
to the extension/provider. Legacy implementations may ignore registration options;
the background remains the authority even when an old browser retains a tool.
No cross-origin `exposedTo` permissions or page-visible gesture tokens are added.
Annotations guide agents; they do not authorize actions.

The [20 October draft](https://webmachinelearning.github.io/webmcp/) is a Community
Group report, not a W3C standard. It specifies document-based registration,
asynchronous registration, AbortSignal lifetime/execution options and consequential
annotations. Current [Chrome guidance](https://github.com/GoogleChrome/modern-web-guidance-src/blob/main/guides/webmcp/agentic-javascript-tools/guide.md)
also describes these changes. Browser availability must be feature-detected;
an engine/version name alone does not establish enabled support.

Evidence: `src/entrypoints/webmcp-page.unlisted.ts`,
`webmcp-bridge.content.ts`, background `webmcp/tools.ts`;
`tests/unit/entrypoints/webmcp-page.test.ts`. Existing native WebMCP e2e uses
`WEBMCP_REQUIRE_SUPPORT=1` to refuse a silent unsupported-browser skip.

## REQ-MAILV8-002 — Mailbox horizontal inset

**IMPLEMENTED:** the shell supplies 8px horizontal padding in the narrow mailbox.
After the address selector, search, tabs and the list frame add no extra horizontal
padding or scrollbar-balancing margins. The list keeps its native scrollbar:
on a 360px viewport its frame is 344px wide; with a 10px classic bar, a row has
334px of usable width, starts at x=8, and leaves 18px including that scrollbar at
the inline end. With an overlay bar it is 344px. Row content padding is unchanged.
RTL uses the same logical rule with the native track on its normal side.

Evidence: `MailboxView.svelte`; measured assertions in
`tests/e2e/promotion-and-mail-spacing.e2e.ts`. Shared scrollbar compensation for
other pages/dialogs remains unchanged.

## REQ-MAILV8-003 — Personal mailbox sender prefixes

**IMPLEMENTED:** mailbox subjects use `[Sender Name]` for exact domains in
`src/utils/email/personal-email-domains.ts`. It covers common Google/Microsoft/
Yahoo/Apple/AOL, privacy-mail, European, Asian and ISP mailbox domains and regional
aliases. The list is finite and manually maintained. It is a presentation hint,
not a claim that the author is a natural person or that the email is authenticated.
It must not be used as an authorization, MX, disposable or provider-health test.
Custom company domains, arbitrary subdomains and suffix lookalikes do not match.

Prefer the MIME-decoded provider display name; otherwise use the decoded quoted
display name in From, then the actual sender email. Do not infer a person's name
from their local part or subject/body. A subject already naming that sender does
not receive a duplicate prefix. A subject mentioning Gmail still receives the
actual sender name when that name is missing from it. Other domains keep existing
domain-correlated brand identification. Rendering escapes names, and reader,
stored subject and exported message retain the original subject. WeakMap caching
still invalidates when relevant message fields change.

Research includes the maintained [public-provider inventory](https://github.com/tompec/public-email-providers-domains),
[Proton address documentation](https://proton.me/support/mail/addresses-identities)
and [Fastmail domain documentation](https://www.fastmail.help/hc/en-us/articles/6239365719055-What-domains-can-I-use-with-Fastmail).
No remote provider-list lookup runs while rendering mail. This curated list does
not claim exhaustive coverage of every existing provider/legacy alias.

Exact implemented display-domain set (JSON data; no wildcard matching):

```json
[
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "windowslive.com",
  "hotmail.co.uk",
  "hotmail.fr",
  "hotmail.de",
  "hotmail.it",
  "hotmail.es",
  "outlook.fr",
  "outlook.de",
  "outlook.es",
  "outlook.it",
  "live.co.uk",
  "live.fr",
  "live.de",
  "live.it",
  "live.nl",
  "yahoo.com",
  "ymail.com",
  "rocketmail.com",
  "myyahoo.com",
  "yahoo.co.uk",
  "yahoo.fr",
  "yahoo.de",
  "yahoo.es",
  "yahoo.it",
  "yahoo.ca",
  "yahoo.com.au",
  "yahoo.co.jp",
  "yahoo.co.in",
  "yahoo.in",
  "yahoo.com.br",
  "yahoo.com.mx",
  "yahoo.com.ar",
  "yahoo.com.sg",
  "yahoo.com.hk",
  "yahoo.com.tw",
  "yahoo.co.id",
  "yahoo.co.th",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "aim.com",
  "proton.me",
  "protonmail.com",
  "protonmail.ch",
  "pm.me",
  "tuta.com",
  "tuta.io",
  "tutanota.com",
  "tutanota.de",
  "tutamail.com",
  "keemail.me",
  "fastmail.com",
  "fastmail.fm",
  "fastmail.net",
  "fastmail.org",
  "fastmail.co.uk",
  "fastmail.uk",
  "fastmail.de",
  "fastmail.fr",
  "fastmail.es",
  "fastmail.nl",
  "fastmail.se",
  "fastmail.us",
  "fastmail.com.au",
  "eml.cc",
  "mm.st",
  "pobox.com",
  "gmx.com",
  "gmx.net",
  "gmx.de",
  "gmx.at",
  "gmx.ch",
  "gmx.fr",
  "web.de",
  "mail.com",
  "email.com",
  "usa.com",
  "post.com",
  "europe.com",
  "zoho.com",
  "zohomail.com",
  "mailfence.com",
  "mailbox.org",
  "posteo.de",
  "posteo.net",
  "yandex.com",
  "yandex.ru",
  "ya.ru",
  "mail.ru",
  "inbox.ru",
  "list.ru",
  "bk.ru",
  "qq.com",
  "foxmail.com",
  "163.com",
  "126.com",
  "yeah.net",
  "sina.com",
  "sohu.com",
  "naver.com",
  "daum.net",
  "hanmail.net",
  "nate.com",
  "orange.fr",
  "wanadoo.fr",
  "laposte.net",
  "free.fr",
  "sfr.fr",
  "libero.it",
  "virgilio.it",
  "alice.it",
  "tin.it",
  "tiscali.it",
  "seznam.cz",
  "email.cz",
  "centrum.cz",
  "wp.pl",
  "o2.pl",
  "onet.pl",
  "interia.pl",
  "comcast.net",
  "att.net",
  "sbcglobal.net",
  "bellsouth.net",
  "verizon.net",
  "btinternet.com",
  "btopenworld.com",
  "sky.com",
  "talktalk.net"
]
```

Evidence: `mail-subject.ts`, `personal-email-domains.ts`,
`mime-unicode-quantity.test.ts`, `personal-sender-and-favicon.e2e.ts`.

## REQ-MAILV8-004 — Favicon fallback

**IMPLEMENTED, updated:** host-specific memory/storage cache → supplied host
`/favicon.ico` → Google for that exact host → registrable root `/favicon.ico` →
`www.<root>/favicon.ico` → Google for the root → mail-removed registrable-domain
hint (direct, www, Google) → letter avatar. Duplicate URLs are skipped. The
exact-host lookup precedes parent fallbacks so subdomain brands can differ.
Every request still uses the background
handler's DNS/private-address guard, redirect rejection, omitted credentials,
no-referrer policy, size bound and timeout. Only local data-image URLs render.
Success and negative caches now use the original full host and resolution version
3. Older root-shared image entries are ignored because they can contain a sibling
subdomain's icon. Stale-while-revalidate remains for current-version entries; new
failures retain the existing 24-hour backoff. See the complete
[host and mail-alias contract](Mailbox-Stars-Favicon-Hosts-and-Integration-Research.md).

Live HTTP probe, 2026-10-24: `inbox2.foxnews.com` failed its TLS handshake; the
bare root returned 301 to www; the user's www `/favicon.ico` returned 404 with a
43-byte GIF. Its homepage instead publishes icons on `static.foxnews.com`.
Google's existing endpoint returned 404 for the subdomain and 200 (725-byte PNG)
for `foxnews.com`. Thus root-based Google fallback fixes this case without
hardcoding Fox News, accepting redirects or fetching extra homepage HTML.
These are observed responses at that time, not permanent server guarantees.

Permission limits still apply to direct hosts; the existing Google host permission
can supply fallback when direct host permission is absent. No broader host grant
is added. Unit component tests simulate exact failures and prove both www success
and Google-root fallback, local image rendering and original-host cache writes. An opt-in
native test (`LIVE_FAVICON=1`) checks the real guarded path; external availability
is deliberately not a deterministic CI dependency.

Evidence: `FaviconImage.svelte`, `utils/ui/favicon.ts`, `fetchFavicon` runtime
handler; `favicon-image.test.ts`, `favicon.test.ts`,
`personal-sender-and-favicon.e2e.ts`.

## RESEARCH-TRANS-001 — Built-in translation feasibility

**NOT IMPLEMENTED:** no translation button or mail translation behavior is added.
The installed WXT package forwards `wxt/browser` to `@wxt-dev/browser`, whose
runtime selects native browser/chrome. Its generated namespace exposes
`privacy.services.translationServiceEnabled` (a preference), not a method to
translate selected email text or invoke the browser's Translate page UI.
`i18n.detectLanguage` detects language; `getMessage` reads shipped translations.

**Verified web-platform option:** [Chrome's Translator API](https://developer.chrome.com/docs/ai/translator-api)
translates text on desktop using downloaded language models. It requires runtime
feature detection, language-pair availability checks, user activation for creation
and a model-download interface. It is a web API, not a WXT/chrome namespace method.
[Microsoft](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/translator-api)
explicitly documents its use in browser extensions.
[MDN compatibility data](https://github.com/mdn/browser-compat-data/blob/main/api/Translator.json)
currently lists Chrome 138+, Edge 148+, and no Firefox/Safari implementation.
Do not infer support in every Chromium fork. No supported cross-browser public
extension API for invoking the built-in translation UI was established.

A future feature could translate subject and extracted body text locally when
available, preserve original text/links/codes and expose unsupported/download/
failure states. Full styled HTML replacement, service-worker API availability,
fork support and installed-extension model use remain **UNVERIFIED** here.
Native-companion translation integrations were not investigated.

## Acceptance and verification

| ID            | Contract                                                                                  | Repeatable evidence                                                   |
| ------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| AC-MAILV8-001 | Nine tools; document/legacy detection; abort lifetime and BFCache; accurate partial count | `webmcp-page.test.ts`                                                 |
| AC-MAILV8-002 | Cancelled calls send nothing or retire waiter; normal response remains JSON text          | `webmcp-page.test.ts`                                                 |
| AC-MAILV8-003 | No extra mailbox compensation; actual native/overlay geometry                             | `promotion-and-mail-spacing.e2e.ts`                                   |
| AC-MAILV8-004 | Personal sender names, encoded From, missing-name email, exact domain boundaries          | `mime-unicode-quantity.test.ts`, `personal-sender-and-favicon.e2e.ts` |
| AC-MAILV8-005 | Guarded www/root-service fallback, full-host cache, old negative-cache retry              | `favicon-image.test.ts`, `favicon.test.ts`                            |
| AC-MAILV8-006 | Real Fox News icon through installed Chromium extension                                   | Explicit `LIVE_FAVICON=1` native e2e; see execution results           |

## Execution results

- Typecheck: zero errors/warnings (889 TypeScript files); formatting/check pass.
- Unit suite: **3,989 passed**, zero failures across 349 files, including all
  new registration/cancellation, sender and favicon component regressions.
- Audit: **28/28** gates pass. Chrome, Firefox and Safari build targets complete
  and freshness checks pass (4.12 MB each).
- Engine previews: **12 passed**, the identical sender/promotion/MIME/spacing
  scenarios across Chromium, Firefox and WebKit. 360×600 screenshots were
  inspected for sender labels and horizontal geometry. Native Chromium's six
  deterministic scenarios also pass, including both real WebMCP tests with
  `WEBMCP_REQUIRE_SUPPORT=1` (no unsupported-API skips).
- **Live favicon verification is BLOCKED/FAILED in this environment:** the
  isolated native run reports `dns.google net::ERR_ADDRESS_UNREACHABLE` before
  image fetching. A separate Bun request to the same public DNS endpoint returns
  ECONNREFUSED. The current guard correctly fails closed. Both 30-second and
  75-second browser attempts failed to show an icon; these are not counted as
  passing tests. The standalone public image-service probe and deterministic
  component chain tests pass, but do not establish successful native fetching
  while DNS validation is unreachable. Do not weaken the guard to make a test green.

Logs: `.wxt/webmcp-mail-{typecheck,format,check,build,unit,audit,native,native-final,mirror,
live-favicon}.log`; preview screenshots/report under
`.wxt/e2e-mirror/webmcp-mail-presentation/`; final native screenshots under
`.wxt/webmcp-mail-native-final-results/`. The opt-in live test remains available
for a machine/network that can reach the validation endpoint. Mocks/engine
previews do not establish native Firefox or Safari support for experimental APIs.
