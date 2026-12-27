# Store listing names and discovery

Research checked 13 November 2026; the `temp`, `TempMail` and `temp mail` search baselines below were measured 17 November 2026. Limits and store policies can change; check the submission dashboards before release. Character counts below include spaces and punctuation.

| Store                        |               Listing name limit | Source                                                                                                                                             |
| ---------------------------- | -------------------------------: | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chrome Web Store             |                    75 characters | [Chrome extension name](https://developer.chrome.com/docs/extensions/reference/manifest/name)                                                      |
| Microsoft Edge Add-ons       |                    45 characters | [MDN extension name](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/name) (store limits dated February 2024) |
| Firefox Add-ons              |                    45 characters | [MDN extension name](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/name) (store limits dated February 2024) |
| Apple App Store (Safari app) | 30 characters; subtitle up to 30 | [Apple app information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information)                              |

Safari extensions are distributed within apps. Apple's 30-character limit above is for the App Store app name, not a universal WebExtension manifest-name limit. Store review and name availability still apply.

## Name decision

**Official title: Temp Mail, Auto Signup/Login by 1Click** (38 characters). It fits the documented Chrome, Edge and Firefox limits.

**Apple app name: Temp Mail, Auto Signup/Login** (28 characters; Apple's limit is 30). "by 1Click" is dropped on Apple only. Confirm availability before submission.

If a store or the Safari packaging step rejects "/", use "&" instead (40 and 30 characters).

The title was chosen by the owner and implies automatic signup and login, while auto-submit is off by default; the description must say so. Otherwise, avoid claiming automatic login, universal autofill, or OTP security properties without confirming the actual feature. A concise first sentence and screenshots can explain temporary inboxes, signup form autofill and verification more accurately than a crowded title. Do not repeat keywords unnaturally or use competitors' names as keywords.

## Discovery and measurement

The keyword-first name may help people understand the listing and could help relevance, but no title guarantees a top-five result. [Chrome's discovery guidance](https://developer.chrome.com/docs/webstore/discovery/) describes multiple ranking signals, including listing metadata, ratings and usage such as downloads versus uninstalls over time. Fewer than 300 users does not establish why this listing ranks where it does.

Before changing a published listing, record the exact query, store, country, language, date, position and direct listing URL; repeat under comparable conditions after the name change. Track store impressions, listing visits, installs and retention where available. Search results can vary and other changes can confound the comparison; do not treat a single observation as proof. Use relevant screenshots and accurate descriptions, and collect genuine user feedback.

Edge allows optional localized search terms: up to seven terms, 21 words total, and 30 characters per term ([Microsoft publishing guidance](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension)). Relevant candidates include “temporary email”, “disposable email”, “signup autofill” and “verification codes”, subject to the shipped features. Apple searches app name, subtitle and keywords ([Apple](https://developer.apple.com/help/app-store-connect/create-an-app-record/view-and-edit-app-information)); use its metadata fields for accurate complementary terms.

## Baseline: `temp` search visibility (17 November 2026)

One observation of each store's `temp` search, recorded as the "before" half of the comparison
above. Signed-out desktop session; Chrome Web Store, Edge Add-ons and AMO in en-US; Apple's United
States Mac storefront, because Safari extensions ship inside apps and the App Store has no
Safari-extensions category to search. The published listing title was still **1Click: Temp Mail
with Autofill** - the rename discussed above had not been applied. Store results rotate and are
personalised, so this is a baseline, not proof of a ranking rule.

### Chrome Web Store - `https://chromewebstore.google.com/search/temp`

The suggestion dropdown listed 10 products, with no generic query suggestions and no "See all"
row. Submitting the search displayed no total: nine listings, then "Load more". 1Click appeared at
**#5** (it was #4 on a reload of the same query twenty minutes earlier, so record the observed
range rather than a fixed slot), rated 5.0 with **265 users**. Search cards do not show user
counts; the Users column below was read from each listing page.

| #   | Listing (as displayed)                         | Publisher shown   | Rating |   Users |
| --- | ---------------------------------------------- | ----------------- | -----: | ------: |
| 1   | Temp Mail - Disposable Temporary Email         | temp-mail.org     |    4.9 | 300,000 |
| 2   | Signup Tester - Temp Mail & OTP \| FakeSignup  | fakesignup.com    |    5.0 |     102 |
| 3   | Catch Temp Mail                                | catchtempmail.com |    0.0 |     110 |
| 4   | TempMailer - Reusable temp email               | tempmailer.io     |    5.0 |      69 |
| 5   | **1Click: Temp Mail with Autofill**            | -                 |    5.0 |     265 |
| 6   | Temp Mail - Instant Disposable Email Generator | tempmail.cv       |    4.7 |   1,000 |
| 7   | My Temp                                        | -                 |    5.0 |      16 |
| 8   | Temp Mail - Free Disposable Temporary Email    | temp-mail.app     |    0.0 |      62 |
| 9   | Temp Mail - Disposable Temporary Email         | mail.td           |    0.0 |      73 |

### Microsoft Edge Add-ons - `https://microsoftedge.microsoft.com/addons/search/temp`

`48 results for 'temp'`. The dropdown showed 8 entries: three products plus five query repairs
(`tempermonkey`, `tempermongkey`, `tempermonkey插件`, `tempermongkey油猴`, `temp`). All 48 cards
were inspected; **1Click is absent**. Edge cards show reviewer counts only (`(8)`, `(1)`, `(1)`,
`(1)`), never user counts.

| #   | Listing                                   | Publisher         | Rating (count) |
| --- | ----------------------------------------- | ----------------- | -------------: |
| 1   | Temp Mail - Disposable Temporary Email    | kernelpicnic      |        4.2 (8) |
| 2   | Temp Gmail - Free Temporary Gmail Address | Tempi Mail        |              - |
| 3   | Temp Mail - TmpMails                      | TomMcfly          |        5.0 (1) |
| 4   | Temp Mail Generator                       | fylworker         |        2.0 (1) |
| 5   | Temp Mail PW - Temporary Email Generator  | Fca D & P LLC     |        5.0 (1) |
| 6   | TempMailo - Temp Mail                     | Tempmailo.me      |              - |
| 7   | Temp Bmail - Disposable Email             | Philip Hustle Dev |              - |
| 8   | Temp Mail - Temporary Email               | TempMailg         |              - |
| 9   | TempMail.so                               | Samywise LTD      |              - |
| 10  | Temp Mail - Disposable Temporary Email    | WOWLINK LTD       |              - |

A separate `1click` search returns 45 results and is headed by **1ClickVPN Proxy for Edge**, so the
brand word is already taken on that store.

### Firefox Add-ons (AMO) - `https://addons.mozilla.org/en-US/firefox/search/?q=temp`

`3,319 results found for "temp"`, 25 cards per page, so only the first page was read. Dropdown: 10
products, no generic suggestions, no "See all". **1Click is absent**, and
`/en-US/firefox/addon/1click/`, `/1click-temp-mail/` and `/temp-mail-autofill/` all return 404 -
there is no Firefox listing to rank yet, so this is absence of a listing rather than a weak
position.

| #   | Listing                                          | Rating |         Users |
| --- | ------------------------------------------------ | -----: | ------------: |
| 1   | Temp Mail - Disposable Temporary Email           |    4.8 |         7,974 |
| 2   | Temp Mail                                        |    4.5 |           528 |
| 3   | Temp Mail - TempMailEx Quick Access              |      - |            82 |
| 4   | Temp Gmail - Free Temporary Gmail Address        |      - |            63 |
| 5   | Temp Mail - Temporary Mail                       |      5 |            23 |
| 6   | Best Temp Mail - Free Disposable Temporary Email |      - |            80 |
| 7   | Aionda Mail (TrashMail): Disposable Temp Mail    |      - |           834 |
| 8   | Temp Email                                       |      - | not displayed |
| 9   | Open Temp Container                              |      - |            45 |
| 10  | Temp Mail PW - Temporary Email Generator         |      5 |            36 |

### Apple Mac App Store - `https://apps.apple.com/us/mac/search?term=temp`

`12 results`, no total and no pagination; no suggestion dropdown rendered. **1Click is absent**, and a
`1click` search returns unrelated apps (`1Click`, `1Click by STL`, `OneClick...`). Only seven of the
twelve results display a rating count and none displays a user count; most results are unrelated to
mail (weather, timers, translation), which is what a Mac app search for `temp` mostly returns.

| #   | App                            | Subtitle                       |
| --- | ------------------------------ | ------------------------------ |
| 1   | iStatistica                    | Advanced system monitor        |
| 2   | Temp mail Disposable Email     | disposable email addresses app |
| 3   | Weather Dock: Desktop forecast | Menu Bar, Hourly & Alerts      |
| 4   | TempBox - Temp Mail            | Instant email addresses        |
| 5   | Temp Mail : Temporary Mail     | Disposable Temporary Email     |
| 6   | AdGuard Mail & Temp Mail       | Temp email to avoid spam       |
| 7   | Thermo Diem: Feels Like Temp   | Is it warmer than yesterday?   |
| 8   | Time Pencil: Clock Day Planner | Visual Schedule, Time Blocking |
| 9   | Instant Translate-Voice & Chat | Live Speech, Camera & Text     |
| 10  | Metronome Tempo BPM - BA2      | Tap Counter for Beats & Music  |

### What the baseline means for the name decision

- Only Chrome carries the product today: #5 of nine, 265 users. The leaders hold 300,000 users on
  Chrome and 7,974 on AMO - three orders of magnitude - so a title change is not by itself a route
  to the top of either list.
- Edge, AMO and Apple have no listing yet. Their "absent" rows say nothing about the name and must
  not be read as a weak ranking.
- The published title still ends with the old wording, so a post-rename measurement compares the new
  name against these rows, not against the recommendation above.
- `1Click` already leads other listings on Edge (1ClickVPN Proxy) and Apple (1Click, 1Click by STL);
  keeping it as the brand does not make this listing distinguishable by name alone.
- Re-measure with the same query, store, country, language and signed-out state, and record the
  position as a range when reloads disagree.

## Baseline: `TempMail` and `temp mail` search visibility (17 November 2026)

The same signed-out session and conditions as the `temp` baseline above, repeated for the two other ways
people spell the category: the glued token `TempMail` (camel-case, the form most competitor listings
use) and the spaced phrase `temp mail`. The published listing title was still **1Click: Temp Mail with
Autofill**, so every "1Click" row below is the old name. Country and language are unchanged (en-US;
Apple's United States Mac storefront). Results rotate, so positions are observations, not rules.

### Chrome Web Store

**`https://chromewebstore.google.com/search/TempMail`** - the dropdown listed 10 products, with no
generic query suggestions and no "See all" row; 1Click was not among them. The results page shows no
total: ten listings, then "Load more". Three loads produced 39 listings, and **1Click sat at #17**
(page 2), behind sixteen listings - several with 2 to 1,000 users.

| #   | Listing (as displayed)                            | Publisher shown | Rating |   Users |
| --- | ------------------------------------------------- | --------------- | -----: | ------: |
| 1   | Temp Mail - Disposable Temporary Email            | temp-mail.org   |    4.9 | 300,000 |
| 2   | TempMail by Bliink                                | bliink.in       |    5.0 |   1,000 |
| 3   | TempMail.so                                       | tempmail.so     |    5.0 |     110 |
| 4   | TempMail - Temporary Email                        | -               |    0.0 |      16 |
| 5   | ilovemails-Tempmail                               | ilovemails.com  |    0.0 |       9 |
| 6   | Temp Mail - Disposable Temporary Email (Featured) | temp-mail.io    |    4.6 |  10,000 |
| 7   | TempMail Pro                                      | -               |    0.0 |       2 |
| 8   | TempMail — Free Disposable Email                  | tempmail.chat   |    5.0 |      80 |
| 9   | Temp Mail Temporary Email - tempmail.im           | tempmail.im     |    4.3 |   1,000 |
| 10  | Mailwipe TempMail                                 | -               |    5.0 |      19 |

**`https://chromewebstore.google.com/search/temp%20mail`** - dropdown: 10 products, no generic
suggestions, no "See all"; 1Click was not among them either. The results page again shows no total:
nine listings, then "Load more". **1Click was #2** here and stayed #2 on a reload, rated 5.0 with
**265 users**.

| #   | Listing (as displayed)                                  | Publisher shown   | Rating |   Users |
| --- | ------------------------------------------------------- | ----------------- | -----: | ------: |
| 1   | Temp Mail - Disposable Temporary Email                  | temp-mail.org     |    4.9 | 300,000 |
| 2   | **1Click: Temp Mail with Autofill**                     | -                 |    5.0 |     265 |
| 3   | Temp Mail - Disposable Temporary Email (Featured)       | temp-mail.io      |    4.6 |  10,000 |
| 4   | Temp Mail: Disposable Email Autofill                    | tempmail.ai       |    0.0 |      27 |
| 5   | Temp Mail by Boomlify                                   | boomlify.com      |    4.6 |     813 |
| 6   | Temp Mail - Free Disposable Temporary Email             | temp-mail.app     |    0.0 |      62 |
| 7   | Catch Temp Mail                                         | catchtempmail.com |    0.0 |     110 |
| 8   | Temp Mail - Priyo Mail                                  | priyo.email       |    5.0 |     174 |
| 9   | Temp Mail Ninja - Disposable Temporary Email (Featured) | tempmailninja.pw  |    5.0 |     253 |

### Microsoft Edge Add-ons

**`https://microsoftedge.microsoft.com/addons/search/TempMail`** - `45 results for 'TempMail'`. The
dropdown showed a single entry, the #1 product, and no query repairs. All 45 cards were loaded and
inspected; **1Click is absent**. Edge cards show reviewer counts only, never user counts.

| #   | Listing                                  | Publisher         | Rating (count) |
| --- | ---------------------------------------- | ----------------- | -------------: |
| 1   | Temp Mail - Disposable Temporary Email   | kernelpicnic      |        4.2 (8) |
| 2   | Temp Mail - Disposable Temporary Email   | Tempi Mail        |              - |
| 3   | Temp Mail - TmpMails                     | TomMcfly          |        5.0 (1) |
| 4   | Temp Mail PW - Temporary Email Generator | Fca D & P LLC     |        5.0 (1) |
| 5   | TempMailo - Temp Mail                    | Tempmailo.me      |              - |
| 6   | Temp Mail - Temporary Email              | TempMailg         |              - |
| 7   | Temp Mail Generator                      | fylworker         |        2.0 (1) |
| 8   | Temp Mail - Disposable Temporary Email   | WOWLINK LTD       |              - |
| 9   | Temp Bmail — Disposable Email            | Philip Hustle Dev |              - |
| 10  | TempMail.so                              | Samywise LTD      |              - |

**`https://microsoftedge.microsoft.com/addons/search/temp%20mail`** - `44 results for 'temp mail'`.
The dropdown showed four entries: one product plus three query suggestions (`temp mail`,
`temp mail free`, `temp mail disposable temporary email`). All 44 cards were loaded and inspected;
**1Click is absent**. The first ten are the same listings as the glued query, except that positions 6
and 7 swap (`Temp Mail Generator` sixth, `Temp Mail - Temporary Email` seventh).

### Firefox Add-ons (AMO)

**`https://addons.mozilla.org/en-US/firefox/search/?q=TempMail`** - `1,121 results found for
"TempMail"`, 25 cards per page, so only the first page was read. The dropdown listed 10 products in a
different order from the result list (products only, no generic suggestions). **1Click is absent**,
because there is no Firefox listing at all: `/en-US/firefox/addon/1click/`,
`/1click-temp-mail/`, `/1click-temp-mail-autofill/` and `/temp-mail-autofill/` all return 404.

| #   | Listing                                       | Author       | Rating |  Users |
| --- | --------------------------------------------- | ------------ | -----: | -----: |
| 1   | Tempmail                                      | SandVPN      |      - |     42 |
| 2   | Temp Mail - Disposable Temporary Email        | Privatix     |    4.8 |  7,974 |
| 3   | Webmail Ad Blocker (Recommended)              | Jason Savard |    4.4 | 27,962 |
| 4   | Checker Plus for Gmail™ (Recommended)         | Jason Savard |    4.3 | 36,677 |
| 5   | Temp Mail                                     | Temp Mail    |    4.5 |    528 |
| 6   | Temp Mail - TempMailEx Quick Access Addon     | Eureka Tech  |      5 |     82 |
| 7   | Aionda Mail (TrashMail): Disposable Temp Mail | Aionda GmbH  |    3.7 |    834 |
| 8   | Temporary Email - EmailOnDeck                 | EOD          |      5 |    567 |
| 9   | Briskine: Email templates for Gmail           | Briskine     |    4.8 |    614 |
| 10  | NEW! Tempmail.io - Disposable Temporary Email | Tempmail.io  |      5 |     10 |

**`https://addons.mozilla.org/en-US/firefox/search/?q=temp%20mail`** - `141 results found for
"temp mail"`, first page only. The dropdown again listed 10 products, no generic suggestions. **1Click
is absent**. The first page is the closest match to the product's category so far: eight of the ten
listings are temp-mail extensions.

| #   | Listing                                          | Author        | Rating | Users |
| --- | ------------------------------------------------ | ------------- | -----: | ----: |
| 1   | Temp Mail                                        | Temp Mail     |    4.5 |   528 |
| 2   | Temp Mail - Disposable Temporary Email           | Privatix      |    4.8 | 7,974 |
| 3   | Temp Mail - TempMailEx Quick Access Addon        | Eureka Tech   |      5 |    82 |
| 4   | Temp Mail - Temporary Mail                       | Priyo Mail    |      5 |    23 |
| 5   | Best Temp Mail - Free Disposable Temporary Email | BumbleBee     |      5 |    80 |
| 6   | Aionda Mail (TrashMail): Disposable Temp Mail    | Aionda GmbH   |    3.7 |   834 |
| 7   | Temp Mail PW - Temporary Email Generator         | Fca D & P LLC |      5 |    36 |
| 8   | Temp Email                                       | AdzDeveloper  |      - |    18 |
| 9   | Temp Mail - Disposable Temporary Email           | Deorg         |      - |    50 |
| 10  | Temp Gmail - Free Temporary Gmail Address        | Tempi Mail    |      - |    63 |

### Apple Mac App Store

**`https://apps.apple.com/us/mac/search?term=TempMail`** - twelve results under a "Results for
“TempMail”" header, with no total line, no pagination and no suggestion dropdown. **1Click is absent**.
There are still no user counts on the storefront; the number after each subtitle is a rating count, and
only some results show one.

| #   | App                          | Subtitle                       | Rating count |
| --- | ---------------------------- | ------------------------------ | -----------: |
| 1   | Temp mail Disposable Email   | disposable email addresses app |           59 |
| 2   | Temp Mail : Temporary Mail   | Disposable Temporary Email     |            - |
| 3   | AdGuard Mail & Temp Mail     | Temp email to avoid spam       |          148 |
| 4   | TempBox - Temp Mail          | Instant email addresses        |            7 |
| 5   | Mailbird - The Email App     | One Inbox. Zero Compromise.    |            7 |
| 6   | CapCut: Photo & Video Editor | Video maker with music         |         1.1M |
| 7   | Dove by Canary Mail          | Calm AI email for your inbox   |           27 |
| 8   | ChatInbox: Email by Sender   | Mail inbox organized by people |           36 |
| 9   | Boogie Mail                  | JMAP mail, calendar & contacts |            2 |
| 10  | Aionda Mail                  | Email, chat and calendar       |           25 |

**`https://apps.apple.com/us/mac/search?term=temp%20mail`** - twelve results under "Results for
“temp mail”", again with no total, no pagination and no dropdown. **1Click is absent**. The spaced
query returns a different, mostly mail-related set: the three temp-mail apps move to the top and the
rest are general mail clients.

| #   | App                            | Subtitle                       | Rating count |
| --- | ------------------------------ | ------------------------------ | -----------: |
| 1   | Temp Mail : Temporary Mail     | Disposable Temporary Email     |            - |
| 2   | TempBox - Temp Mail            | Instant email addresses        |            7 |
| 3   | Temp mail Disposable Email     | disposable email addresses app |           59 |
| 4   | AdGuard Mail & Temp Mail       | Temp email to avoid spam       |          148 |
| 5   | Patriot Mail                   | All your email in one inbox    |            - |
| 6   | Tiho Mail                      | Mail that respects you         |            - |
| 7   | Template Mail                  | Reusable Emails, Sent in Taps  |            1 |
| 8   | Lumen Mail: AI Email           | Private IMAP Inbox Secretary   |            - |
| 9   | Webmail App: IMAP Email Client | POP3, Exchange & Unified Inbox |          753 |
| 10  | Mailbird - The Email App       | One Inbox. Zero Compromise.    |            7 |

### What the two extra queries mean for the name decision

- **The spaced phrase is the one that ranks.** On Chrome, `temp mail` puts the listing at #2 of nine,
  and `temp` at #5; the glued `TempMail` drops it to #17 of 39. Same product, same day, same title:
  the difference is exact-phrase relevance to the query, not listing quality. A rename that keeps the
  words `Temp Mail` adjacent inherits the #2 slot; a glued `TempMail` token or an unrelated brand word
  does not.
- **Matching is substring-based, not spelling-based.** Every store returns "Temp Mail" listings for
  `TempMail` and vice versa, and the leaderboards are nearly identical - so users typing either form
  reach the same set of competitors, and the twenty-odd listings above all use one of the two forms.
  The category phrase is table stakes; the title's remaining value is distinguishing this listing from
  names that already read almost the same.
- **`Temp Mail & Autofill Form by 1Click` contains the winning phrase.** The recommendation above already keeps
  `Temp Mail` adjacent, which is what this baseline rewards. Adding `TempMail` as well (for example in
  the description or a keyword field) would only buy coverage of a query form where the product ranks
  worst today and where the top ten are dominated by focused competitors - not a reason to change the
  title.
- **Edge, AMO and Apple again show only absence.** Nothing of this product exists on those stores, so
  their rows say nothing about the name. The `1click` brand collisions reported in the `temp` baseline
  stand.
- These remain single observations under one session. Re-measure all four queries with the same
  store, country, language and signed-out state after the rename, and compare like with like.

## Existing repository sources

- `README.md` links the store listings, describes release status, and covers privacy disclosures and Safari packaging; `docs-site/content/installation.md` also lists stores. Links and statuses should be independently verified before release.
- `docs/RELEASE_PLAN.md` covers store submission; `docs/changes/v3.0.0-beta-106/freebuff.md` records the Firefox and Edge listing generator.
- The measurement protocol and these baselines are the reference for the pre/post-rename comparison described above; keep new observations in the same section, dated, rather than in a separate file.
- `actionTitle.tempMailAndAutofill` supplies the localized display name in all eight extension locales. `bun run generate-locale-messages` updates the manifest dictionaries and Chrome listing metadata in `store-listing/`.
- `bun run generate-store-listings` updates the localized Firefox, Edge, and Safari metadata in the corresponding `store-listing/` subdirectories. Safari uses the 1Click brand for the App Store name and translates the subtitle, description, and keywords for App Store Connect. `bun run check-locale-messages` verifies both sets of generated metadata.
- Store dashboard entries and store-specific artwork are managed separately from the generated text. The generator reports screenshot size requirements for Firefox and Edge.
