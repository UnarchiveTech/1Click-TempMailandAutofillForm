# Browser parity checklist

What each browser gets on the real, installed extension. Engine previews are excluded
because they simulate the extension API.

Status on 2026-12-27. "Yes" means an automated check exists, not that it passed today.
"Partial" means only part of the behaviour is checked. "No" means nothing checks it.

| Behaviour | Chrome (Playwright) | Firefox (Selenium) | Safari |
|---|---|---|---|
| Install and content script injection | Yes | Yes | No |
| Popup, full page, side panel open | Yes | Yes | No |
| Autofill by keyboard shortcut | To confirm | Yes | No |
| Autofill by on-page button | Yes | Yes, failing locally | No |
| Permission grant and refusal | To confirm | No | No |
| Background wake-up after suspension | To confirm | No | No |
| New mail arrives and notifies | Partial (ExtKitJS: code filled, no notification) | Partial (ExtKitJS: code filled, no notification) | No |
| Remote pictures in mail stay private | Yes (ExtKitJS) | Yes (ExtKitJS) | No |
| Backup export and import | Yes | No | No |
| Automation rules | Yes | Partial (rule preview only) | No |
| The other shared scenarios in `tests/e2e` | Yes | No | No |

## Known gaps

- **Firefox:** `autofill-control` times out locally (Autofill All does not fill the form).
  Cause unknown.
- **Safari:** no automated test of the real extension. `tests/e2e-webkit` checks the
  WebKit engine only. `safaridriver` could load the extension in a manual trial, but
  website access was not granted, so autofill was not exercised.

## Order of work

1. Explain and fix the Firefox autofill failure.
2. Fill in every "To confirm" for Chrome.
3. Add the missing Firefox checks: permissions, wake-up, new mail, backup.
4. Try to automate Safari with website access granted. Until that works, run this list
   by hand in Safari before each release and record the result in the change note.
