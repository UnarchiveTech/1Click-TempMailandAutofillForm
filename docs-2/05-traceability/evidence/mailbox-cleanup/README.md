# Mailbox cleanup and navigation evidence

Captured on 2026-10-24 from the current production builds with isolated, synthetic mailbox data. Every image is 360×600 pixels. The same five scenarios passed in Chromium, Firefox and WebKit previews (15 checks); the unpacked Chromium extension passed those five plus three existing reader/verification regressions (8 checks).

| Engine           | Original link label / verification arrow       | Collapsed selector / search edge                         | Cleanup settings                                     |
| ---------------- | ---------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------- |
| Chromium preview | [Mailbox](chromium-mailbox-labels-360x600.png) | [Scrolled list](chromium-selector-collapsed-360x600.png) | [Bin control](chromium-cleanup-settings-360x600.png) |
| Firefox preview  | [Mailbox](firefox-mailbox-labels-360x600.png)  | [Scrolled list](firefox-selector-collapsed-360x600.png)  | [Bin control](firefox-cleanup-settings-360x600.png)  |
| WebKit preview   | [Mailbox](webkit-mailbox-labels-360x600.png)   | [Scrolled list](webkit-selector-collapsed-360x600.png)   | [Bin control](webkit-cleanup-settings-360x600.png)   |

[Native Chromium verification strip](native-verification-360x600.png) additionally records the actual unpacked extension's right-facing next chevron, countdown and history entry point.

The settings image is taken after changing Bin retention to 14 days and tabbing out; automatic focus scrolling shows the lower part of the settings card. The test separately asserts the initial 30-day default, Custom duration → 21-day persistence, and Archive selection using normal listbox keyboard navigation. The retained screenshots are evidence of those captured states, not a stitched full-page view.

`tests/e2e/mailbox-followup.e2e.ts` tests detection rescans, three coupon controls, original magic-link text in both row and reader, wheel scrolling, short-list restoration after scrollbars disappear, settings persistence and actual background cleanup of the fixture's logical mail bags. The additional native reader scenarios come from `reader-detection-polish.e2e.ts`.

The previews execute the built UI/background through the existing test API transport. They do not prove native Firefox/Safari extension integration or real provider requests. The native Chromium tests also use isolated fixture mail rather than personal inboxes. No external accounts were created or provider-hosted messages deleted.

See [current specification](../../../03-architecture/Mailbox-Labels-Scrolling-and-Cleanup.md) for requirements and limits.
