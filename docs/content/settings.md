# Settings

Settings are grouped so the same content adapts from a 360×600 popup to a full app window - no separate settings app.

![Settings](/1click/screenshots/settings-light.png)

## Appearance

- **Theme** - `light / system / dark` with the same 3-way pill as the docs header (system tracks `prefers-color-scheme`, with a `matchMedia` listener). Accent color + per-inbox avatar tint share the Material You `SchemeTonalSpot` solver; contrast `standard/medium/high` maps to `0 / 0.5 / 1.0`.
- **Language & density** - 8 locales (`en, ar, de, es, fr, ja, zh, th`) with `en.json` as source of truth; `check-translations` enforces parity.
- **Component visibility & navbar order** - toggle chrome pieces and drag the nav order; stored as `customNavOrder` with canonical fallback.

![Appearance section](/1click/screenshots/settings-appearance-light.png)

## Notifications & behavior

- Master in-app toasts + OS notifications with sound (`offscreen` audio doc).
- Expiry warning threshold and per-address snooze (`notificationSnoozeByAddress`).
- Smart-autofill toggles and default identity picker.

## Providers

- **Bundled** - Guerrilla Mail + Burner.kiwi instances (`api.guerrillamail.com`, `alphac.qzz.io`, etc.) declared in `src/config/providers.jsonc`.
- **Custom instances** - add any public HTTPS host; SSRF-safe validation blocks private IPs, then the host is fetched with `credentials: include` (hence unbounded `host_permissions`).
- Enable/disable per instance; provider JSON drives `multiDomain`, `customEmail.supported`, `expiry.renewable`.

## Data & storage

- **Search history limit, email retention** (`0` = never delete), storage usage + quota reclaimer.
- **WebDAV sync** - category-picked backup (settings, identities, vault, addresses ± mail, filters) as encrypted (AES-GCM + PBKDF2 600k) or plain export, integrity hash + device fingerprint; merge vs replace import with dry-run counts and one-shot undo. Vault keys are re-wrapped per device.
- **HTML rendering** - sanitized email bodies: allow inline styles and safe `<style>` blocks only inside the shadow root; risky at-rules/props stripped.

![Data, backup & sync](/1click/screenshots/settings-data-light.png)

## Keyboard shortcuts

Fully customizable (`commands` in `wxt.config.ts`):

| Shortcut      | Action               |
| ------------- | -------------------- |
| `Alt+Shift+F` | Autofill form        |
| `Alt+Shift+N` | Quick-generate inbox |
| `Alt+Shift+O` | Copy latest OTP      |

Edit in `chrome://extensions → Keyboard shortcuts` or Settings → KeyboardShortcutsView.

## Diagnostics & performance

Health check, storage/perf metrics, and an autofill playground - plus the Activity timeline for addresses/emails/OTPs/visits/latency.

![Activity](/1click/screenshots/activity-light.png)

The Activity view scrolls through four sections - Visual stats, Performance timings, a Storage snapshot (addresses / emails / identities / bytes used, same as Settings → Data), and the Recent feed:

![Activity performance](/1click/screenshots/activity-performance-light.png)

![Activity storage snapshot](/1click/screenshots/activity-storage-light.png)

![Activity recent feed](/1click/screenshots/activity-recent-light.png)
