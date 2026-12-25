# Mailbox/sidebar UI evidence

All captures use synthetic test data. Chromium captures come from the installed
test extension; Firefox/WebKit captures use the matching production UI bundles
with simulated browser APIs. Each narrow image is 360×600; sidebar images are
1440×900. These are viewport captures, not tall full-page screenshots.

- [Mailbox idle](mailbox-idle.png): brand/time first, original subject below.
- [Mailbox hover](mailbox-hover.png): lower star lane and unchanged brand width.
- [Expanded sidebar](sidebar-expanded.png): bottom utility dividers, compact preferences and bottom collapse.
- [Collapsed sidebar](sidebar-collapsed-languages.png): flag above theme, locally rendered options in a right-opening menu.
- [Shortcut help initial focus](shortcuts-initial-focus.png): close button has no automatic focus; the card owns initial static focus, with interactive Tab focus preserved.
- [Shortcut settings](shortcuts-settings.png): no duplicate inner title/subtitle, command grid retained.
- [German onboarding](onboarding-providers-de.png): shared two-button fitting with complete labels.
- [Arabic Firefox onboarding](onboarding-providers-ar-firefox.png).
- [Arabic WebKit onboarding](onboarding-providers-ar-webkit.png).

[Validation](validation.json) records all unit/audit/build results and browser
lane counts. [Preservation](preservation.json) compares the pre-task working
tree snapshot; no staging, branch changes, commits or destructive restores were
performed. Its file list reflects this task's changes, not a clean starting tree.
