# Reader and verification screenshots

Captured 2026-10-23 from the final build by
`tests/e2e/reader-detection-polish.e2e.ts`.

| Surface                               | Chromium                                            | Firefox                                            | WebKit                                            |
| ------------------------------------- | --------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------- |
| Reader header and Newsletter, 360×600 | [Image](chromium-reader-header-360x600.png)         | [Image](firefox-reader-header-360x600.png)         | [Image](webkit-reader-header-360x600.png)         |
| Two-row verification summary, 360×600 | [Image](chromium-verification-two-rows-360x600.png) | [Image](firefox-verification-two-rows-360x600.png) | [Image](webkit-verification-two-rows-360x600.png) |
| Supplied Reddit email, popup 360×600  | [Image](chromium-reddit-360x600.png)                | [Image](firefox-reddit-360x600.png)                | [Image](webkit-reddit-360x600.png)                |
| Supplied Reddit email, app 1000×600   | [Image](chromium-reddit-1000x600.png)               | [Image](firefox-reddit-1000x600.png)               | [Image](webkit-reddit-1000x600.png)               |

These captures use the production UI/background over isolated preview transport
and demo storage. They are viewport screenshots, not full-message captures. The
wide app capture uses the real split-pane keyboard slider to enlarge the reader.
The final focused preview run passed 21/21 cases, seven per engine. A separate
native Chromium run loaded the extension and passed 5/5 reader/history cases.
WebKit previews do not verify a native Safari extension installation.

The Reddit case reads the user-supplied EML through `MAIL_REDDIT_EML_FILE`; its raw
headers and unsubscribe tokens are not copied here. Its subject/sender/recipient
metadata in the test is replaced with demo values; the received body remains the
supplied template. Images remain blocked, including the avatar background image.
Empty spaces reserved by that template for blocked images are intentional. Its
600px desktop shell adapts to the popup through the preserved sanitized classes
and media rules. The tests assert that the mobile shell fits within 340px.

The newsletter and verification screenshots use synthetic messages. Assertions
also cover zero-other-address tooltip omission, positive other-address counts,
keyboard sender copy, a changing countdown, unknown expiry and the History
entry point. No website brand lookup or successful link destination is proved
by these images alone; domain matching and guarded metadata reads have separate
unit coverage.

See [behavior and source traceability](../../../03-architecture/Reader-Verification-and-Sender-Classification.md).
