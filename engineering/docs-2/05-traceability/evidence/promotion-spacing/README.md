# Promotion detection and mail spacing evidence

Captured 2026-10-24 at **360×600**, using isolated synthetic mail and the current
production bundles. Six identical scenarios passed in each of Chromium, Firefox
and WebKit previews: **18 checks**. The new scenarios exercise production rescan,
three coupon badges, the discount range, cached false-OTP removal, exclusion of
`news` from Newsletter, exact subject text and measured spacing.

| Engine   | Coupons and discount range                    | Mailbox spacing                         | Reader end                                | Japanese subject                                 |
| -------- | --------------------------------------------- | --------------------------------------- | ----------------------------------------- | ------------------------------------------------ |
| Chromium | [Promotions](chromium-promotions-360x600.png) | [Mailbox](chromium-mailbox-360x600.png) | [Reader](chromium-reader-end-360x600.png) | [Subject](chromium-japanese-subject-360x600.png) |
| Firefox  | [Promotions](firefox-promotions-360x600.png)  | [Mailbox](firefox-mailbox-360x600.png)  | [Reader](firefox-reader-end-360x600.png)  | [Subject](firefox-japanese-subject-360x600.png)  |
| WebKit   | [Promotions](webkit-promotions-360x600.png)   | [Mailbox](webkit-mailbox-360x600.png)   | [Reader](webkit-reader-end-360x600.png)   | [Subject](webkit-japanese-subject-360x600.png)   |

Before-change Chromium images: [Mailbox](before-mailbox-spacing-360x600.png),
[Reader end](before-reader-end-360x600.png). Shared outer gutters remain 8px.
Search, tabs and list formerly added 8px top padding each; they now use 0px,
4px and 0px respectively. The reader's bottom padding falls from 80px to zero,
while its measured toolbar spacer stays. Final measurement in every engine:
spacer=54px, body bottom=526, toolbar top=546, scroller bottom=592. The final line
has 20px clearance above the toolbar; the former duplicate blank area is removed.

An initial WebKit check caught the spacer mid-transition. The implementation now
measures on mount and updates this clearance without animation; the same geometry
assertion then passes, without relaxing its limit or adding blind waits.

Native Chromium additionally passed **8 checks**, including the two supplied
private EMLs through optional environment inputs and the five existing cleanup,
scrolling and label regressions. A classic 10px scrollbar produces equal 18px
effective row/search insets inside the 8px shell; the geometry assertion derives
that compensation from actual scrollbar width. Its raw-message captures remain in ignored
local test output; these retained images contain synthetic mail only. Preview
success is not evidence of native Safari/Firefox extension integration.

See [behavior and source contracts](../../../03-architecture/Promotions-Linked-Tokens-and-Mail-Spacing.md).
