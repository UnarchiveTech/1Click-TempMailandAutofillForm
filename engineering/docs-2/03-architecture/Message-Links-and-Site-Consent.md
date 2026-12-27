# Message links, renewable borders and site consent

Status: **IMPLEMENTED**, source reviewed and exercised in native Chromium on 2026-10-21. This continuation supersedes earlier statements that all extracted links use the signup-verification opener or that WebMCP consent is only a checkbox/list toggle. Frozen source inventories remain historical.

## REQ-LINK-001 — Ordinary navigation versus verification

Message-detail Links opens HTTP(S) destinations in a new browser tab. It does not ask the background worker to recognize an ordinary account, receipt or website URL as a verification link. If the selected source message explicitly contains the clicked URL in its detected `magicLinks`, retain the existing `openSignupVerificationLink` route, including its signup association and freshness checks. Address ownership resolves from that source message's `original_inbox`, falling back to the reader mailbox; comparison is case-insensitive. In a thread, a link from an older message must not inherit the newest message's inbox association.

Failed navigation logs the error and shows localized operation-failed feedback. HTTP(S)-only navigation is distinct from provider/server fetch validation: opening a tab does not fetch the URL through the background SSRF transport. Existing copy/purge behavior remains in place.

Evidence: `src/ui/views/mailbox/MailView.svelte`, `openMessageLink`, `openMagicLink`.

## REQ-LINK-002 — Media links dialog

Each message projects two deduplicated lists. Ordinary links retain website/social grouping and the existing favicon/count badge. A separate **Media links** button appears only when media is present, both beside the current message's badges and beneath individual thread bodies. It opens the existing shared modal shell with a Media links title, list, Copy all, per-row favicon/host, full URL tooltip, Open and Copy actions. No image, audio or video preview is loaded from the destination. Opening a media URL requires the user's explicit Open action. A favicon remains governed by the existing favicon mechanism.

Classification is local and makes no request:

- Use HTTP(S) URLs already extracted from message bodies and anchors.
- Additionally inspect quote-aware HTML tag boundaries for `img`, `audio`, `video` and `source`; HTTP(S) `src`, `poster` and responsive `srcset` URLs are media even when they lack a filename extension. This also finds images nested inside an anchor whose outer link extraction otherwise removes the span.
- Recognize pathname extensions, case-insensitively: avif, bmp, gif, ico, jpg/jpeg, png, svg, webp, apng, mp3, m4a, aac, wav, ogg/oga, flac, mp4, webm, mov, m4v and ogv. A query parameter mentioning a media filename does not classify the outer URL as media.
- URLs equal to recorded attachment download URLs are omitted from both lists; attachment handling remains in Attachments. Media matching does not turn remote resources into stored attachments.
- Unknown opaque URLs without an embedded-media source remain ordinary links. Relative, data and executable schemes are not admitted. This is a local heuristic, not MIME verification, complete CSS resource discovery or a general-purpose HTML/srcset parser.

Evidence: `src/utils/email/email-links.ts`, `splitEmailLinks`; `MailView.svelte` classified projections and modal state. Copy labels are localized in all eight UI dictionaries.

## REQ-CONSENT-001 — Three explicit choices

The Mailbox Site access strip retains its capability description and replaces the checkbox with a shared responsive ButtonGroup. Buttons expose `aria-pressed`, disable while saving, and reflect persisted state only after successful writes. No choice may grant global access to unrelated websites.

| Choice     | Persisted policy and lifetime                                                                                                                                                                                                                                                           |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Allow all  | `webmcpSiteDecisions[hostname] = 'always'`; all existing email tools on this exact website host, across its tabs and future visits, until changed.                                                                                                                                      |
| Allow once | Persistent exact-host policy is `'once'` (which itself grants nothing); `storage.session['webmcpOnce_' + tabId]` stores the exact browser tab URL. Only that tab/document URL is authorized. Loading/navigation, including same-URL reload, or closing the tab removes the session key. |
| Never      | Exact-host policy `'never'`; deny until the user selects another choice. Revoke that tab's temporary grant first.                                                                                                                                                                       |

Missing policy and grant means no access, rather than an implicit selection. Existing `webmcpAccessList` grants remain accepted using their directional domain-scope rule only when no exact-host decision overrides them. `'never'` and `'once'` suppress inherited permanent access on that host without removing a parent's grant for neighbouring sites. New `'always'` decisions do not automatically authorize subdomains. Policy uses URL hostname lowercasing and preserves distinct `www` hosts; it does not include scheme, port or path. Temporary authorization additionally compares the complete URL.

All tools pass one authorization gate in `handleWebmcpTool` before their private implementation. Browser-supplied tab ID and tab URL establish caller context; page tool arguments cannot select the granted tab. Temporary grants also check the live tab URL and reject a loading tab. The runtime receiver continues rejecting contextless page calls. Trusted internal helper invocations without a URL retain their pre-existing internal contract. Existing inbox scoping, gesture requirements and mutation rate limits are unchanged.

Policy read–modify–write uses a cross-context mutex and retrying storage writes, preserving other hosts. A changed/loading tab prevents granting from stale UI. Once-grant creation rechecks the live tab after writing and removes the grant on a detected navigation race. Storage failures log/toast rather than reporting success. Failed partial writes can leave a restrictive policy saved; no transaction across local/session storage is claimed. Navigation revocation is asynchronous, with URL/loading checks as an additional guard; no stronger atomic browser-document capability is claimed.

Sites includes hosts with explicit decisions and uses the same persistent permission predicate for its WebMCP indicator. The indicator describes persistent permission; a temporary tab grant is shown by the current Mailbox strip, not as permanent access in Sites. These new keys follow local/session lifetimes; no new backup category is introduced.

Evidence: `src/utils/browser/webmcp-access.ts`; `src/entrypoints/background/webmcp/tools.ts` dispatcher; `src/entrypoints/background/index.ts` tab listeners; `MailboxView.svelte`; `SitesView.svelte`; `storage-keys.ts`.

## REQ-SELECTOR-007 — Full renewable border

For an active address with `autoExtend` enabled and provider support declared by `expiry.renewable` or `capabilities.supportsRenew`, progress is 100%. The same stored flag covers auto-renew and auto-extend; wording remains DSL-driven. The remaining-time label still counts down to renewal. Other active finite-expiry addresses retain the original fractional calculation. Inactive lifecycle states retain their completed error/tertiary colors; enabling a preference does not paint an expired or archived address live. At 100%, hide the underlying track so no remainder color shows through. The text notch remains part of the perimeter geometry.

Evidence: `AddressSelectorBar.svelte`, `progressPercentage`, SVG track and progress paths.

## Acceptance and execution evidence

| ID              | Preconditions / steps                                                                                                       | Expected                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| AC-LINK-001     | Open a message with one ordinary account URL and click Open                                                                 | New tab reaches that URL without verification-handler failure.                                        |
| AC-LINK-002     | Message contains website, embedded image and an attachment URL                                                              | Links contains website only; Media links contains image only; neither duplicates attachment download. |
| AC-LINK-003     | Use extensionless src/poster/srcset, uppercase extension plus query, executable/relative sources and query-only media names | Embedded/recognized media separated; invalid schemes omitted; ambiguous ordinary URL retained.        |
| AC-CONSENT-001  | Allow once, call an actual page-context read tool, navigate/reload                                                          | Read initially succeeds, then denies; another tab does not inherit the grant.                         |
| AC-CONSENT-002  | Allow all, then Never                                                                                                       | Persistent read succeeds before Never and denies afterward; neighbouring legacy grant remains valid.  |
| AC-CONSENT-003  | Close a granted tab or attempt consent from a stale/loading tab                                                             | Temporary key removed; stale grant fails visibly.                                                     |
| AC-SELECTOR-007 | Active renewable provider, enabled automatic renewal, little time left                                                      | Primary arc covers the whole non-notch perimeter; track opacity zero; countdown retained.             |

Unit evidence: `tests/unit/utils/webmcp-access.test.ts`, `email-links.test.ts`, and `tests/unit/entrypoints/background/webmcp/webmcp-tools.test.ts`. Native Chromium evidence: `tests/e2e/message-links-access.e2e.ts`, using routed fixture destinations and the built extension's real background receiver. The page tool call is injected into an allowed fixture tab's isolated world; it does not prove availability of a browser-native WebMCP model context.

The first browser run's renewable fixture used an invalid provider ID and correctly displayed a provider-not-found error; the fixture was corrected to the configured `guerrilla` ID. Border assertions compare numeric dash lengths with floating-point tolerance, rather than demanding byte-identical decimal serialization. Final validation results are recorded with the task report; native Firefox/Safari execution and real mail-provider traffic are not established by this focused test.

### Verified final results

| Check           | Result / retained local run log                                                                                                                                                                                                          |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Type checking   | Zero errors/warnings; `.wxt/renew-links-typecheck-final.log`.                                                                                                                                                                            |
| Formatting/lint | Pass; `.wxt/renew-links-check-final.log`.                                                                                                                                                                                                |
| Unit suite      | 3,529 pass, zero fail, 19,560 assertions across 322 files; `.wxt/renew-links-all-units-final.log`.                                                                                                                                       |
| Audit           | 28/28 gates pass; `.wxt/renew-links-audit-final.log`. Remote branch-protection verification skips because no repository/remote is configured; this does not establish GitHub protection state.                                           |
| Builds          | Chrome, Firefox and Safari outputs pass and match source freshness checks; `.wxt/renew-links-builds-final.log`.                                                                                                                          |
| Native Chromium | Two journeys pass, including actual background-tool authorization, ordinary navigation, media separation, full border, navigation/reload revocation, stale-UI failure and removal on tab close; `.wxt/renew-links-browser-verified.log`. |
| Preservation    | All 918 staged paths retain their prior binary diff hash; unstaged diff blocks outside the explicitly edited paths are unchanged. Frozen repository inventory hash retained; `.wxt/renew-links-preservation.json`.                       |

These screenshots show a real built `popup.html` document rendered in a 360px browser tab, not the browser's native toolbar-popup container. Destination traffic is routed to fixtures. They demonstrate the captured English layout and tested actions, not all locales, actual remote media behavior, Firefox/Safari runtime parity or availability of browser-native WebMCP APIs.

![Site access choices and full renewal border](../05-traceability/evidence/message-links-site-consent/site-access.png)

![Separate Media links dialog](../05-traceability/evidence/message-links-site-consent/media-links.png)
