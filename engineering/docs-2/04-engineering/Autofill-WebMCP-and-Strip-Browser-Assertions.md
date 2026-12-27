# Autofill, WebMCP and strip browser assertion contracts

**IMPLEMENTED, source-reviewed:** complete `tests/e2e/autofill.e2e.ts` (1,005 lines), `webmcp.e2e.ts` (267), `nav-indicators.e2e.ts` (161), and `strip-dock.e2e.ts` (183). These contain **18 declaration sites /23 expanded cases per single project**: autofill13/14, WebMCP2/2, indicators1/3, strip2/4. Existing [browser transport](Browser-Preview-Transport-and-Assertions.md) defines native versus simulated lanes. No browser, signup, tool invocation, screenshot, clipboard, test or network operation was performed during this review.

## CONTENTASSERT-001 — Closed-root controls and trusted input

Native helper enables CDP DOM, requests the complete pierced tree, recursively traverses children/shadow roots/content documents/template content/pseudos/distributed nodes, then resolves BUTTON nodes and reads text/title/class/display/rect. Detached-node failures are skipped. It does not filter by a particular extension host. Preview delegates to the previously reviewed attachShadow-retention probe. Both consider a positive rectangle visible; that alone does not prove opacity, enabled state, clipping or hit testing.

Polling waits for a predicate over enumerated buttons; the first matching button is selected. Click resolves and scrolls the node, rereads geometry and performs a real Playwright mouse click at its center. This avoids synthetic `.click()` for guarded injected controls, but no elementFromPoint/ownership check independently proves the selected center is unobscured. Successful downstream assertions would provide additional evidence **if the test were run**. English title/text predicates assume the seeded locale/labels; broad counts can include unrelated matching page controls.

## CONTENTASSERT-002 — Offline signup and confirmation journey

The longest case replaces the demo page with a local routed signup form and unrelated button, plus a pending-email route. It asserts no initial permission for a separate confirmation origin. Through injected Autofill All/review Fill form, it obtains a stored signup attempt. Unrelated click and synthetic submit must leave pending_submit. Reload resumes toolbar; manual values and invalid native email validity prevent trusted submit from advancing. A second stored record is inserted to ensure the tracked account, not merely a newer record, changes.

Trusted Create account leads to the routed “account created/check email” page: signupStatus becomes verified while emailVerificationStatus remains pending. A subsequent waiting-only page retains pending. A fresh seeded mail supplies an exact magic-link URL. The extension's openSignupVerificationLink handler opens its routed confirmation page; explicit confirmation text leads to emailStatus confirmed and a truthy verificationNotifiedAt. The unrelated record stays unverified/pending_submit. A screenshot is attached if executed.

No real registration server, inbox delivery, provider polling, CAPTCHA, disposable-mail rejection or OS notification is involved. The timestamp asserts bookkeeping, not visible notification delivery. Exactly one fixture account is tracked; ambiguity/race/security cases have separate unit contracts.

Two lane assumptions are not uniform: the inserted “same-site” competing record hardcodes **api.guerrillamail.com**, while preview's demo page is localhost; the username-recovery lookup later also hardcodes that domain. Also, the first case reloads its custom routed page without explicit preview content.js reinjection, unlike several later cases; the preview transport itself does not promise native manifest reinjection on every reload. These are source-confirmed assumptions, with actual mirror outcomes **UNVERIFIED**, not grounds to claim every browser passed the journey.

## CONTENTASSERT-003 — Readiness, login and progressive geometry

Open-shadow case routes a form inside an open root, reloads and explicitly reinjects in preview. It polls for at least two visible field controls and requires elapsed time less than **1,500 ms** (poll timeout6,500 ms, intervals25/50/100). The timer starts before reload and final timing can include attachment overhead. It does not fill those shadow fields or prove every nested/cross-origin/closed-root layout.

Saved-login case seeds matching domain/email/password and disables dry-run/human timing/auto submit. It finds the Re-use identity toolbar, clicks, requires exact email/password and no submit marker. Fill time is attached but has **no performance ceiling** assertion. This does not perform authentication or independently verify every destination-domain guard.

Two mutation-readiness cases route an initially empty login form. They wait for content ping and page performance clock>1,800 ms, deliberately past startup retry; reveal case first inserts hidden fields, explicitly asks checkFormDetected, then waits>2,200 ms. Bringing page front and confirming no extension autofill button, they insert or reveal email/password and require at least two field controls within1,500 ms plus visible shell autofill control. These are two finite transitions, not a universal latency budget. Native/preview injection, process scheduling and manual scan in the reveal preparation affect scope.

Progressive email case recreates a combined phone/email username input with hidden/disabled decoys and a Continue button. Review must have exactly one Correct field row; fill writes the demo email and reveals Reset. Continue is tested with a trial click; exactly one fill-all toolbar must not intersect its rectangle. Inserting a validation paragraph without scroll/resize must reposition toolbar below the submit button; another no-overlap/trial check follows. Screenshot is evidence output, not a pixel-diff assertion. The fixture prevents actual submit and does not prove Canva's live DOM/server behavior.

## CONTENTASSERT-004 — Recovery, review and per-field cases

Username-recovery case adds a username/error field to the demo and waits for its field control within the field rectangle. Full fill generates username/password and stores an unverified login with ID. It then installs min6/max16/lowercase-digit pattern and “already taken” error, serializes current form values/options into a routed reload, and expects no automatic replacement before user clicks Generate another. Replacement must differ, match the pattern, keep login ID/password and preserve email/password/confirmation/first name. Input replacement plus format error offers only Edit username, which focuses the field; a manual edit/blur updates the same saved login without verification. A trusted submit plus **test-inserted** account-success status marks it verified. This does not create a real account or establish every server error phrase.

Seven shorter cases assert: toolbar text/visibility and at least two field icons; full review-confirm fill with exact demo email, equal nonempty passwords at least8 characters, nonempty names/phone/country and OTP/Reset controls; Cancel leaves email/password empty and removes Fill form; Cancel during correction removes two-pixel outline and leaves fields empty; Choose identity opens picker/Create new identity without filling; first field-icon menu selects active address; Generate New Email fills a distinct `@example.com` demo address. The “every field” title is bounded to the explicitly queried fields. Reset is observed, **not clicked**, and OTP chip is observed, **not used** in these cases. First field icon is assumed to belong to email by fixture DOM order. Generated address is a demo result, not a provider acceptance test.

## CONTENTASSERT-005 — Experimental WebMCP browser suite

The suite extends the shared fixture with Chromium experimental/WebMCP flags rather than launching an entirely separate implementation itself. It seeds demo data plus localhost opt-in, opens the demo signup and manually injects bridge in preview. Feature availability checks document **or navigator** modelContext, but getToolNames/callTool/execution probing use document.modelContext only. A navigator-only surface can therefore pass the first presence check without working in those later helpers.

Absent support normally skips with a reason; **WEBMCP_REQUIRE_SUPPORT=1** changes that to a hard error. Registration polls15 seconds then requires exactly nine names: get_active_email, create_temp_email, get_latest_emails, get_latest_otp, get_otp_from, search_emails, list_addresses, get_email and burn_inbox. The second body feature-detects execution and can independently skip/fail; it actually invokes **only three read tools**: active address, latest OTP and exact seeded message, checking selected expected values.

callTool prefers modelContext.executeTool(descriptor,args), then descriptor.execute(args), contrary to the helper comment describing the opposite preference. String results are JSON-parsed or wrapped as raw; missing surfaces/tools become raw diagnostic objects. Registration of nine tools is not execution of nine tools, even in required-support mode. No create/burn gesture token, list-address privacy scope, cross-site inbox refusal, schema error, hostile page message or real mail provider operation is exercised by these two bodies. Version/flag prose is source commentary, not an online compatibility fact freshly verified here.

## CONTENTASSERT-006 — Indicator and strip geometry

Indicator body expands for en/ar/th, loops dot/count, seeds100 unread rows, requires indicator center within **0.6 px** of SVG right/top corner with actual overlap and SVG width≥15. Count-to-label font ratio is approximately **0.8 to two decimal places**, count height<label font, and text99+. It moves mailbox into More and checks corner/menu placement, then automatic-fit count and wide sidebar at1000×800 in expanded/collapsed modes. Sidebar only asserts badge font smaller than button font, not ratio0.8. Screenshots are taken if run; no independent reference-image comparison. It tests selected modes/three languages/seeded100, not every count/theme/custom order.

Strip body expands for popup/sidepanel/app (360×640 or1100×800). Three OTPs seed newest selection, one category has no redundant tablist, copy text/icon/copy aria-label with unchanged width; previous disabled, next shows earlier code, arrow SVG20 px and history2/3. New arrival keeps chosen code while position becomes3/4. History selection, collapse/expand, filter category, Home navigation, hover-stable height, width≤client+1, collapsed-category opening and collapsed persistence across new arrivals/reload are asserted. Copy status is asserted, not an independent OS clipboard readback. No automatic expiry-setting sweep or all grouping modes.

Additional Arabic case seeds themeMode dark, RTL, hour-old OTP and fresh magic link. It asserts dir=rtl, magic action visible, next reaches OTP with expired status, then screenshots. It does **not** assert actual resolved dark theme pixels or activate the magic link. These strip tests inspect current code/history/state, not all selection-strip or drag-drop behavior elsewhere.

## CONTENTASSERT-007 — Acceptance

| Test ID              | Requirement       | Preconditions and steps                      | Expected result and boundary                                                             |
| -------------------- | ----------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------- |
| AC-CONTENTASSERT-001 | CONTENTASSERT-001 | Enumerate native/preview closed-root buttons | Finite tree traversal and rect-only visibility; no host/occlusion proof alone            |
| AC-CONTENTASSERT-002 | CONTENTASSERT-001 | Scroll/read rect/real mouse click            | Trusted-input route, downstream assertions separate from hit-target ownership            |
| AC-CONTENTASSERT-003 | CONTENTASSERT-002 | Unrelated/synthetic/invalid/trusted submit   | Exact attempt progression; fixture routes not real account creation                      |
| AC-CONTENTASSERT-004 | CONTENTASSERT-002 | Pending→confirmation page and exact mail URL | Signup versus email status and unrelated-row preservation; timestamp not OS notification |
| AC-CONTENTASSERT-005 | CONTENTASSERT-002 | Run native and preview origins/reload        | Hardcoded domain and missing explicit first-case reinjection remain qualified            |
| AC-CONTENTASSERT-006 | CONTENTASSERT-003 | Open-shadow/insert/reveal detection          | Actual1,500 ms fixtures/timer boundaries, not every site latency guarantee               |
| AC-CONTENTASSERT-007 | CONTENTASSERT-003 | Saved login fill                             | Exact values/no-submit marker; timing attached without threshold                         |
| AC-CONTENTASSERT-008 | CONTENTASSERT-003 | Combined input and inserted validation row   | One review row, no intersection/trial Continue before/after geometry change              |
| AC-CONTENTASSERT-009 | CONTENTASSERT-004 | Taken username/reload/generate/manual edit   | Same login/other fields preserved; fake success marks exact record                       |
| AC-CONTENTASSERT-010 | CONTENTASSERT-004 | Review Cancel/correction/picker              | No writes to queried fields; outline cleanup; picker presence                            |
| AC-CONTENTASSERT-011 | CONTENTASSERT-004 | Full-fill/OTP/Reset/menu/generation cases    | Named fields/control presence; Reset/OTP not executed here; demo address only            |
| AC-CONTENTASSERT-012 | CONTENTASSERT-005 | Absent versus required WebMCP support        | Explicit skip or hard failure, not pass-as-coverage                                      |
| AC-CONTENTASSERT-013 | CONTENTASSERT-005 | Nine registrations versus three tool calls   | Actual execution scope and executeTool-first order explicit                              |
| AC-CONTENTASSERT-014 | CONTENTASSERT-005 | Navigator-only model context                 | Availability predicate differs from document-only execution helpers                      |
| AC-CONTENTASSERT-015 | CONTENTASSERT-006 | Indicator corner/fonts/100 unread            | Exact tolerances/modes and sidebar's weaker font condition                               |
| AC-CONTENTASSERT-016 | CONTENTASSERT-006 | Strip history/new arrival/collapse/filter    | Preserve chosen item and collapse state; hover/width geometry finite                     |
| AC-CONTENTASSERT-017 | CONTENTASSERT-006 | Dark RTL/expired/magic fixture               | RTL/expired/action visibility, not dark pixel or magic navigation proof                  |
| AC-CONTENTASSERT-018 | CONTENTASSERT-007 | Evidence accounting                          | Four complete files18 sites23 expanded cases; no test/browser/screenshot executed        |
