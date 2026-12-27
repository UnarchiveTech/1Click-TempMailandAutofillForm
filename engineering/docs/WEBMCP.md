# WebMCP in 1Click

1Click exposes part of its functionality to in-browser AI agents through
**WebMCP** (Web Model Context Protocol), using the exact architecture proven
out in the `calculator-webmcp/` playground extension.

This document walks through how the calculator registers its tools and how
that same pattern maps onto 1Click, plus how to enable and test it.

---

## 1. The calculator pattern (4 layers)

`calculator-webmcp/` uses four layers, each with a single responsibility:

| Layer                       | File                      | Role                                                                                    |
| --------------------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| Page script (MAIN world)    | `page.js`                 | Registers tools on `document.modelContext`; `execute` → `window.postMessage`            |
| Content bridge (isolated)   | `content.js`              | Injects `page.js` into the page; validates messages; `chrome.runtime.sendMessage`       |
| Background (service worker) | `background.js`           | Owns the real logic (`OPS` registry); validates inputs; returns `{ ok, result\|error }` |
| Popup                       | `popup.html` + `popup.js` | Manual check of background logic (no WebMCP)                                            |

Key rules the calculator teaches:

1. **WebMCP registration lives only in the MAIN world** (`page.js`), because
   agents observe the page's JS environment - an isolated content script's
   registrations are invisible to them.
2. **Page scripts cannot call `chrome.*` APIs**, so the page script only ever
   uses `window.postMessage` with a namespaced channel.
3. **The content script is a secure bridge**: it checks `event.source === window`,
   the channel, and the message shape before forwarding a narrow payload to the
   background.
4. **Logic stays in the extension**: arithmetic, validation, and errors all
   live in `background.js`. A malicious page can only reach what the bridge
   explicitly forwards, and the background re-validates everything.
5. `web_accessible_resources` exposes **only** the page script, and it is served
   from a per-session dynamic URL (`use_dynamic_url`), so a site cannot
   precompute or re-fetch it from the extension id.

Message flow:

```
AI agent / WebMCP inspector
        │  document.modelContext.registerTool / tool execute
        ▼
page.js (MAIN world) ──window.postMessage──► content.js (bridge)
                                                    │ chrome.runtime.sendMessage
                                                    ▼
                                            background.js (real logic)
                                                    │ sendResponse
        ◄─────────────────window.postMessage───────┘
```

---

## 2. The 1Click mapping

The same four layers, built with WXT conventions:

| Calculator                                              | 1Click (WXT)                                                                                        | Role                                                                                   |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `page.js`                                               | `src/entrypoints/webmcp-page.unlisted.ts`                                                           | MAIN-world WebMCP registration + postMessage bridge                                    |
| `content.js`                                            | `src/entrypoints/webmcp-bridge.content.ts`                                                          | Asks the background to inject the page script, validates + forwards                    |
| `background.js`                                         | `src/entrypoints/background/webmcp/tools.ts` + `webmcpTool` handler in `runtime/message-handler.ts` | Real tool implementations (inbox create, email reads, OTP)                             |
| manifest `content_scripts` / `web_accessible_resources` | `wxt.config.ts`                                                                                     | `webmcp-bridge` at `document_start`; `webmcp-page.js` web-accessible via a dynamic URL |

### The tools

| Tool                | Side effects                                   | What it returns                                                                                   |
| ------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `get_active_email`  | none (`readOnlyHint`)                          | Active temp address, provider, expiry                                                             |
| `create_temp_email` | **yes** - consumes a mailbox                   | Fresh address (becomes the active inbox)                                                          |
| `get_latest_emails` | none (`readOnlyHint` + `untrustedContentHint`) | Up to `limit` messages: sender, subject, time, OTP flag, body preview                             |
| `get_latest_otp`    | none (`readOnlyHint` + `untrustedContentHint`) | Latest OTP code + sender                                                                          |
| `get_otp_from`      | none (`readOnlyHint` + `untrustedContentHint`) | Newest OTP whose sender matches an address or domain                                              |
| `search_emails`     | none (`readOnlyHint` + `untrustedContentHint`) | Matches by `query` / `hasOtp` / `senderDomain` / `recipient`, up to `limit` messages              |
| `list_inboxes`      | none (`readOnlyHint`)                          | Every inbox: address, provider, status, expiry, auto-renew, active flag                           |
| `get_email`         | none (`readOnlyHint` + `untrustedContentHint`) | Full body (capped at 10k chars) + sender, subject, OTP, attachments, magic links for one email id |
| `burn_inbox`        | **yes** - deletes the active inbox             | Confirmation of the deleted address                                                               |

Tool names stay ≤ 30 chars and descriptions ≤ ~500 chars per Chrome's WebMCP
guidance; outputs are kept compact (email previews capped, bulk listing
limited to 10).

### How the pieces connect

**`webmcp-page.unlisted.ts`** (MAIN world):

- Defines `TOOLS` with `name`, `description`, `inputSchema` (JSON Schema),
  `execute`, and `annotations` (`readOnlyHint` / `untrustedContentHint`).
- `execute` calls `callExtension(tool, args)`, which posts
  `{ channel: 'ONECLICK_WEBMCP', direction: 'request', requestId, tool, args }`
  and awaits a matching `response` via a `pending` map with a 15s timeout.
- Resolves `document.modelContext ?? navigator.modelContext`, registers each
  tool with `await modelContext.registerTool(tool)`, and retries briefly in
  case `modelContext` appears after the flag loads.

**`webmcp-bridge.content.ts`** (isolated, `document_start`, `http(s)` only):

- Registers its `message` listener, then injects the page script with
  `await injectScript('/webmcp-page.js')` (a `<script src>` load). The listener
  is registered first so a tool call can never arrive before the bridge can
  answer it.
- Listens for `request` messages; validates `event.source === window`, the
  channel, `requestId`/`tool` types, and that `tool` is in the known set and
  `args` is a plain object.
- Forwards `{ type: 'webmcpTool', tool, args }` to the background and relays
  the response back over `window.postMessage`.

**Background** (`webmcpTool` handler in `runtime/message-handler.ts` →
`webmcp/tools.ts`):

- The handler is added to `CONTENT_SCRIPT_ALLOWED_HANDLERS` - content scripts
  (and therefore the bridge) may call it, mirroring how the calculator trusts
  its own content script.
- `handleWebmcpTool(tool, args, senderTabId)` validates the tool name against
  a registry, re-checks args shape, and dispatches. Implementations reuse the
  extension's production logic:
  - `get_active_email` → `getActiveInboxMeta()` + `getInboxes()`
  - `create_temp_email` → `createInbox()` (same path as the Alt+Shift+N
    "quick generate" shortcut), then sets the new inbox active
  - `get_latest_emails` → `checkNewEmails(activeInboxId)` + `storeNewMessages`
  - `get_latest_otp` → cached `latestOtp` record (only when fresh within the
    shared 10-min staleness guard - `isOtpCacheFresh`, the same bound the
    copy-latest-otp shortcut applies - and addressed to the active inbox),
    falling back to `extractLatestOtp(storedEmails)`
  - `get_otp_from` → cached `latestOtp` when it is fresh, matches the active
    inbox, and its sender matches, else scans stored emails for the newest OTP
    whose sender contains the query
  - `search_emails` → `checkNewEmails(activeInboxId, filters)` (reuses
    `filterMessages` for `query` / `hasOtp` / `senderDomain` / `recipient`)
  - `list_inboxes` → `getInboxes()` + `getActiveInboxMeta()`
  - `get_email` → looks up `emailId` across `storedEmails` + `archivedEmails`
    (prefers an explicit `inboxAddress`, then the active inbox)
  - `burn_inbox` → `deleteInbox(activeInboxId)` + clears the active selection;
    rate-limited per tab like `create_temp_email`
- All errors become `{ success: false, error }`; successes are
  `{ success: true, result }`.

### Security mapping

The calculator README's security section maps directly:

1. **No direct page access to extension APIs** - the page script only uses
   `window.postMessage`; `chrome.runtime` is only touched by the bridge and
   background.
2. **Content script as bridge** - same channel/direction/shape checks, plus a
   fixed allowlist of tool names.
3. **Logic stays in the extension** - tool implementations run in the
   background, reusing production inbox/email code.
4. **Input validation** - the background rejects unknown tools, non-object
   args, and clamps numeric args (`limit`).
5. **Sensitive actions** - `create_temp_email` and `burn_inbox` are
   intentionally _not_ marked `readOnlyHint`; their descriptions tell agents
   to ask the user first (WebMCP does not yet ship a native
   user-confirmation annotation), and the background rate-limits each per tab
   (10s) so a misbehaving page cannot spam mailbox creation or deletion. The
   extension's stricter gesture-token flow (`createInboxWithGesture`) remains
   in place for content-script-driven creates. When `requestUserInteraction()`
   lands in the spec, it should gate both tools.
6. **Narrow exposure** - `web_accessible_resources` exposes only
   `webmcp-page.js`, and it is served from a per-session dynamic URL
   (`use_dynamic_url`), so the static `chrome-extension://<id>/webmcp-page.js`
   path is not fetchable by a page; the bridge only runs on `http`/`https`.
   The `<script src>` route is required because `scripting.executeScript`
   would need host permission for the tab, and `<all_urls>` stays optional.

---

## 3. Enabling and testing

1. **Chrome 146+** with the flag enabled:
   `chrome://flags/#enable-webmcp-testing` → **Enabled** → Relaunch.
2. Build or run the extension: `bun run dev` (or `bun run build`, then load
   `.output/chrome-mv3/` unpacked).
3. Open any `http(s)` page and check the console:

   ```
   [1Click WebMCP] Content bridge active.
   [1Click WebMCP] Registered tool: get_active_email
   ...
   [1Click WebMCP] 9 tools registered: get_active_email, create_temp_email, get_latest_emails, get_latest_otp, get_otp_from, search_emails, list_inboxes, get_email, burn_inbox
   ```

4. Inspect with the **Model Context Tool Inspector** extension or
   DevTools → Application → WebMCP; or from the console:

   ```js
   (await document.modelContext?.getTools?.()).map((t) => t.name)
   ```

5. Exercise a tool, e.g. `get_latest_otp` - it should error cleanly when no
   OTP has arrived yet, and return `{ otp, sender, ... }` after a verification
   email lands.

### Troubleshooting

| Symptom                  | Fix                                                                     |
| ------------------------ | ----------------------------------------------------------------------- |
| `modelContext` undefined | Enable the flag; Chrome 146+; relaunch                                  |
| No tools in inspector    | Refresh the tab after reloading the extension; check registration logs  |
| Tool times out           | Extension enabled? Bridge logs present? Check the background didn't die |
| `get_latest_otp` errors  | No OTP received yet - expected; try after a verification email          |

---

## 4. Extending

To add a tool:

1. **Background** - add an implementation to `TOOL_IMPL` in
   `webmcp/tools.ts` (and any imports it needs).
2. **Page script** - add a `makeTool(...)` entry to `TOOLS` in
   `webmcp-page.unlisted.ts`.
3. **Bridge** - add the tool name to `TOOL_NAMES` in
   `webmcp-bridge.content.ts`.
4. Rebuild, reload, refresh the test tab, re-scan with the inspector.
