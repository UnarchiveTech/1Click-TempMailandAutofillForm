# Attachment reputation and workspace utility tabs

Status: **IMPLEMENTED**, reviewed 2026-10-24. This supersedes the VirusTotal and
utility-tab proposals in [the earlier review](Mailbox-Stars-Favicon-Hosts-and-Integration-Research.md).
Execution evidence and limitations are recorded below; live reputation accuracy
is not inferred from mocked API responses.

## REQ-MAILV10-001 — Optional hash reputation

Settings → Mail contains a VirusTotal card with a disabled-by-default toggle,
password-style API-key input, Save and Remove API key. No built-in/shared key is
supplied. Save accepts a 64-character hexadecimal API key; replacing it stores an
AES-GCM `_enc_:` secret and clears the input. The input does not reveal the stored
key. Encryption/write joins the existing vault rekey lock. Key migration,
rotation inspection and rollback include `virusTotalApiKey`. Remove disables
checking, clears the key and report cache, and retains quota bookkeeping.

Enabling requests the optional `https://www.virustotal.com/*` host permission in
a user gesture. Saving a key while disabled does not enable checks. Failed
permission/storage/crypto operations display an error. The new settings, key,
quota and cache are not included in the current curated backup categories;
reinstallation/import therefore requires configuring this optional integration
again. Neither importing a mail nor opening a message makes a reputation request.

Message Detail and Attachment Library expose **Check hash** for each recorded
attachment only when enabled. Existing downloads remain separate actions. Check
may request the attachment's exact HTTPS host permission. The extension page
calls `checkAttachmentReputation` with inbox, message ID and attachment index.
The background resolves that manifest from locally stored/archived messages and
rejects deleted/missing messages or invalid indices. Content scripts/WebMCP pages
cannot call this handler. A filename, arbitrary download URL or caller-supplied
digest is not accepted as the identity of a different stored attachment.

### Byte acquisition and network contract

1. Require enabled setting, usable API key and VirusTotal permission before work.
2. Look for a uniquely named attachment in stored raw MIME. Traverse at most 256
   parts/12 nested multipart levels; refuse an incomplete traversal or duplicate
   filename. Decode base64/quoted-printable to bytes without a text charset
   conversion. Raw input is bounded to twice the byte limit. Unsupported or
   ambiguous MIME can use the provider download URL instead.
3. If local bytes are unavailable, require HTTPS and host permission, validate
   the URL through the static/DNS guard, and GET the file with omitted credentials,
   no referrer, no redirects and no HTTP cache. Stream-read at most 20 MiB. Never
   execute it or save it to Downloads/storage. Authenticated provider URLs that
   require extra cookies/headers can fail; no new credential forwarding is added.
4. Calculate SHA-256 over the exact decoded/fetched bytes. A fresh bounded cached
   report for that hash can satisfy the request.
5. Recheck enabled/key identity and serialize quota reservation/cache updates in
   `virus-total-reputation`. Enforce at least 15.1 seconds between uncached
   queries, at most 500 per UTC date. Failures consume a reserved slot. There is
   no automatic retry or quota bypass by removing the API key.
6. GET only `https://www.virustotal.com/api/v3/files/<sha256>` with `x-apikey` and
   JSON Accept. No filename, attachment URL, sender, subject, body, attachment
   bytes, POST, rescan or file-upload request is sent to VirusTotal.
7. Limit report response to 512 KiB and require the returned SHA-256 to match.
   Retain only nonnegative integer malicious/suspicious/undetected counts,
   analysis date and check timestamp. Cache at most 128 records for 24 hours;
   report failures/unknown hashes are not cached as clean results. The request
   has a 20-second abort budget after local mail resolution; lock wait can consume
   that budget. Neither file bytes nor full vendor responses are persisted.

[VirusTotal's file-report API](https://docs.virustotal.com/reference/file-info)
returns an existing report. A hash is not a fresh scan of an unseen file. Its
[public API limits and usage restrictions](https://docs.virustotal.com/reference/public-vs-premium-api)
also apply to a user-owned key. The hash discloses a file fingerprint to the
service. The implementation contains **no attachment upload path**, including
when no report exists.

### Observable states

| Status               | Meaning / feedback                                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `report`             | Existing analysis counts and optional analysis date; explicitly no safety guarantee. Link opens the hash's VirusTotal report. |
| `unknown`            | HTTP 404; no report, no upload and no scan by this extension.                                                                 |
| `disabled`           | Not explicitly enabled, or setting/key changed during acquisition.                                                            |
| `keyRequired`        | Missing/malformed key or service 401/403.                                                                                     |
| `locked`             | Saved key cannot be decrypted; unlock the vault.                                                                              |
| `rateLimited`        | Local minute/day allowance exhausted or service 429.                                                                          |
| `permissionRequired` | VirusTotal/attachment host permission missing or declined.                                                                    |
| `tooLarge`           | Byte limit exceeded.                                                                                                          |
| `missing`            | Message/attachment no longer present in the requested inbox.                                                                  |
| `unavailable`        | Unsupported source, invalid response, network/DNS/redirect/timeout/read/storage failure. No upload is claimed.                |

All UI copy and states are present in the eight supported locale dictionaries.
Settings and message controls reuse SettingCard, InputField, Toggle, Btn and
ButtonGroup; results are live status text. API keys and provider-token-bearing
URLs are not logged by the reputation module.

Evidence: `features/attachments/{reputation-types,virus-total}.ts`,
`utils/email/mime-attachment.ts`, runtime handler/message union,
`VirusTotalSettings.svelte`, `AttachmentReputation.svelte`, `MailView.svelte`,
`AttachmentLibraryDialog.svelte`, `crypto.ts`, `vault-lock.ts`.

## REQ-MAILV10-002 — Closable utility pages in the reading pane

In a split-capable app/sidepanel, navigating to Settings (`settings`), About
(`about`) or Activity (`analytics`) opens/selects that page in the mailbox detail
pane. The mailbox remains the main pane. Existing opened message tabs and these
page tabs share **one horizontal tab strip**, one overflow selector and the same
close controls. A page has one stable key (`view:<View>`); repeat navigation
selects it without creating duplicates. The current ordering is message tabs
first, then utility tabs in their first-open order; it is not an interleaved
chronological tab model.

The existing message records remain real messages; page tabs carry typed views,
not fabricated Email values. Switching pages keeps their mounted instances,
settings input drafts and scroll state while the mailbox split host stays
mounted. Switching back to a message restores the existing thread reader/scroll
snapshot. Settings subpages now open separate closable child tabs, preserving
the mounted parent hub and returning to it when the active child closes; see
[the child-tab contract](../02-interface/Sidebar-Settings-Tabs-and-Editable-Shortcuts.md#req-nav26-002--separate-settings-child-tabs).
Navigations to other main workspaces may unmount the split host;
draft preservation is not promised across that navigation or a reload.

Closing an active utility selects the next utility or previous utility, then the
retained message if no utility remains. Closing an inactive message while a
utility is active removes its selected-thread snapshot too; closing the utility
later must not revive the closed message. Message archive/delete/inbox deletion
still removes affected message tabs without discarding utility pages. Tabs are
per-app-session and are not persisted as a complete workspace across reloads.

Arrow keys (RTL-aware), Home/End, Delete/Backspace and middle-click use the shared
tab controls. Close buttons remain reachable from the active tab. Tablist and
active panel share ARIA ownership. Narrow layouts keep the normal page route;
crossing the split breakpoint routes an active utility into/out of the pane.
Page visits, page tours, sidebar highlighting, shortcut context and expand-to-app
handoff use the active utility rather than reporting Mailbox as the viewed page.

Hidden utility roots are display-none/inert. A reactive `workspace-visible`
context prevents hidden FloatingAction and Tabs publishers from owning the FAB
or sidebar menu. Activity pauses timers and storage snapshot refresh scheduling
while hidden, refreshes on activation and prevents an old async polling callback
from scheduling itself after hide/destruction. This does not cancel every
already-started storage read.

Evidence: `workspace-tabs.ts`, `AppLayout.svelte`, `AppShell.svelte`,
`MailboxSplitView.svelte`, `WorkspacePage.svelte`, `MessageTabs.svelte`,
`FloatingAction.svelte`, `Tabs.svelte`, `SecondaryViews.svelte`, `ActivityView.svelte`.

## REQ-MAILV10-003 — Mail presentation and favicon recovery

- Keep exact-host direct and Google candidates ahead of parent-domain icons.
  Mail-removal hints continue to try the supplied domain before the hinted one:
  `redditmail.com` can fall back to `reddit.com`. Personal providers are excluded.
- `mailRemovedDomain` is shared by icon fallback and local name matching. Sender
  or content names can account for the original label or its mail-removal hint.
  The final name fallback removes a trailing mail or separated mail-/email-
  prefix; embedded Mailchimp remains Mailchimp without independent name evidence.
  This changes `[Redditmail]` to `[Reddit]` without adding a network name lookup.
  A display hint does not authenticate the sender or authorize another domain.
- The current mailbox places that brand on its own first row, without brackets,
  beside the timestamp. Fine-pointer hover reveals the existing star alongside
  the lower subject/preview region. Expanded rows still wrap/justify their
  original subject, with the final line aligned to inline start; tooltip subject
  uses the same decoded subject. [Current row contract](../02-interface/Mailbox-Rows-Sidebar-and-Search-States.md).
- Favicon resolution version is now 4. Negative version-3 failures retry under
  the new network path; valid full-host version-3 success records remain usable.
  Older root-shared success records remain untrusted. Current curated backups
  do not include favicon caches, so reinstall/import relies on fresh network
  access rather than transferring those icons.
- With explicit user approval, the shared DNS safety validator tries fixed
  Cloudflare JSON DoH after a Google resolver transport/HTTP/parse failure.
  Each resolver gets parallel A/AAAA queries and a five-second deadline. Inspect
  every available answer; any private address is terminal even if its companion
  query failed. Empty/NODATA answers do not authorize a request. Both resolvers
  failing leaves the request blocked; no raw remote-image bypass is introduced.
  The fallback receives queried hostnames only, not mail content or API keys.
  Manifest host permission `https://cloudflare-dns.com/*` is now required for this
  safety lookup. This shared validator also serves provider/WebDAV guards.

Evidence: `sender-brand-domain.ts`, `website-name.ts`, `favicon.ts`,
`MailSubject.svelte`, `MailboxView.svelte`, `instance-validation.ts`, manifest.

## Acceptance and execution evidence

| ID             | Preconditions/action                                       | Expected / repeatable evidence                                                                                                                             |
| -------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-MAILV10-001 | Disabled/default integration, open mail/import             | No reputation or attachment acquisition request. Unit suite and UI disabled-action case.                                                                   |
| AC-MAILV10-002 | Explicit Check on local MIME attachment                    | Exact SHA-256; one hash-only GET, no POST/body; cache reused. `virus-total.test.ts`, `mime-attachment.test.ts`.                                            |
| AC-MAILV10-003 | Unknown/rejected key/quota/permission/wrong owner          | Distinct refusal, no upload or arbitrary attachment resolution. Reputation unit suite.                                                                     |
| AC-MAILV10-004 | Save/remove key and rotate vault                           | Encrypted secret, input clears, remove disables; inspection/migration includes key. Native settings journey and `crypto-reencrypt.test.ts`.                |
| AC-MAILV10-005 | Message open; select three utilities repeatedly            | One strip, four tabs, mailbox remains; draft survives switches, closes/keyboard work. `workspace-reputation.e2e.ts`.                                       |
| AC-MAILV10-006 | Close selected message while viewing utility               | Closing the utility cannot resurrect that message. Same browser journey.                                                                                   |
| AC-MAILV10-007 | Reddit sender; hover expanded row                          | Reddit brand remains on the first row; original subject below, lower star visible on hover, justified subject. Brand unit and browser geometry assertions. |
| AC-MAILV10-008 | Google DNS unavailable / private answer mixed with failure | Approved fallback succeeds only with public answers; private answer never overridden. `instance-validation.test.ts`.                                       |
| AC-MAILV10-009 | Restore v3 full-host icon / old failed record              | Good icon remains; old failure retries. Favicon unit/component suites.                                                                                     |

Final validation on 2026-10-25: the full isolated unit suite passed **4,031 tests**
in 357 files; typecheck, formatting/check and all three production builds passed.
Audit passed **28/28 gates**, with the remote branch-protection check explicitly
skipped because no repository remote was configured. The native Chromium run
passed **16/16 scenarios**, including the three workspace/reputation journeys
and message-tab scroll regressions. Screenshots were visually inspected.
The 48-case three-engine mirror run passed 42 cases; its six sidebar-placement
failures subsequently passed targeted reruns in all three engines. These mirror
results use simulated extension APIs and do not establish native Firefox/Safari
extension permission behavior. Logs and the newer sidebar/backup contracts are
recorded in [workspace evidence](../02-interface/Sidebar-Timestamps-and-Explorable-Backup.md#acceptance-and-execution-evidence).

The separate
live Fox News check failed because both DNS resolvers were unreachable in this
environment (`ECONNREFUSED` in independent endpoint probes). This remains an
external verification limitation, not a successful live favicon result. No real
VirusTotal query is claimed without a user-configured key; API contract tests
use isolated fake responses and assert that bytes are never uploaded.
