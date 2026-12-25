# Mailbox stars, favicon hosts and integration research

**Superseded integration status:** VirusTotal and utility-pane tabs have since
been implemented. Their active contract, updated favicon cache/DNS rules and
current verification limits are in [Attachment reputation and workspace tabs](Attachment-Reputation-and-Workspace-Tabs.md).
The proposal wording and execution results below describe the preceding revision.

Reviewed 2026-10-24. Implemented changes are limited to favicon resolution/cache
identity, mailbox star visibility and child-control keyboard isolation in search
rows. User-Agent is an implementation audit;
VirusTotal and pane utility tabs below are **PROPOSED / NOT IMPLEMENTED**.

## REQ-MAILV9-001 — Exact-host favicon identity and order

The original normalized full hostname owns its icon/cache record. Strip surrounding
whitespace and one trailing dot, lowercase it, then try:

1. `https://<full-host>/favicon.ico`.
2. Existing Google image-service endpoint, with `url=https://<full-host>`.
3. `https://<registrable-root>/favicon.ico`.
4. `https://www.<registrable-root>/favicon.ico`.
5. Google for the registrable root.
6. If a distinct mail-removal hint exists, its direct favicon, www favicon, then
   Google lookup.
7. Letter fallback if every candidate fails.

Deduplicate identical request URLs while retaining their first position. Google
placeholder hashes remain rejected. Exact-host Google precedes a root-domain
icon, so `gemini.google.com` need not inherit `google.com`'s favicon. All candidate
paths still use the guarded background handler; redirects/private addresses are
not admitted by this change. There is no automatic website HTML scrape.

Both success and negative cache records are keyed by the original full host,
including when a parent or mail hint supplied the successful image. Successful
entries and error entries write `resolutionVersion: 3`. A success from an older
version is not rendered: old root-shared records may have been written by a
different subdomain. Old data is retained until normal pruning/eviction; it is
not trusted as an exact-host answer. Current-version stale icons still display
while revalidating. Corrupt-image handling and 24-hour cache lifetime remain.

Source: `utils/ui/favicon.ts`, `FaviconImage.svelte`. Unit evidence:
`favicon.test.ts` pins order/deduplication; `favicon-image.test.ts` exercises
www/root-service fallback and distinct Gemini/Google cache entries through the
real component with a mocked guarded fetch boundary. Live DNS validation was
unreachable on the previous run; these tests do not establish live remote-host
availability.

## REQ-MAILV9-002 — Mail-removal hint

Only the registrable domain's label is transformed, never its subdomain or public
suffix. Preserve the existing `email-` prefix convention, remove case-insensitive
`mail` occurrences, trim edge hyphens and collapse repeated hyphens. Return the
unchanged supplied host if there is no transformation, the remainder has fewer
than two characters, the label is not ASCII letters/digits/hyphens, starts with
`xn--`, or the root is in the exact personal-provider display-domain set.

| Input                                          | Hint            |
| ---------------------------------------------- | --------------- |
| `redditmail.com`                               | `reddit.com`    |
| `mail-abc.com`                                 | `abc.com`       |
| `inbox.redditmail.co.uk`                       | `reddit.co.uk`  |
| `email-staples.co.uk`                          | `staples.co.uk` |
| `mail.example.com`                             | unchanged       |
| `a-b-c.example.com`                            | unchanged       |
| `gmail.com`, `hotmail.co.uk`, `protonmail.com` | unchanged       |

This is an explicitly heuristic last resort. Removing characters does not prove
two domains have the same owner; never use the hint for credential scopes, site
consent, URL navigation, sender authentication or website-name attribution.

## REQ-MAILV9-003 — Mailbox star column

Both normal mail rows and cross-mailbox search rows use the same behavior:

- On a fine pointer with hover, idle star buttons occupy zero inline width and
  zero padding, opacity 0, and no pointer events. A negative inline-start margin
  cancels the row's flex gap, reclaiming the entire column.
- Hover or focus inside the row reveals the existing 24px star button, restores
  2px padding, opacity and pointer input. It moves 8px from the inline end with
  160ms `ease` transitions. RTL reverses that movement.
- The main row reclaims 24px + its 8px gap; the compact search row reclaims
  24px + its 12px gap. The subject/preview receives this space while idle.
- The button remains in keyboard tab order. Row/child focus reveals it before
  interaction; Space toggles the existing persisted starred state without opening
  the message. The existing star/unstar colors, `aria-pressed`, labels, event
  suppression and selected-row ink remain.
- The search-group row's keydown handler ignores events originating from its
  descendants, matching the normal row. This fixes Space on the star also
  triggering the parent's open-message action; Enter/Space on the row itself
  retains its existing open/selection behavior.
- Coarse/non-hover input keeps stars visible and clickable. Reduced-motion mode
  disables the reveal transition. Both filled and unfilled stars use this
  visibility rule; hiding a glyph does not remove its stored starred state.

Source: `MailboxView.svelte`, its `.mailbox-action-row` / `.mail-row-star` styles,
and existing `mail-row-state.ts` ink helper. Acceptance evidence:
`tests/e2e/mailbox-star-reveal.e2e.ts` runs normal/search rows in LTR and RTL,
measures reclaimed width and opacity, uses actual Tab/Space events, verifies no
reader opens, checks reduced-motion and captures idle/hover screenshots.

## AUDIT-UA-001 — What identity User-Agent currently does

**IMPLEMENTED, source verified:**

- New identities default `userAgent` to null. An explicit active identity can
  supply a value from storage (`selectedIdentityId`).
- Background startup and identity/selection storage changes replace DNR session
  rule 1001. Its `modifyHeaders` action sets User-Agent for all listed request
  resource types, including `main_frame`, with a global `*` URL filter. It is not
  bound to one tab or signup domain.
- The document-start content script asynchronously reads that active identity,
  validates the string, then injects overrides for `navigator.userAgent` and
  `navigator.platform`, and hides `navigator.userAgentData` when present. A
  detected inline-script CSP refusal asks the background to try MAIN-world
  `scripting.executeScript` in the sender's own tab.

Therefore a selected identity whose DNR rule is already installed **can affect
the first navigation request**, subject to host access/platform support. Selecting
it after the page loads cannot change requests or fingerprint values already
observed. Existing documents are not automatically reinjected when selection
changes, so their JS override can differ from subsequently changed headers.
The injected script's async storage read can also lose a race with early page JS.
Header modification and fallback injection require applicable permissions;
static content-script matches do not establish every DNR host grant.

This feature does not create the account, improve field matching, change the
browser engine/IP, or provide complete fingerprint protection. The source does
not rewrite HTTP Client Hint headers to match the spoof, and its Chrome
120–122 presets are old compatibility claims. A website can still observe
contradictory signals. Recommendation: keep optional compatibility/testing use;
do not describe it as anonymous browsing. A future per-site, before-navigation
selection/apply/reload flow would be clearer than the current global rule. No UA
behavior was changed by this task.

Evidence: `background/index.ts:updateUserAgentSessionRule`,
`ua-spoof.content.ts`, `background/apply-user-agent-spoof.ts`,
`utils/content/user-agent.ts`, `features/identities/identity-actions.ts`,
`wxt.config.ts`; current unit coverage `apply-user-agent-spoof.test.ts`.
Browser authority: [DNR permissions/header modification](https://developer.chrome.com/docs/extensions/reference/api/declarativeNetRequest).
Full native network/header behavior across Firefox and Safari remains
**UNVERIFIED** by this source audit.

## PROPOSED-VT-001 — Optional attachment reputation lookup

**NOT IMPLEMENTED.** VirusTotal v3 supports
[`GET /api/v3/files/{hash}`](https://docs.virustotal.com/reference/file-info)
with an API key and SHA-256/SHA-1/MD5. This reads an existing report, without
uploading file contents or initiating a new analysis. A missing report means
unknown, not safe.

Current `Email.attachments` records have filename, MIME type, optional part number
and download URL; they have no supported hash field. A future provider-supplied
hash can avoid fetching bytes only when the provider supplies a reliable digest
of that exact attachment. A hash quoted in an untrusted email body is not proof
of the linked attachment's contents. Without a digest, the extension must read
the actual bytes and compute SHA-256: raw MIME may already contain them, otherwise
they must be fetched. This can happen in bounded memory without executing or
saving to the user's Downloads folder, but still transfers file bytes.

Recommended future behavior: off by default, user-owned protected API key,
explicit Check reputation action, size/network bounds, digest-keyed result cache,
and honest unknown/stale/error states. No automatic uploads of unknown private
documents. A separate, explicit consent action would be needed to upload one:
[VirusTotal explains](https://docs.virustotal.com/docs/how-it-works) that submitted
content/results can be shared with partners and qualified customers. A hash lookup
still discloses the queried fingerprint to VirusTotal.

The [public API limits](https://docs.virustotal.com/reference/public-vs-premium-api)
currently include 4 requests/minute, 500/day and usage restrictions. A future
integration must honor the user's applicable service terms and limits. No API key,
host permission, external upload, new setting or attachment fetch is added here.

## PROPOSED-PANE-001 — Utility tabs in the detail pane

**NOT IMPLEMENTED; recommendation:** in wide split layouts, allow Settings, About
and Activity as detail-pane tabs alongside open messages. Keep the mailbox list,
filters, selection and opened messages while switching utility tabs. Reuse one tab
per utility page, mount it lazily, preserve scroll/settings drafts, and pause
hidden Activity polling. Keep normal navigation in narrow popup layouts.

Generalize the existing typed message-tab model with distinct message/view tab
variants; do not construct fake Email records for utility pages or nest another
complete AppShell. Reuse existing Settings/About/Activity views, navigation
identifiers (`settings`, `about`, `analytics`) and dirty-form/focus protections.
Keyboard tab switching/closing, active-tab fallback and page-visit tracking must
remain deliberate. An optional larger/full view can retain existing navigation.
This needs a product decision before implementation; no tabs or navigation were
changed here.

## Verification record

Validated 2026-10-24 against the current working tree:

| Check                                  | Result                                                                                                                                        |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck                              | Zero errors/warnings; 890 TypeScript files checked.                                                                                           |
| Formatting / Biome                     | Pass; 1,423 files checked.                                                                                                                    |
| Audit                                  | 28/28 gates passed.                                                                                                                           |
| Complete isolated unit suite           | 3,993 passed, zero failures, 349 files, 23,243 assertions.                                                                                    |
| Targeted favicon unit/component suites | 51 passed, including exact-host ordering, root/www fallback and separate Gemini/Google cache records.                                         |
| Chromium / Firefox / WebKit UI mirror  | 24 passed: four star states, personal-sender display and three promotion/spacing scenarios per engine.                                        |
| Installed Chromium extension           | Four star scenarios passed: normal/search rows in LTR/RTL, real Tab/Space, persisted toggle, no accidental reader opening and reduced motion. |
| Browser-target builds                  | Chrome, Firefox and Safari bundles built successfully; reported total approximately 4.13 MB each.                                             |

Native Chromium screenshots at 360×600 were opened and inspected: the LTR normal
row has no idle star column; hovering restores the trailing star. The RTL search
row restores its star on the left, the correct inline end. Captures live under
`.wxt/favicon-star-native-results/`, with `star-idle-360x600.png` and
`star-hover-360x600.png` per scenario. Computed geometry confirms the content
gains 32px/36px when the normal/search star column is hidden. Touch visibility
is established from the non-hover CSS branch, not a separate native touch run.

The mirror exercises the built UI with the test extension-API adapter; Firefox
and WebKit mirror passes do not prove native extension permission/network APIs
or Safari app packaging. Live guarded Fox News fetching remains **UNVERIFIED**:
the separate opt-in probe encountered unreachable `dns.google`. Deterministic
favicon tests mock only the guarded transport response; no network guard was
disabled to obtain a green result. Source-only User-Agent research and proposed
VirusTotal/utility-tab features are not represented as implemented browser work.

All 424 pre-existing dirty status entries remained; only this new document and
the new star browser test added entries. No staging or commit was performed.
