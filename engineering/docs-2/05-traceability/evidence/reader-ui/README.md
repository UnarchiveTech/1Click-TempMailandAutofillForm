# Reader and navigation visual evidence

Captured 2026-10-23 from current production builds with isolated demo fixtures.
Each column uses the same scenarios and assertions. Native Chromium loads the
extension; preview columns simulate browser APIs while executing the target's
production UI/background bundles. They do not establish native Firefox/Safari
installation parity. No personal browser profile or real inbox data was used.

| Surface               | Native Chromium                                          | Chromium preview                                  | Firefox preview                                    | WebKit preview                                           |
| --------------------- | -------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------- | -------------------------------------------------------- |
| Subject selection     | [PNG](native-chrome-selection-subject-360x600.png)       | [PNG](chrome-selection-subject-360x600.png)       | [PNG](firefox-selection-subject-360x600.png)       | [PNG](safari-webkit-selection-subject-360x600.png)       |
| Shadow-body selection | [PNG](native-chrome-selection-body-360x600.png)          | [PNG](chrome-selection-body-360x600.png)          | [PNG](firefox-selection-body-360x600.png)          | [PNG](safari-webkit-selection-body-360x600.png)          |
| Media gallery         | [PNG](native-chrome-media-gallery-360x600.png)           | [PNG](chrome-media-gallery-360x600.png)           | [PNG](firefox-media-gallery-360x600.png)           | [PNG](safari-webkit-media-gallery-360x600.png)           |
| Clipboard dock        | [PNG](native-chrome-clipboard-strip-360x600.png)         | [PNG](chrome-clipboard-strip-360x600.png)         | [PNG](firefox-clipboard-strip-360x600.png)         | [PNG](safari-webkit-clipboard-strip-360x600.png)         |
| First-visit guide     | [PNG](native-chrome-addresses-page-tour-360x600.png)     | [PNG](chrome-addresses-page-tour-360x600.png)     | [PNG](firefox-addresses-page-tour-360x600.png)     | [PNG](safari-webkit-addresses-page-tour-360x600.png)     |
| Default identity      | [PNG](native-chrome-identity-idle-360x600.png)           | [PNG](chrome-identity-idle-360x600.png)           | [PNG](firefox-identity-idle-360x600.png)           | [PNG](safari-webkit-identity-idle-360x600.png)           |
| More alignment        | [PNG](native-chrome-more-menu-360x600.png)               | [PNG](chrome-more-menu-360x600.png)               | [PNG](firefox-more-menu-360x600.png)               | [PNG](safari-webkit-more-menu-360x600.png)               |
| Full-app Automation   | [PNG](native-chrome-automation-sidebar-app-1440x900.png) | [PNG](chrome-automation-sidebar-app-1440x900.png) | [PNG](firefox-automation-sidebar-app-1440x900.png) | [PNG](safari-webkit-automation-sidebar-app-1440x900.png) |

PNG IHDR dimensions checked: 28 popup images at **360×600** and four app images
at **1440×900**. The gallery uses placeholders, not automatic remote thumbnails;
the test records zero requests to its media host. Demo's Exit banner remains in
demo fixtures and may overlap menu space; it is not normal non-demo chrome.

Final validation: 3,644 unit tests, 24 engine-preview cases, eight native Chromium
cases, zero type errors/warnings and all three target builds. The engine matrix
has no skipped or flaky cases in its final run. Source tests:
`tests/e2e/reader-layout-polish.e2e.ts` and `message-links-access.e2e.ts`.
