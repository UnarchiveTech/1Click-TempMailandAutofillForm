# Installation

1Click ships as a Manifest V3 extension for Chromium, Firefox, and Safari - one codebase via WXT.

## Stores

| Browser     | Status       | Install                                                                                                                 |
| ----------- | ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| **Chrome**  | ✅ Published | [Chrome Web Store](https://chromewebstore.google.com/detail/1click-temp-mail-with-aut/oilafkncmnboohnekbnokkifjbnjeecn) |
| **Firefox** | 🔜 Review    | [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/1click-temp-mail/) - sideload from Releases until live       |
| **Safari**  | 🔜 Packaged  | [App Store](https://apps.apple.com/app/1click-temp-mail) - build with `bun run package:safari`                          |
| **Edge**    | 🔜 Planned   | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/)                                                             |

## Chrome / Chromium (load unpacked)

1. Download the latest `chrome-*.zip` from [Releases](https://github.com/UnarchiveTech/1Click-TempMailandAutofillForm/releases) and unzip it.
2. Open `chrome://extensions` → enable **Developer mode**.
3. **Load unpacked** → select the unzipped folder (must contain `manifest.json`).
4. Pin 1Click, open the popup, and complete onboarding.

## Firefox (temporary)

1. Download the Firefox zip from Releases.
2. Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → pick `manifest.json`.
3. Temporary installs clear on browser restart - reinstall or wait for the signed AMO build.

## Safari (via App Store Connect)

Safari extensions ship as apps; Apple packages the MV3 bundle for you.

```bash
bun run package:safari
# → safari-extension-<version>.zip  (manifest.json at archive root)
```

1. In [App Store Connect](https://appstoreconnect.apple.com) → your app → **Xcode Cloud → Safari Web Extension Packager → Upload** the zip.
2. Track the build, TestFlight it, then submit for review. Local Xcode alternative: `bun run build:safari` + `xcrun safari-web-extension-packager`.

## First launch

1. Pick a mail provider (Guerrilla Mail default, or add a custom instance).
2. **Create address** - random or custom username → the address appears with a live countdown pill.
3. Pin the mailbox: `Alt+Shift+N` quick-generate, `Alt+Shift+F` autofill, `Alt+Shift+O` copy latest OTP work everywhere once enabled.

> The extension injects on `<all_urls>` by design - universal autofill, OTP capture, disposable-domain hints, and per-site blocklist reads need any tab's URL and form DOM. See [Privacy](/1click/privacy/) for the full permission breakdown.

## Updating

Store installs auto-update. Sideloaded builds: re-download, re-unpack, and **Reload** on `chrome://extensions`. Your addresses, identities, and vault stay in `browser.storage.local` (and WebDAV if configured).

## Troubleshooting

- **Shots empty?** Run `bun run build` then `bun run docs:screenshots` - Playwright seeds deterministic demo storage at `360×600` before capturing light/dark at `/1click/screenshots/`.
- **Content script not injecting?** Check the site isn't in your blocklist (Settings → Autofill) and that the host permission isn't revoked.
- **Provider failing?** Try another instance in Settings → Providers or add a custom instance (public HTTPS only, private IPs blocked).
