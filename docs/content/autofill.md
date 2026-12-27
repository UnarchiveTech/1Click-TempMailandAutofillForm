# Autofill

1Click injects on every page (`<all_urls>`) to scan for signup/login forms, offer a per-field button, a fill-all pill above the form, and disposable-domain hints. OTP fields are watched for one-click fill.

![Autofill profiles](/1click/screenshots/autofill-light.png)

_Two-tab autofill hub - identities and credentials share one `AutofillView`; the domain blocklist lives in Settings → Autofill._

## How filling works

1. **Scoring** - the content script scores forms by field mix (email + password + username/phone) and skips read-only/blocklisted fields.
2. **Choice** - per-field popup offers _Fill email_, _Generate password_, _Autofill entire form_, or _Create new address_.
3. **Replay** - the background remembers the last successful fill per domain and smart-replays it; per-site success/failure is tracked.

Keystrokes: `Alt+Shift+F` runs the `background → content` autofill pipeline (`autofill-form` command). No extension UI needs to be open.

## Identities (profiles)

Reusable person templates - name(s), username, password (random or custom, encrypted), phone, PIN, gender, DOB, country/city/state/address, profile picture, and User-Agent spoof preset. Each identity:

- Picks its **preferred email** - random active mailbox, the active mailbox at fill time, or a pinned address - with health warnings if that mailbox expired/archived.
- Supports **per-domain overrides** (`domainFieldOverrides`) so the same identity fills different values on different sites.
- Is **Default-badged** with the same optical-centered notch as the mailbox pill (now synced).

Create from the FAB, bulk-select with long-press, drag-reorder when filters are off, and export via CSV. Sensitive fields copy with `copyToClipboardAndSchedulePurge` (30-60s auto-purge toasts).

## Generated credentials (vault)

![Generated accounts](/1click/screenshots/autofill-credentials-light.png)

Every successful autofill that creates a login saves a **CredentialsHistoryItem**: domain, username, password (encrypted), TOTP secret, filled fields, and outcome (`pending/submitted/verified/failed`). The `LoginHealthScorecard` surfaces weak/reused passwords. The vault is import/export-aware (see Settings → Backup).

## Safety

![Autofill settings & blocklist](/1click/screenshots/settings-autofill-light.png)

- **Blocklist** - per-domain autofill exclusion (reads `tab.url`, hence `<all_urls>`), editable in Settings → Autofill with one-tap add for the current site.
- **Read-only skip** - never forces values into locked fields.
- **Clipboard hygiene** - OTPs/passwords auto-clear.
- **No logging** - page content is never stored or transmitted; CSP in `wxt.config.ts` locks content scripts.

## Tips

- Use a **Default identity** for one-click fills; override per-domain when a site wants a different name/phone.
- On a new site, fill once correctly - smart-autofill learns and replays that mapping next time.
- Block a noisy site rather than disabling autofill globally.
