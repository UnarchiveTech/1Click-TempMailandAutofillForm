# Firefox DevTools MCP

This project supports Firefox debugging through Mozilla's official
`@mozilla/firefox-devtools-mcp` server. It uses Firefox WebDriver BiDi (with
WebDriver Classic/Marionette for capabilities that are not yet available in
BiDi), rather than Chrome DevTools Protocol.

## Requirements

- Node.js 20.19 or newer
- Firefox 100 or newer
- `npx` available on `PATH`
- A fresh Firefox extension build:

```bash
bun run build:firefox
```

The existing Firefox smoke suite can also build a stale or missing artifact
automatically:

```bash
bun run test:e2e:firefox
```

## MCP client configuration

Copy `docs/firefox-devtools-mcp.json` into the MCP client's project or user
configuration, or register it with a supported client. The template uses the
`developer` tool preset for network, console, debugging, and profiler tools.
Use the smaller `slim` preset when only page navigation, snapshots, input, and
screenshots are needed.

The template uses a dedicated `.wxt/firefox-mcp-profile` directory. Do not
point the server at your normal Firefox profile: an MCP client can inspect
pages, cookies, sessions, downloads, and other browser data available to that
profile.

Mozilla's package is intentionally invoked with `@latest` so local debugging
receives current fixes:

```text
npx -y @mozilla/firefox-devtools-mcp@latest
```

## Debugging the built extension

Firefox WebDriver does not provide the same extension-page navigation path as
the Chromium CDP workflow. The supported project smoke path is:

```bash
bun run build:firefox
bun run test:e2e:firefox
```

That suite packages `.output/firefox-mv3` as a temporary XPI, installs it into
a temporary Firefox session, starts the demo server when necessary, verifies
content-script injection, and exercises the built manifest's autofill command
(`Alt+Shift+Z` by default in Firefox).
It intentionally does not navigate directly to `moz-extension://` popup or
app pages; Firefox WebDriver currently rejects that navigation in this test
path, so deep extension-UI coverage remains in the Chromium Playwright suite.

For interactive MCP debugging of a normal web page:

```bash
npx -y @mozilla/firefox-devtools-mcp@latest \
  --tool-preset developer \
  --profile-path .wxt/firefox-mcp-profile \
  --start-url about:blank
```

Then ask the MCP client to use `list_pages`, `navigate_page`,
`take_snapshot`, `click_by_uid`, `fill_by_uid`, `list_network_requests`,
`list_console_messages`, or `screenshot_page`.

## Testing a loaded extension interactively

For extension-specific interactive work, use a dedicated Firefox profile and
start Firefox with the WebDriver automation flags required by Mozilla's
`--connect-existing` mode. The exact Firefox executable varies by operating
system.

```bash
firefox --marionette --remote-debugging-port
npx -y @mozilla/firefox-devtools-mcp@latest \
  --connect-existing \
  --marionette-port 2828 \
  --tool-preset developer
```

Do not use this with a regular browsing profile. Marionette enables
`navigator.webdriver` and can affect bot-detection signals. Restart Firefox
normally after the debugging session.

Because extension pages and MV3 background debugging support differ by Firefox
channel and MCP release, prefer the repository's `test:e2e:firefox` smoke
suite for repeatable extension validation. Use MCP for live page inspection,
console/network diagnosis, screenshots, and exploratory debugging.

## Useful project checks

```bash
bun run check-stale-builds --browser firefox
bun run test:e2e:firefox
bun run build:firefox
```

The Firefox build uses the same MV3 source shell as Chrome, while WXT omits
Chrome-only permissions such as `offscreen` for Firefox. Validate Firefox
specific behavior separately for storage, alarms, cookies, content-script
injection, autofill, OTP handling, and optional host permissions.

## Security and privacy

Firefox MCP exposes browser content and can modify the browser through the MCP
client. Use a disposable profile and trusted pages only. Do not share secrets,
email contents, cookies, saved sessions, or credentials with an MCP client.
Avoid `evaluate_script` unless it is necessary; the `slim` preset omits the
script tool.

## References

- [Mozilla Firefox DevTools MCP](https://github.com/mozilla/firefox-devtools-mcp)
- [Firefox DevTools MCP documentation](https://firefox-source-docs.mozilla.org/ai-agent-tools/firefox-devtools-mcp.html)
- [MDN WebDriver BiDi](https://developer.mozilla.org/en-US/docs/Web/WebDriver/Reference/BiDi)
