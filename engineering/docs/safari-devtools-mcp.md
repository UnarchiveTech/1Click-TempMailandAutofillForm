# Safari DevTools MCP

Safari has an official, built-in MCP server for web development and debugging.
It is not a separate npm package or GitHub server: Safari's `safaridriver`
exposes the server over stdio when started with `--mcp`.

## Availability

- Safari 27 and later
- Safari Technology Preview 247 and later
- macOS with the corresponding Safari build installed

Apple introduced the server in Safari 27 beta and Safari Technology Preview 247.
The stable Safari version available on a machine determines whether the feature
is present; older Safari releases do not provide `safaridriver --mcp`.

## Enable the developer features

In Safari, enable both settings before connecting an agent:

1. Safari → Settings → Advanced → **Show features for web developers**.
2. Safari → Settings → Developer → **Allow remote automation and external
   agents**.

Use the equivalent settings in Safari Technology Preview when using the preview
binary.

## MCP client configuration

The stable Safari binary is normally at `/usr/bin/safaridriver`:

```json
{
  "mcpServers": {
    "safari-mcp": {
      "command": "/usr/bin/safaridriver",
      "args": ["--mcp"]
    }
  }
}
```

For Safari Technology Preview, use its bundled driver instead:

```json
{
  "mcpServers": {
    "safari-mcp-stp": {
      "command": "/Applications/Safari Technology Preview.app/Contents/MacOS/safaridriver",
      "args": ["--mcp"]
    }
  }
}
```

The server is local and communicates with the MCP client over standard input
and output. There is no package to install with `npx`. Claude and Codex can also
register it directly:

```bash
claude mcp add safari-mcp -- "/usr/bin/safaridriver" --mcp
codex mcp add safari-mcp -- "/usr/bin/safaridriver" --mcp
```

Check the installed path if Safari Technology Preview or a non-default Safari
installation is being used.

## Available DevTools capabilities

The official server can inspect and interact with live Safari tabs, including:

- tab creation, listing, switching, navigation, and closing;
- page content and page metadata;
- DOM interactions such as click, type, scroll, hover, and key presses;
- JavaScript evaluation;
- console messages and browser dialogs;
- network request summaries and individual request details;
- screenshots;
- viewport size and emulated media settings.

This is a real-browser debugging surface: the agent can inspect how a page
actually renders in Safari rather than relying only on source code or a generic
WebKit engine.

## Using it with this project

Build the Safari-compatible extension bundle before testing changes:

```bash
bun run build:safari
```

For repeatable browser-engine coverage, the repository also has:

```bash
bun run test:e2e:webkit
```

Playwright WebKit is an engine smoke test, not the Safari application and not a
replacement for validation in a real Safari installation. Safari extension
packaging and installation still use the project’s Safari wrapper/App Store
workflow described in [the release plan](RELEASE_PLAN.md).

The official Safari MCP server is best suited here for inspecting a running web
page, checking Safari-specific layout/console/network behavior, taking
screenshots, and validating page interactions. It should not be treated as a
portable substitute for the project’s automated Safari/WebKit or extension
packaging tests.

## Security and privacy

The server runs locally and does not make network calls of its own, but captured
page content, screenshots, console output, and evaluated results are passed to
the MCP client and model. Use a trusted agent, keep sensitive tabs closed, and
prefer a dedicated Safari profile or debugging window. Do not expose email
contents, cookies, credentials, or other secrets unnecessarily.

## References

- [Apple: Connecting an AI agent to Safari](https://developer.apple.com/documentation/safari-developer-tools/connecting-an-ai-agent-to-safari)
- [Apple: Safari 27 Beta Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes)
- [WebKit: Introducing the Safari MCP server for web developers](https://webkit.org/blog/18136/introducing-the-safari-mcp-server-for-web-developers/)
