# About and help surfaces

Status: **IMPLEMENTED from active source**; environment-dependent requests and rendered fit remain unverified in this documentation run. Screen SCR-024; FEAT-031/032/034. Evidence: `src/ui/views/AboutView.svelte`, configuration constants and shared ModalDialog/ButtonGroup/Avatar/Badge. See [tour/help contracts](Verification-Panel-and-Tour.md).

## ABOUT-001 — Information and actions

One vertically scrolling page. Hero has centered localized About title, version badge (`v` + supplied version), installation-type badge once resolved, and localized description. Hero vertical padding20px/gap16px. Centered action groups max520px with8px stack spacing:

1. Replay tour (primary outline; disabled without callback), demo link.
2. Website and documentation links.
3. Browser store link or disabled button, Source code button.
4. Diagnostics callback (disabled without callback), Report issue link.
5. Optional keyboard-shortcuts tonal action below divider when callback exists.

External links use target blank and noopener noreferrer, shared action layout and outlined roles. Source opens a small ModalDialog: GitHub link followed by disabled GitLab/Codeberg/Gitee coming-soon rows. These are not implemented mirrors. Contextual ghost Back FAB calls onBack, default no-op. After actions: FAQ, contributors, centered made-by note. Exact text is in [locale trees](copy/en.json); URLs/defaults are in [constants](../03-architecture/Constant-Catalog.json).

## ABOUT-002 — Installation and store identity

Installation type starts null, hiding its badge. First try callback-style global chrome.management.getSelf, then Promise-style browser.management.getSelf. Map development/normal/sideload/admin to localized labels; unknown nonempty value displays raw; missing becomes localized Other. Synchronous throws fall through. This is capability detection, not browser-brand proof. First callback-style attempt has no explicit timeout if its callback never runs.

Store selection tests userAgent in order: Edg→Edge, Firefox→Firefox, Safari without Chrome/Chromium→Safari, otherwise Chrome. Only Chrome has active URL `https://chromewebstore.google.com/detail/1click-temp-mail-with-aut/oilafkncmnboohnekbnokkifjbnjeecn`; other three render disabled. Unrecognized Chromium forks follow Chrome. This heuristic is separate from diagnostics browser/version detection.

## ABOUT-003 — FAQ state and measured columns

IDs in order: otp, autofill, export, privacy, renew, tour, autofillHelp, identityRouting, loginExport. Initial open item otp, expand-all false. Ordinary activation toggles one item. Activating an item during expand-all exits that mode and leaves only that item open. Turning Expand all off closes all; on displays all.

Grid starts one column but invisible until successful measurement. Hidden offscreen probe mirrors question chrome. Measure all localized questions at natural single-line width, round up, then try columns from item count down to1. With C columns, width W and computed gap, track=(W−gap×(C−1))/C; question space=track−2px border. Every question must fit within0.5px tolerance. Gap fallback8px. There is **no hard three-column cap** despite older comments.

Recompute after tick on ResizeObserver, font readiness and locale/question change; coalesce animation frames; clean up frame/observer. Probe font12px/16px, weight600, padding12px inline/10px block, gap8px, chevron14px. Labels are single-line, minimum max-content, no ellipsis. If one question exceeds the viewport, algorithm still falls back1column; unlimited narrow fit is not established. Answers use12px inline/bottom padding,8px top,14px text and justified paragraphs. Slide180ms cubicOut; reduced motion makes duration0. aria-expanded follows state.

## ABOUT-004 — Contributors network/cache

Immediate fallback public handles: tejas-mate, enzo-davico, no remote avatars. Cache `githubContributorsCache_v1` = {at,list,etag?,lastModified?}; nonempty list younger than7days displays immediately. Always revalidate at GET `https://api.github.com/repos/<owner>/<repo>/contributors?per_page=12`, deriving repository path from configured GitHub URL. Headers Accept application/vnd.github+json, plus cached If-None-Match/If-Modified-Since.

Up to3attempts. Retry wait attempt×1000ms unless prior403/429 has Retry-After parsed as numeric seconds.304returns nonempty cached list regardless of display-age check;304without list retries. Non-OK, empty/nonarray data and network/parse failures retry. Success maps login/html_url/avatar_url/contributions and best-effort stores timestamp/validators. Final failure replaces even a previously displayed cache with built-in fallback.304does not refresh at.

Contributor link has20px circular image or letter avatar and truncated handle max8rem. Image failure marks its login in an instance-local set and falls back. GitHub fetch/images are direct paths, separate from guarded provider/favicons. Browser permissions/CORS and endpoint availability determine results; no request was sent by this documentation task.

## Acceptance

| ID           | Preconditions / steps                            | Expected current behavior                                               |
| ------------ | ------------------------------------------------ | ----------------------------------------------------------------------- |
| AC-ABOUT-001 | Missing optional callbacks                       | Tour/Diagnostics disabled; shortcut group absent; source dialog remains |
| AC-ABOUT-002 | Edge/Firefox/Safari/Chrome UAs                   | Matching store label; only Chrome href                                  |
| AC-ABOUT-003 | Expand all then activate one question            | Only chosen question open                                               |
| AC-ABOUT-004 | Resize/switch locale after fonts settle          | Highest fitting count measured across all questions                     |
| AC-ABOUT-005 | Cache and HTTP304                                | Cached list returned; at unchanged                                      |
| AC-ABOUT-006 | Fresh cache then all attempts fail; avatar fails | Built-in contributor fallback; local letter-image fallback              |

These are derived acceptance checks, not freshly executed tests.
