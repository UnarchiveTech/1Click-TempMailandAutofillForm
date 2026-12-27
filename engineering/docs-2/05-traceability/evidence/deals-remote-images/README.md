# Deal and remote-image evidence

Production extension bundles rendered in isolated test profiles, 2026-10-24.
Every capture below is **360×600**, with synthetic non-secret message data.
The test image is the repository's existing 16px app icon; no remote email or
account token is copied into these artifacts.

## Browser-engine previews

These exercise the real UI/background bundles through simulated extension APIs.
They are not native Firefox/Safari extension installations.

| Engine   | Percentage range                                | One price pair                                 | Multiple offers                                  | Settings                                        | Guarded image                                    |
| -------- | ----------------------------------------------- | ---------------------------------------------- | ------------------------------------------------ | ----------------------------------------------- | ------------------------------------------------ |
| Chromium | [Range](chrome-deal-percent-360x600.png)        | [Prices](chrome-deal-price-360x600.png)        | [Multiple](chrome-deal-multi-360x600.png)        | [Mode](chrome-image-setting-360x600.png)        | [Image](chrome-guarded-image-360x600.png)        |
| Firefox  | [Range](firefox-deal-percent-360x600.png)       | [Prices](firefox-deal-price-360x600.png)       | [Multiple](firefox-deal-multi-360x600.png)       | [Mode](firefox-image-setting-360x600.png)       | [Image](firefox-guarded-image-360x600.png)       |
| WebKit   | [Range](safari-webkit-deal-percent-360x600.png) | [Prices](safari-webkit-deal-price-360x600.png) | [Multiple](safari-webkit-deal-multi-360x600.png) | [Mode](safari-webkit-image-setting-360x600.png) | [Image](safari-webkit-guarded-image-360x600.png) |

## Native extension

[Native Chromium guarded image](native-chromium-guarded-image-360x600.png) was
captured from the unpacked extension with its real runtime/storage/permissions
and service worker. The image and DNS endpoints were intercepted with controlled
fixtures. Request assertions prove a User-Agent is present and cookie/referrer
headers are absent; the received image is decoded from a local data URL.

The failure/direct-mode scenario independently proves that a refused host causes
zero image requests, and that explicitly switching to direct loading restores
the remote image URL. Neither mode makes the client anonymous.

Source: `tests/e2e/deal-details-and-remote-images.e2e.ts` and
`tests/e2e/guarded-email-image.e2e.ts`. See the [behavior specification](../../../03-architecture/Calendar-Points-Deals-and-Remote-Images.md).
