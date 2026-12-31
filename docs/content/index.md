# AltBox documentation

Generate temporary email addresses, receive verification codes, and fill signup forms with one click - without leaving the page.

AltBox runs as a browser extension (Chrome / Firefox / Safari MV3) with three surfaces sharing one shell: **popup** (360×600), **side panel**, and afull **app** view. Screenshots below are captured from the real unpacked Chrome build via `bun run docs:screenshots` - not mockups.

![Mailbox overview](/1click/screenshots/mailbox-overview-light.png)

## What you get

- **Temp mailboxes** - create disposable addresses in one click, auto-refresh for OTPs, auto-renew or let them expire on your terms
- **Universal autofill** - per-field buttons and a fill-all pill on any signup/login form, with disposable-domain hints and OTP one-click fill
- **Identities & vault** - profile templates (names, phones, addresses) and a generated-credential vault with health scoring
- **Organize** - tags, labels, filters, bulk archive/export, offline-cached bodies
- **Automation** - mailbox rules that label, silence, or auto-copy OTPs, plus site rules pinning domains to identities
- **Providers** - Guerrilla Mail, Burner.kiwi, TempMail.is, Maildrop, Catchmail, DuckMail and Best Temp Mail out of the box, Mailsac with your own API key, plus any custom instance you add (SSRF-safe, public HTTPS only)
- **WebMCP** - opt-in bridge for in-browser AI agents (read-only mailbox ops, guarded mutations)

## Start here

- [Install AltBox](/1click/installation/) - stores + sideload + permissions explained
- [Explore the mailbox](/1click/mailbox/) - lifecycle, refresh, search, sanitization
- [Set up autofill](/1click/autofill/) - controls, identities, vault, blocklist
- [Automate with rules](/1click/automation/) - mailbox rules, site rules, shortcuts
- [Configure settings](/1click/settings/) - theme, notifications, storage, shortcuts
- [Privacy & data](/1click/privacy/) - what leaves the device, what doesn't
- [Use WebMCP](/1click/webmcp/) - agent tool surface

> **Build:** `bun run docs:build` → `docs-site/dist/`. `bun run docs:validate` checks internal links. `bun run docs:screenshots` rebuilds the light/dark shots above from the live extension.

## At a glance

| Surface    | Entry                                   | Layout                                      |
| ---------- | --------------------------------------- | ------------------------------------------- |
| Popup      | toolbar icon                            | single stack, footer nav                    |
| Side panel | browser side panel                      | vertical split on wide windows              |
| App        | "Expand" in header / notification click | horizontal split ≥1280px, resizable divider |

All three mount `AppLayout.svelte` - one codebase, three entrypoints (`src/entrypoints/popup|sidepanel|app`).

## About this project

![About](/1click/screenshots/about-light.png)

AltBox is local-first and open source - addresses, identities, and vault stay in `browser.storage.local` (plus your WebDAV if configured). See [Privacy](/1click/privacy/) for the full data breakdown.
