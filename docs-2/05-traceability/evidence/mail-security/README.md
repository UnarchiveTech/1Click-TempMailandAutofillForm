# Mail rendering and coupon evidence

Captured 2026-10-23 by `tests/e2e/mail-coupon-rendering.e2e.ts` from the current
built UI. The evidence rerun passed both cases in all three engines (6/6).

These are preview transports running the built UI and background logic with
isolated demo storage. Chromium's separate installed-extension run also passed
the two mail cases, two links/access cases and two WebMCP cases (6/6). WebKit
screenshots do **not** establish native Safari extension installation or permissions.

The voucher and Berlin cases use the two EML files supplied for this review through
`MAIL_REVIEW_EML_FILES`. Sender and recipient metadata are replaced with example
addresses. The original EML files, transport headers and unsubscribe tokens are
not copied here. The two-coupon case is a synthetic layout fixture.

## Screenshot matrix

| Surface                    | Chromium                                       | Firefox                                       | WebKit                                       |
| -------------------------- | ---------------------------------------------- | --------------------------------------------- | -------------------------------------------- |
| Voucher, popup 360×600     | [Image](chromium-voucher-360x600.png)          | [Image](firefox-voucher-360x600.png)          | [Image](webkit-voucher-360x600.png)          |
| Voucher, app 1000×700      | [Image](chromium-voucher-app-1000x700.png)     | [Image](firefox-voucher-app-1000x700.png)     | [Image](webkit-voucher-app-1000x700.png)     |
| Berlin, popup 360×600      | [Image](chromium-berlin-360x600.png)           | [Image](firefox-berlin-360x600.png)           | [Image](webkit-berlin-360x600.png)           |
| Berlin, app 1000×700       | [Image](chromium-berlin-app-1000x700.png)      | [Image](firefox-berlin-app-1000x700.png)      | [Image](webkit-berlin-app-1000x700.png)      |
| Two coupons, popup 360×600 | [Image](chromium-centred-coupons-360x600.png)  | [Image](firefox-centred-coupons-360x600.png)  | [Image](webkit-centred-coupons-360x600.png)  |
| Two coupons, app 1000×600  | [Image](chromium-centred-coupons-1000x600.png) | [Image](firefox-centred-coupons-1000x600.png) | [Image](webkit-centred-coupons-1000x600.png) |

Each image captures the viewport, not the full scrollable message. Wide captures
use the real split-pane keyboard slider's Home action to give the reader more
space. The focused divider outline is therefore expected. Images remain blocked.
The Berlin email's wide sender-authored table still scrolls horizontally in the
popup; its leading edge remains accessible. Its euro-price assertion examines
the decoded message text, including content below the screenshot's visible area.

The tests assert one voucher badge (`WELCOME10`), no Berlin coupon badge, two
independent synthetic coupon badges, and table-centre geometry within 2px while
the cell's text alignment remains left. The screenshots supplement those
assertions; they do not prove detection for every merchant or every MIME format.

See [behavior and security specification](../../../03-architecture/Mail-MIME-Coupons-and-Scoped-Access.md).
