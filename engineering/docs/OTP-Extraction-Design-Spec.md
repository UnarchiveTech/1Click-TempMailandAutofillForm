# OTP Extraction Design Specification

**Version:** 1.5 — review draft; extreme-condition resource profile, browser stress gates, and footer/translation hypotheses added  
**Prepared:** 25 October 2026  
**Deliverable:** Design and regression specification only; no implementation changes.  
**Source conversation:** [Offline language detection](chatgpt-conversation://6addb3a1-4294-83e8-8757-9546a39ba52e)

**Review map:** [Confirmed constraints](#2-confirmed-constraints-and-scope) · [Reported current behavior](#4-current-extractotp--assessotpevidence-behavior) · [Known defects](#46-known-false-positives-and-ambiguities) · [Architecture](#5-proposed-architecture-and-independent-modes) · [Unicode and formats](#6-unicode-digits-and-otp-format-policy) · [Languages](#7-adaptive-language-strategy) · [Resources](#11-performance-resource-and-bundle-limits) · [286 regression/stress rows](#12-regression-strategy-and-matrix) · [Open decisions](#13-unresolved-decisions-register) · [Libraries and browser features](#15-libraries-datasets-and-browser-extension-features) · [Safari/Firefox and JS/TS portability](#16-cross-browser-javascripttypescript-design-and-library-porting) · [Extreme-condition limits](#18-extreme-condition-handling-exact-resource-profile-and-release-gates) · [Footer/copyright/translation ideas](#19-footer-position-copyright-and-browser-translation-hypotheses)

**Dependency decision:** [Section 17](#17-exact-dependency-and-dataset-decision--25-october-2026) selects specific packages and source snapshots, with measured byte sizes and a complete inventory of 252 country/address-service identifiers. Country accounting is exhaustive within that inventory. Complete assignment-level postcode coverage and automatic OTP understanding in every language are **not established** by the evaluated sources; explicit gaps and required work are recorded.

## 1. Purpose and evidence boundary

Design a resource-conscious OTP extraction pipeline that handles multilingual messages and difficult number formats while keeping automatic copying conservative. Document what the existing extractor reportedly does, what should change, and what still needs a decision.

This document uses four explicit status labels:

| Label                | Meaning                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CONFIRMED**        | A requirement explicitly stated by the user in the source conversation or this request.                                                                        |
| **REPORTED CURRENT** | Behavior the user said was measured using the real `extractOTP` + `assessOtpEvidence` pipeline. Preserved as the baseline, without independently rerunning it. |
| **PROPOSED**         | A design recommendation or target behavior in this document. It is not an approved change or a claim about existing code.                                      |
| **OPEN**             | A decision or fact that cannot be settled from the retrieved material.                                                                                         |

**Evidence limitation:** The conversation reader returned five user turns and no older-page cursor. The user supplied a detailed measured-results table and the mode/language constraints. Assistant replies were returned only as content-reference placeholders, not readable replies. No application source repository, implementation, benchmark, complete lexicon, exact test fixtures, or prior assistant design was available. Consequently, current implementation order, scoring weights, signatures, return types, and complete semantic language coverage remain unverified. Section 17 separately establishes measured third-party package/source-data sizes and coverage counts. Final application bundle size, memory, performance, and browser compatibility remain unverified. Proposals below must not be attributed to an unreadable prior reply.

### 1.1 Source anchors

| Anchor | Evidence                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1     | Source user turn `37b1da8e-d1a8-4ee0-8c2e-4dd1d7a9232d`: measured supported, uncertain, rejected, and false-positive examples for `extractOTP` + `assessOtpEvidence`.                                                                                                                                                                                                                                                 |
| S2     | Source user turn `e00f97d1-b699-4cfd-abe8-99b6502a76a5`: hardware limitation; no local mini models; offline/online modes; API-based online AI; no fallback; broad language goal; adaptive language priorities; uncertainty about language identification.                                                                                                                                                             |
| S3     | Source user turn `d4c3e017-0c43-4990-8e9e-839eb4e8360b`: request for a Markdown file or document to review correctness.                                                                                                                                                                                                                                                                                               |
| S4     | Current request: named Markdown deliverable, required coverage, explicit deterministic offline constraint, independent online mode, and no implementation.                                                                                                                                                                                                                                                            |
| S5     | Follow-up in this chat: investigate reusable language/postcode datasets and browser/OS capabilities. User explicitly identified the runtime as a **browser extension**. Target browsers and versions remain unknown.                                                                                                                                                                                                  |
| S6     | Subsequent follow-up: require Safari based on WebKit and Firefox support; use JavaScript/TypeScript; consider porting a suitable library if an equivalent is unavailable. This narrows S5: browser families are now specified; minimum versions and mobile coverage remain OPEN.                                                                                                                                      |
| S7     | Current follow-up: choose exact JS/TS libraries and datasets for Chrome, Firefox, and Safari; check size and update history; record the choice in this Markdown file; no implementation. User asks for worldwide postcode, language, and country coverage. Section 17 audits the attainable coverage and documents remaining gaps rather than asserting universal completeness.                                       |
| S8     | Subsequent follow-up: estimate the extension code/payload increase caused by the extraction mechanism. Section 17.11 separates measured artifacts from planning allowances and explains why the net increase is not yet measurable.                                                                                                                                                                                   |
| S9     | Current follow-up: update this Markdown file with extreme-condition handling, exact resource limits, and Chrome/Firefox/Safari stress tests; no code. User hypothesizes that bottom 5%/x% position or a copyright sign may indicate postal data, and mentions browser-default translation only as an optional rare possibility. Sections 18–19 distinguish these hypotheses and proposed limits from proven behavior. |

References to S1–S9 below distinguish conversation evidence from new recommendations. External technical references explain capabilities and language concepts; they do not establish application behavior or prove a dependency is installed.

## 2. Confirmed constraints and scope

| ID  | Status                  | Requirement                                                                                           | Consequence                                                                                                                                                                                                                                        |
| --- | ----------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01 | CONFIRMED, S2/S4        | Offline extraction is deterministic and uses no local AI models.                                      | Use rules and static data. No local LLM, neural classifier, embeddings, model inference, or disguised model dependency.                                                                                                                            |
| C02 | CONFIRMED, S2/S4        | Online extraction uses AI services through an API and is independent.                                 | Treat online extraction as its own selected processing path.                                                                                                                                                                                       |
| C03 | CONFIRMED, S2/S4        | There is no fallback between offline and online modes.                                                | Offline failure never calls an AI API. Online failure never calls the offline extractor. Mode changes are explicit user actions.                                                                                                                   |
| C04 | CONFIRMED, S2/S9        | Hardware resources are limited; exact design limits are requested.                                    | Section 18 proposes R1 numerical caps and release targets. Feasibility and measured compliance remain unverified.                                                                                                                                  |
| C05 | CONFIRMED goal, S2      | Cover as many languages and edge cases as possible, with a worldwide language ambition.               | Build extensible multilingual coverage. This is not proof that every language is supported today.                                                                                                                                                  |
| C06 | CONFIRMED direction, S2 | Adapt priorities using the user's default language, English, and previously detected email languages. | Prefer those languages in the common path; define safe history updates and discovery of unfamiliar languages.                                                                                                                                      |
| C07 | CONFIRMED tolerance, S2 | The first run may be slower.                                                                          | Section 18 proposes a 2,000 ms cold-job watchdog and separate latency targets; these are new design values, not reported current performance.                                                                                                      |
| C08 | CONFIRMED, S2           | Whether explicit language detection is required remains uncertain.                                    | It cannot become a mandatory prerequisite without a decision.                                                                                                                                                                                      |
| C09 | CONFIRMED, S4           | Deliver a reviewable design spec without implementing code.                                           | This document includes design contracts and test cases, not a patch or runnable extractor.                                                                                                                                                         |
| C10 | CONFIRMED, S5           | The extractor runs in a browser extension.                                                            | Prefer extension-accessible browser features and bundled local data. Native OS integration is not assumed. Minimum versions and execution contexts are OPEN.                                                                                       |
| C11 | CONFIRMED, S6/S7        | Chrome/Chromium, Firefox/Gecko, and Safari/WebKit are required targets.                               | Share the same offline rules/data across all three; Chromium-specific detection cannot be a required dependency.                                                                                                                                   |
| C12 | CONFIRMED, S6           | Implement the eventual extraction logic in JavaScript/TypeScript.                                     | Share a browser-portable core. Porting a suitable missing utility/library is an allowed design option, not a requirement to port an entire native stack. No implementation is performed in this document task.                                     |
| C13 | CONFIRMED goal, S7      | Account for countries, languages, and postcodes worldwide.                                            | Require an explicit coverage inventory and gap handling. Identifiers, postal formats, assigned postal values, Unicode scripts, and reviewed OTP phrases are separate coverage dimensions; no source's partial data may be advertised as universal. |
| C14 | CONFIRMED request, S9   | Evaluate extreme inputs and footer/copyright clues; translation is optional, not required.            | Proposed resource profile and test matrix are in Sections 18–19. Position/copyright are hypotheses, not confirmed postcode classifiers. No translation dependency is added.                                                                        |

**PROPOSED scope:** Existing subject, sender, plain-text body, and HTML body inputs; classification into supported, uncertain, or rejected; explanation of candidate selection. Attachments, OCR, images, audio, QR codes, retrieval of linked pages, and generation of authentication codes are outside this draft's extraction scope unless separately approved.

## 3. Outcome vocabulary

**REPORTED CURRENT, S1:**

| Outcome   | User-visible behavior               |
| --------- | ----------------------------------- |
| Supported | Auto-copy and notification.         |
| Uncertain | Candidate shown; manual copy only.  |
| Rejected  | Never returned as an OTP candidate. |

**PROPOSED:** Keep these meanings. Internal rejection records may exist for diagnostics but must not appear as copyable candidates. A lack of a code, unresolved ambiguity, processing limits, and an API failure should have distinct internal reasons; none implies automatic permission to switch modes.

For the regression tables, **A** = supported/automatic, **M** = uncertain/manual, **R** = rejected, **?** = current behavior not established, and **D** = proposed system diagnostic rather than a candidate result.

## 4. Current `extractOTP` / `assessOtpEvidence` behavior

### 4.1 What is established

**REPORTED CURRENT, S1:** Results were measured with both functions, rather than inferred solely from regular expressions. Extraction and evidence assessment together determine the user-visible verdict. A pattern match alone is insufficient: HTML class names and expiry phrases can help find candidates without proving verification intent.

The source identifies numeric, alphanumeric, grouped, standalone-line, subject, HTML-block, and expiry extraction routes; contextual guards and a mode filter can suppress candidates. An authentication-like sender can support an otherwise bare six-digit value. A coupon extractor can claim a token first. A whole-message deal guard can suppress an otherwise code-like token.

**OPEN:** The exact function boundary is not verified. Do not assume which function owns normalization, masks, coupon arbitration, ranking, or sender evaluation. The safe design interpretation is that candidate discovery and evidence verdict are separate responsibilities; it is not a source-code call graph.

### 4.2 Reported matching and filtering details

| Area                          | REPORTED CURRENT behavior                                                                                                                               | Qualification                                                                                                                                                                 |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Numeric length                | `\b\d{3,8}\b` captures 3–8 digits.                                                                                                                      | A verification keyword within 75 characters plus forms such as `:`, `is`, `below`, or `=` is reported for this route. Exact whitespace and boundary semantics are unverified. |
| Alphanumeric shape            | `CODE_CAPTURE` allows 3–8 alphanumerics with at least one digit.                                                                                        | Pure letters fail, also under a reported mode filter. Exact non-ASCII letter behavior is unknown.                                                                             |
| Nearby context                | Mixed token plus a verification word within ±100 characters can qualify.                                                                                | Do not assume all candidate routes share this window.                                                                                                                         |
| Separator collapse            | Dashes and spaces are collapsed; letter-dash-digit chains can become one token.                                                                         | Shape information is lost before downstream classification according to S1.                                                                                                   |
| Unequal grouping              | Group lengths are not compared.                                                                                                                         | This permits postal-like and irregular forms.                                                                                                                                 |
| Bare six-digit sender route   | Authentication-like sender local parts such as `verification@`, `account@`, `auth@` can support it.                                                     | Sender authentication and spoof resistance were not established.                                                                                                              |
| Keyword coverage              | A 16-language lexicon is reported.                                                                                                                      | Examples include `認証コード`, `验证码`, `Код`, `رمز`, `Bestätigungscode`; the full language list and entries were not provided.                                              |
| Standalone subject            | Code-only subject, including `Re:` / `Fwd:`, can yield a candidate.                                                                                     | Verdict is uncertain without stronger evidence.                                                                                                                               |
| HTML blocks                   | Sole code content in `div`, `td`, `strong`, `h1` can yield candidates.                                                                                  | `class="otp-code"` helps extraction but does not itself upgrade the verdict.                                                                                                  |
| HTML boundaries               | Tag stripping can concatenate adjacent table cells.                                                                                                     | Example: `<td>4</td><td>82901</td>` becomes `482901`.                                                                                                                         |
| Links                         | Anchors are stripped before pattern matching.                                                                                                           | Code only in an `href` or link text is never returned under the reported behavior.                                                                                            |
| Expiry                        | An expiry phrase can produce a candidate.                                                                                                               | Expiry alone is not verification evidence.                                                                                                                                    |
| Negative context              | `ORDER_INVOICE_GUARD` handles commerce/account/reference-like labels, reportedly with 16 locale translations.                                           | Full lexicon, local scope, and precedence were not provided.                                                                                                                  |
| Masks                         | Phones, dates, time, IPs, money, percentages, points, decimals, thousands groups, units, ordinals, durations, and larger-number fragments are filtered. | Exact definitions and interactions require source inspection.                                                                                                                 |
| Year                          | Bare `2026` rejected; explicit `code 2026` can survive.                                                                                                 | Year override is reported; a general date-mask override is not.                                                                                                               |
| Repeated word-number families | `Section1` and `Section2` rejected by family-sibling logic.                                                                                             | Exact sibling detection conditions are unknown.                                                                                                                               |
| Promotions                    | Coupon extraction and whole-message deal filtering exist.                                                                                               | The rules have exceptions/holes described below.                                                                                                                              |
| Ties                          | Equal scores resolve by order; source example returns `333444`.                                                                                         | Do not infer a universal first-wins or last-wins rule from one example.                                                                                                       |

### 4.3 Supported examples to preserve unless deliberately changed

**REPORTED CURRENT, S1:** These are fragments with the source's stated qualifying context, not complete reproducible email fixtures.

| Example                                                  | Result         | Condition / interpretation                                                                                   |
| -------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------ |
| `482`, `4829`, `48291`, `482901`, `4829013`, `48290133`  | A              | 3–8 digits with the reported verification-label relationship.                                                |
| `482-901`                                                | A → `482901`   | 3+3 numeric grouping collapsed.                                                                              |
| `4829-0133`                                              | A → `48290133` | 4+4 grouping; eight digits retained. The source's shorthand collapse explanation does not change this value. |
| `482 901`                                                | A → `482901`   | Space grouping collapsed.                                                                                    |
| `AB2002`, `A1B2C3`, `12AB34`                             | A              | 3–8 alphanumerics, at least one digit, qualifying context.                                                   |
| `AB-2002`                                                | A → `AB2002`   | Letter-dash-digit chain.                                                                                     |
| `4rty56`                                                 | A              | Verification term within ±100 characters.                                                                    |
| `A-1-2-3-4`                                              | A → `A1234`    | Letter-led chain collapsed.                                                                                  |
| Bare `482901`                                            | A              | Authentication-like sender local part.                                                                       |
| Listed non-English verification terms plus eligible code | A              | Reported lexicon matching; not a claim of complete language coverage.                                        |

### 4.4 Uncertain examples

| Example                                                                              | REPORTED CURRENT result     | Why automatic copying is not established                                                                  |
| ------------------------------------------------------------------------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------- |
| Body consisting only of `482901` on its own line                                     | M                           | Code shape without verification evidence.                                                                 |
| Subject consisting only of `4829` or `482901`, optionally prefixed by `Re:` / `Fwd:` | M                           | A number in a subject is insufficient proof.                                                              |
| Sole block content `<div>482901</div>`; analogous `td`, `strong`, `h1`               | M                           | Visual prominence/extraction route does not prove OTP intent.                                             |
| `482901 … expires in 10 minutes`; analogous `有効期限` context                       | M                           | Expiry fallback is weaker than verification context.                                                      |
| `94107zip`, `4829is`, `36cans`                                                       | M or A depending on context | Space joining can manufacture alphanumeric tokens. This is a defect family, not desirable format support. |
| `<td>4</td><td>82901</td>` → `482901`                                                | M                           | Unproven concatenation across cells.                                                                      |

### 4.5 Rejected examples

| Family                        | REPORTED CURRENT examples / behavior                                                                                                                                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Length                        | 1–2 digits, 9+ digits, including 12 digits, are never returned.                                                                                                                                                                            |
| Letters only                  | `ABCDEF`, `abcdef` rejected.                                                                                                                                                                                                               |
| Unanchored prose              | `Thanks. 482901 ok` rejected.                                                                                                                                                                                                              |
| Negative labels               | `Order 482901`, `Invoice no. 482901`, `Ref 4rty56`; immediately preceding tracking, ticket, transaction, payment, account, member, booking, receipt, shipment, parcel, voucher, promo, SKU, card, amount, total, balance, quantity labels. |
| Phones                        | `Tel: 03-1234-5678`, `Phone: 555-123-4567`, `+48…`; reported phone rule includes at least nine digits in groups of at most four, or a phone label. The `+48…` fragment is not an exact executable fixture.                                 |
| Dates                         | `2026-10-25`, `25 Oct 2026`, `2026年10月25日`, `20261025`, `48-29-01`. In particular, 2+2+2 is masked while 3+3 survives.                                                                                                                  |
| Time / IP                     | `14:30`, `192.168.1.201`.                                                                                                                                                                                                                  |
| Monetary / numeric formatting | `$4829`, `£4829`, `4829%`, `4829 points`, `4829.0133`, `1,234,567`.                                                                                                                                                                        |
| Unit / suffix                 | `4829 minutes`, `30 ml`, `4829th`, `5am`, `3h ago`.                                                                                                                                                                                        |
| Year                          | Bare `2026`, except explicitly labeled `code 2026`.                                                                                                                                                                                        |
| Larger-number fragments       | `482` extracted from a larger grouped number rejected.                                                                                                                                                                                     |
| Word-number siblings          | `Section1` and `Section2` rejected.                                                                                                                                                                                                        |
| Coupon                        | `Coupon code SAVE20` claimed by coupon extraction first.                                                                                                                                                                                   |
| Deal context                  | Subject `Weekend sale!` and body `Use code 482901` rejected by deal filtering when subject lacks verify/OTP wording.                                                                                                                       |
| Link-only                     | Candidate only inside an anchor's URL or link text rejected.                                                                                                                                                                               |

### 4.6 Known false positives and ambiguities

| ID   | REPORTED CURRENT defect                                                                                                                                          | PROPOSED disposition                                                                                                           | Important limit                                                                                         |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| FP01 | `Postal code 94107`, `Zip code 94107`, `PIN code 110001` receive A because generic `code` is positive and postal/zip/PIN are absent from `nonOtpNumberKeywords`. | R when the local label identifies an address/postal field.                                                                     | `PIN` alone can mean an authentication PIN. Do not blacklist every use of that word.                    |
| FP02 | `Postal code 123-4567` receives A → `1234567`.                                                                                                                   | R for postal context; retain raw 3+4 grouping.                                                                                 | Country metadata can corroborate, not prove, postal intent.                                             |
| FP03 | `88-2002`, `123-4567`, `4-82901`, `4829-01` accepted today.                                                                                                      | M for an otherwise eligible anchored candidate with unexplained unequal numeric groups; R if a negative entity is established. | These source fragments lack complete surrounding fixtures. Unequal groups alone do not prove a non-OTP. |
| FP04 | `Use code SAVE20 at checkout` receives A as `SAVE20at`.                                                                                                          | R as a checkout promotion; never join `at`.                                                                                    | Same-message login OTPs still need independent local evaluation.                                        |
| FP05 | `Your code is 36 cans` receives A as `36cans`.                                                                                                                   | R as a quantity; label must not bypass unit evidence.                                                                          | Avoid treating an arbitrary following word as a suffix on the candidate.                                |
| FP06 | `111-222 or 333-444` returns an automatic choice; source reports `333444`.                                                                                       | M for competing distinct codes, with both presented if the UI supports it.                                                     | A stable ordering is useful for display but must not become evidence.                                   |
| FP07 | Space joining creates `94107zip`, `4829is`, `36cans`.                                                                                                            | Preserve token boundaries; evaluate the original numeric span and its surrounding meaning.                                     | Some genuine alphanumeric formats contain digits and letters in one original token.                     |
| FP08 | Unrelated HTML cells become a numeric candidate.                                                                                                                 | Do not merge without explicit layout/grouping evidence; M at most for uncertain reconstruction.                                | Legitimate one-digit-per-cell layouts also exist.                                                       |

**PROPOSED principle:** Equal-sized groups are a useful feature, not a sufficient OTP classifier. Postal codes, references, and phone fragments can have equal groups; genuine OTPs may have unequal groups. S1's suggestion that equal grouping is the only cheap separator is a hypothesis, not an accepted accuracy guarantee. Preserve shape and combine it with local intent and entity context.

## 5. Proposed architecture and independent modes

Everything in this section is **PROPOSED**, constrained by C01–C03.

### 5.1 Mode boundary

| Selected mode | Processing path                                                                                        | Failure behavior                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Offline       | Local input preparation → candidate discovery → contextual assessment → candidate selection → outcome. | Return no match, uncertain candidates, or an explicit processing diagnostic. Do not contact AI services.                             |
| Online        | Online-specific input preparation → selected AI API → response/schema validation → online outcome.     | Report timeout, rate limit, authentication, service, or response error. Do not run `extractOTP` / `assessOtpEvidence` as a fallback. |

Shared transport decoding, message parsing, a result envelope, and presentation utilities are possible. Sharing deterministic _extraction or evidence classification_ with the online path is an OPEN architectural question. The conservative recommendation is to keep offline verdict logic out of the online path and permit only response validation such as checking that a returned span exists in the submitted message. Invalid output should produce an online error/uncertain outcome, not trigger local extraction.

A broad keyword scan inside the offline engine is an internal search stage, not a mode fallback. It remains deterministic, local, and part of the same selected mode. No automatically downloaded model or language service is permitted in offline mode. Language packs needed offline must already be available locally; their distribution/update policy is OPEN.

### 5.2 Offline stages

1. **Prepare bounded message views.** Decode the supplied content through the existing mail parsing boundary. Keep subject, sender, visible plain text, HTML text blocks, links, quoted text, and hidden content distinguishable. Do not fetch linked resources.
2. **Preserve source structure.** Create a normalized search view with offsets back to raw spans. Keep line, paragraph, table-cell, token, and link boundaries. Retain raw Unicode, separators, digit scripts, and any transformations.
3. **Find structural candidates.** Enumerate bounded numeric/alphanumeric tokens and explicitly allowed grouped forms. Do not form a token by joining an arbitrary following word. Keep multiple occurrences and candidates initially.
4. **Find context features.** Match positive, negative, expiry, sharing-warning, promotion, and entity terms near candidates; evaluate scripts and available metadata. All relevant negative guards run even when a preferred-language positive match is found.
5. **Assess each candidate.** Apply disqualifiers, ambiguity caps, evidence features, and the selected format policy. Keep discovery evidence distinct from verification evidence.
6. **Deduplicate and select.** Merge repeat occurrences of the same exact/canonical value while preserving all provenance. Compare distinct values and resolve clear local relationships. An unexplained tie remains manual.
7. **Emit an explainable outcome.** Return candidate value(s), verdict, reasons, and version identifiers through an agreed result contract. Only supported outcomes authorize automatic copying.
8. **Update bounded language preferences.** Learn only sufficiently established language evidence, independent of whether a numeric candidate happened to be accepted. Never retain OTP values for language adaptation.

### 5.3 Architecture alternatives

| Option                                                               | Advantages                                                                                         | Costs / risks                                                                                                                          | Status                                                     |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Extend the current regex chain                                       | Small change surface; preserves many existing paths.                                               | More precedence coupling; shape loss remains unless normalization is redesigned; large multilingual alternations become hard to audit. | Viable incremental route; not selected.                    |
| Structure-preserving scanner + data-driven lexicons + evidence rules | Separates discovery from trust; supports provenance and localized context; makes defects testable. | Requires a candidate representation and careful migration from current guards.                                                         | Recommended PROPOSAL.                                      |
| One compiled global keyword index                                    | Uniform discovery; avoids per-language rescans; unknown-language discovery stays local.            | Index startup and memory must be measured; matching semantics still require locale rules.                                              | Alternative to per-pack scans; benchmark first.            |
| Core index + preferred packs + broader script-relevant packs         | Low common-path work; aligns with adaptation goal.                                                 | Cold path and pruning mistakes can lose coverage; separate positive and negative coverage is necessary.                                | Recommended scheduling PROPOSAL, not an accuracy shortcut. |
| Mandatory language identification before extraction                  | Can narrow keyword work.                                                                           | Short/code-only and mixed messages may be misidentified; a wrong label can suppress the real evidence.                                 | Not recommended as a hard gate.                            |
| Local statistical/neural language or OTP model                       | May offer probabilistic signals.                                                                   | Conflicts with no-local-model requirement; hidden model payloads still count.                                                          | Excluded by confirmed scope.                               |
| Independent online API extraction                                    | Fits explicitly selected online mode.                                                              | External latency, API failures, model variance, and response validation require their own design.                                      | Mode is CONFIRMED; provider and policy are OPEN.           |

## 6. Unicode digits and OTP format policy

### 6.1 Unicode principles

**Technical reference:** Unicode distinguishes decimal digits from other numeric characters and defines numeric values through the Unicode Character Database. Recognizing a decimal digit and mapping it to its numeric value are separate concerns. [Unicode UAX #44](https://www.unicode.org/reports/tr44/) and [Unicode digit terminology](https://www.unicode.org/terminology/digits.html).

**Technical reference:** ECMAScript's `\d` matches the ten ASCII digits, so the reported regex alone does not establish multilingual digit support. The actual application's other transformations are unknown. [ECMAScript text processing specification](https://tc39.es/ecma262/multipage/text-processing.html#sec-characterclassescape).

**PROPOSED:** Support decimal digit sets through an explicitly versioned Unicode data policy, mapping each accepted decimal digit to 0–9 in a search/canonical view. Preserve leading zeroes, raw text, digit-set identity, and the original span. Never parse OTPs as numbers. Do not reverse digit strings for right-to-left scripts.

Normalization must be deliberate. Unicode normalization defines canonical and compatibility equivalence, which is different from an application-specific digit mapping. Do not assume normalization alone converts every script's digits to ASCII. Keep compatibility folding of candidate values separate from keyword normalization. [Unicode UAX #15](https://www.unicode.org/reports/tr15/).

### 6.2 Format catalog

All future dispositions below are **PROPOSED** unless marked OPEN; current support is limited to Section 4.

| Format                             | Example                                                                                                                               | Proposed treatment                                                                                                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contiguous decimal                 | `482901`, `004829`                                                                                                                    | Eligible at current 3–8 length with sufficient evidence; preserve zeroes.                                                                                                                   |
| Decimal in other digit sets        | Arabic-Indic `٤٨٢٩٠١`, extended Arabic-Indic `۴۸۲۹۰۱`, Devanagari `४८२९०१`, Bengali `৪৮২৯০১`, Thai `๔๘๒๙๐๑`, fullwidth `４８２９０１` | Discover and map to canonical `482901`; raw-versus-canonical copy policy OPEN. Add other decimal sets through versioned data and tests.                                                     |
| Mixed digit sets                   | `48٢9०1`                                                                                                                              | Discover but cap at M by default; no silent automatic canonicalization. Exact policy OPEN.                                                                                                  |
| Equal numeric groups               | `482-901`, `482 901`, `4829-0133`                                                                                                     | Eligible when local context is strong, total length fits, and negative masks do not apply. Retain group sizes.                                                                              |
| Unequal numeric groups             | `88-2002`, `123-4567`, `4-82901`, `4829-01`                                                                                           | M when otherwise eligible; R for a recognized postal/order/phone entity. Strong-label override remains OPEN.                                                                                |
| Two-digit groups                   | `48-29-01`                                                                                                                            | Currently R under date masks. Proposed change to M for explicit OTP context requires a decision; do not silently enable it.                                                                 |
| One-digit groups                   | `4 8 2 9 0 1`                                                                                                                         | Consider only with explicit grouping/layout and strong verification context; M initially. Avoid merging numbered lists.                                                                     |
| Alternate separators               | Nonbreaking/narrow spaces; en dash; nonbreaking hyphen                                                                                | Use an allowlist of equivalent separators and preserve exact original separator types. New variants M until validated.                                                                      |
| Contiguous alphanumeric            | `AB2002`, `A1B2C3`, `12AB34`, `4rty56`                                                                                                | Preserve reported eligibility; retain original case. Do not automatically map `O` to `0` or `I`/`l` to `1`.                                                                                 |
| Grouped alphanumeric               | `AB-2002`, `A-1-2-3-4`, `AB12-CD34`                                                                                                   | Existing first two shapes are reported supported. New shapes need explicit grammar and negative-context tests; do not apply the equal-numeric-groups rule to all letter/digit combinations. |
| Non-Latin alphanumeric             | `АB12`, `验证码：甲12乙`                                                                                                              | Script/confusable and issuer acceptance policy OPEN; M at most until defined.                                                                                                               |
| Letters only                       | `ABCDEF`, `abcdef`                                                                                                                    | Keep R for compatibility. Supporting alphabetic OTPs is an OPEN extension.                                                                                                                  |
| Long or short codes                | `12`, `1234567890`                                                                                                                    | Keep R under current length policy. Extension to 2, 9–10, or longer characters is OPEN.                                                                                                     |
| Spoken/spelled/algorithmic numbers | `four eight two nine zero one`, `四八二九零一`, Roman numerals                                                                        | No automatic conversion in this proposal; R as OTP format unless separately designed.                                                                                                       |
| Compatibility numerals             | Circled/superscript digits such as `①②③④⑤⑥`                                                                                           | Do not broaden to every numeric character through unrestricted compatibility folding; R by default.                                                                                         |
| Zero-width/control characters      | Digits separated by invisible characters or bidi controls                                                                             | Preserve and flag; do not silently construct an automatic code. M at most for an otherwise valid candidate, pending policy.                                                                 |
| URI / link / machine field         | Token in URL, `otpauth` URI, attribute, or hidden element                                                                             | Preserve current link-only rejection until a separate explicit policy is approved. Do not extract secret seeds as OTP values.                                                               |

**OPEN copy semantics:** Decide whether a user sees and copies raw digits, ASCII canonical digits, or an explicit choice. Search equivalence does not guarantee a service accepts a transformed value. For ASCII grouped codes, collapsed copying is already reported; extending that behavior to Unicode is a new decision.

## 7. Adaptive language strategy

### 7.1 Requirements versus recommendation

**CONFIRMED, S2:** Prioritize default language + English + previously detected email languages. A slower first run is acceptable. Worldwide coverage is the goal. Mandatory language identification is not decided.

**PROPOSED language-independent core:** Candidate shapes, Unicode digit handling, structural boundaries, and common entity masks should not depend on a language label. A message can contain an Arabic-script sentence, Latin brand name, and ASCII OTP; language and digit script need not coincide.

**PROPOSED scheduling:**

1. Load a small common core plus the default-language and English packs available locally.
2. Add recently and reliably observed languages, with a bounded cache.
3. Use script observations and shared keyword indexing to search additional relevant packs when the first pass lacks decisive evidence or a message contains unfamiliar script/context.
4. Include a deterministic broad discovery path so a new language can be found. Do not permanently restrict matching to the learned set.
5. Before automatic acceptance, evaluate applicable negative/entity evidence for the candidate's local block, including languages outside the positive-match pack. Cache order must not suppress a postal or promotion guard.
6. Store only pack/language identifiers, evidence quality, version, count/recency buckets, and user preference changes as needed. Keep this state bounded and resettable; exact storage and retention are OPEN.

For a fixed message, mode, configuration, pack versions, and adaptation state, the offline outcome must be repeatable. Prefer adaptation that changes search order and cache residency rather than the final evidence policy. If a resource cap prevents a complete required scan, record incomplete coverage and avoid automatic acceptance based on an incomplete negative check.

### 7.2 Optional language identification

**PROPOSED conclusion:** A separate language identifier is optional. OTP extraction needs nearby intent and entity evidence more directly than it needs a single language name. Pack matches can identify useful language evidence as part of extraction.

Unicode script properties identify script associations, including shared-script behavior; they do not provide a reliable one-to-one language label. Script-based routing is therefore a routing hint in this design. [Unicode UAX #24](https://www.unicode.org/reports/tr24/).

| Approach                                                | Fit under confirmed constraints                                                                     | Proposed use                                                                                                                                                                                             |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No standalone language ID; detect keyword-pack evidence | Fits deterministic, model-free offline operation.                                                   | Preferred starting point. Allow multiple languages and unknown.                                                                                                                                          |
| Script observation                                      | Fits local rules/static Unicode data.                                                               | Narrow work conservatively; never equate Latin, Arabic, Han, or Cyrillic script to one language.                                                                                                         |
| Deterministic dictionary/rule language hints            | Potentially fits if genuinely rules/static lexicons, not trained model inference.                   | Optional; require measured benefit and bounded resources.                                                                                                                                                |
| Trained n-gram or statistical language classifier       | Still a local model even if small and deterministic at inference.                                   | Excluded unless user changes the no-local-model constraint.                                                                                                                                              |
| OS/browser language-detection facility                  | Browser preferences, extension CLD detection, and built-in AI detection are different capabilities. | See Section 15: preferences fit; CLD needs explicit policy/implementation review; the newer model-based `LanguageDetector` does not fit the strict model-free proposal. Native OS access is not assumed. |
| Remote language ID in offline mode                      | Violates offline operation.                                                                         | Excluded. Online API may handle language as part of its independent path.                                                                                                                                |

**PROPOSED history safeguards:** Short numeric-only mail must not “teach” a language. Ambiguous terms such as generic `code`, brand names, sender domains, or an accepted candidate alone are insufficient. Mixed messages may add several language hints or remain unknown. A malicious or misclassified message must not permanently evict known packs. Use bounded counts/recency with an explicit state/version snapshot in reproducibility tests; no OTP/body logging is needed.

## 8. Localized keyword matching

Everything in this section is **PROPOSED**; the current 16-language coverage is only the reported baseline.

### 8.1 Pack contents and match semantics

Each language pack should declare its identifier, version, scripts/orthographic variants, matching normalization, positive and negative phrase classes, boundary rules, test fixtures, and provenance/review status. Separate:

| Class                        | Examples / purpose                                                                                         | Evidence strength                                                                                |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Explicit verification intent | OTP, one-time password, verification/authentication/login/security code and reviewed localized equivalents | Strong when bound to the candidate.                                                              |
| Generic code/PIN term        | `code`, `код`, `رمز`, or PIN-like terms in some contexts                                                   | Ambiguous; require contextual interpretation. Do not assign equal strength to every translation. |
| Expiry / validity            | Expires, valid until, `有効期限`, reviewed localized forms                                                 | Corroborating only; subscriptions and offers expire too.                                         |
| Sharing warning              | Do not share this code, reviewed localized forms                                                           | Corroborating; evaluate whether it refers to this candidate.                                     |
| Postal / address             | Postal code, ZIP code, postcode, postal PIN phrases, localized address labels                              | Negative entity evidence near its own value.                                                     |
| Commerce / reference         | Order, invoice, tracking, booking, quantity, balance, account number, translated equivalents               | Negative for that entity, not a blanket ban on the whole email.                                  |
| Promotion                    | Coupon, checkout, discount, promo, voucher context                                                         | Distinguishes promotional codes from authentication.                                             |
| Phone / date / unit          | Local phone labels, month names, unit abbreviations, suffixes                                              | Supports structural entity masks.                                                                |

Match longer phrases before interpreting embedded generic words: `postal code` should not become positive merely because it contains `code`. Similarly, `account verification code` should not be rejected solely because `account` is present.

Use language-specific boundary rules: substring matching may be needed in scripts without spaces, while Latin-script substrings can create errors such as matching `code` inside unrelated words. Case folding, diacritics, inflection, punctuation, and spelling variants need explicit rules and tests. Do not globally strip all diacritics or transliterate all scripts without evaluating collisions. Keyword normalization must not alter the copied code.

### 8.2 Context association

Associate each match with a candidate through its local clause, sentence, line, or HTML block, then use distance as a secondary feature. Retain the current 75/±100 character windows as baseline observations; future windows and the meaning of “character” are OPEN. A nearby footer or quoted message should not lend verification evidence to a current postal code.

An email can contain a real OTP, an order number, a phone number, and a promotional footer. Assess each local association. A global promotion veto risks false negatives, while a global verification keyword risks false positives. Any change from the current whole-message deal guard must be explicit and tested.

### 8.3 Coverage accounting

Publish a coverage manifest per release: language/variant, positive phrases, negative phrases, numeric scripts, locale-specific entity rules, native review state, test count, and known gaps. “Unicode digits supported” and “language supported” are different claims. Unknown languages may yield structural M candidates; automatic support requires validated intent evidence under the selected policy. No finite keyword set justifies an unqualified “all Earth languages” guarantee.

## 9. Postcode and country metadata

**REPORTED CURRENT:** Postal/ZIP/PIN labels are a demonstrated hole. No country metadata API, postcode database, or current country inference behavior was provided.

**PROPOSED:** Fix explicit localized postal labels first. Country metadata refines negative classification; it must not be required to recognize an explicit postal field.

| Metadata                                                    | Proposed treatment                                                                                                                                   |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Explicit user-configured country or address country         | Stronger contextual hint, recorded with its source; not proof that every message uses that country's format.                                         |
| Explicit country in the same address block                  | Useful local hint; keep association to the address rather than the whole message.                                                                    |
| Mail/UI language, locale, sender domain, phone calling code | Weak hints only; do not infer country with certainty.                                                                                                |
| Missing or conflicting country                              | Use explicit postal semantics; keep shape-only cases uncertain instead of guessing.                                                                  |
| Local postcode-format table                                 | Versioned optional static metadata; declare supported jurisdictions, source/license, size, and update policy. No live postal lookup in offline mode. |

A postcode-shaped value is not inherently non-OTP. `94107` can be a ZIP in an address or a legitimate five-digit verification code. Conversely, not all postal systems are numeric or the same length. Country rules must contribute to candidate-specific entity assessment rather than globally blacklist matching digit sequences.

`PIN code 110001` in the supplied postal example should be rejected as address data. `Your one-time PIN is 110001` is a different semantic case and should remain eligible. An isolated `PIN: 110001` is ambiguous without more context. Conflict rules and country-table breadth are OPEN.

## 10. Candidate provenance and scoring

Everything in this section is **PROPOSED**. The reported existence of scores does not establish the current scoring formula.

### 10.1 Candidate record, conceptual fields

| Field group       | Required information / purpose                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Identity          | Stable per-run candidate ID, raw value, canonical/search value, candidate kind.                                                   |
| Location          | Subject/body/block/source field; raw start/end span; mapping convention; line/cell/link identity; quote/hidden-content status.    |
| Format            | Raw groups, group lengths, separators, digit count, alphanumeric count, digit sets/scripts, original case, leading-zero presence. |
| Transformations   | Exactly which digit mappings, separator removals, whitespace operations, entity decoding, or compatibility changes occurred.      |
| Discovery         | Every extraction route that produced the candidate, before deduplication.                                                         |
| Positive evidence | Phrase class, matched span, pack/language, local relationship, distance, sender hint, expiry/warning evidence.                    |
| Negative evidence | Postal/phone/date/commerce/promotion/entity matches, their spans, and hard-versus-soft classification.                            |
| Ambiguity         | Competing distinct candidates, explicit alternatives, uncertain joining, mixed scripts, incomplete scanning.                      |
| Metadata          | Country hint and origin, sender trust source if available, active language state, mode.                                           |
| Decision          | Feature contributions, applied caps/overrides, verdict, reason identifiers, selected-versus-unselected status.                    |
| Reproducibility   | Extractor/rules/Unicode/pack versions and applicable configuration snapshot.                                                      |

Offset units must be defined before implementation: byte, UTF-16 code unit, code point, and grapheme offsets are not interchangeable. Preserve accurate source highlights even when normalization changes length. Candidate records may be transient; diagnostic storage must not retain live OTPs by default.

### 10.2 Decision layers

1. **Eligibility:** Supported format/length and a legitimate discovery route. Never salvage a substring of a longer disallowed token merely to fit 3–8 characters.
2. **Entity exclusions:** Suppress a candidate confidently bound to a postal address, phone, quantity, promotional token, etc. A generic positive `code` label cannot override a stronger local entity phrase.
3. **Evidence scoring:** Favor direct verification-label binding, relevant local authentication intent, and independently corroborating warning/expiry/layout evidence. Generic `code`, sender spelling, shape, or HTML styling alone are weaker.
4. **Safety caps on the verdict:** Distinct tied alternatives, unexplained unequal grouping, mixed digit sets, uncertain cross-cell reconstruction, or incomplete required checks prevent A under the recommended policy.
5. **Selection:** Only a clearly supported candidate with sufficient separation from competitors can trigger automatic copying. Otherwise expose M or no result according to eligibility.

No numeric weights, automatic threshold, manual threshold, tie margin, sender boost, or override table has been confirmed. Select these using labeled regression data, with false automatic copies evaluated separately from missed OTPs. Scores should be explainable rule scores, not advertised as probabilities without calibration.

### 10.3 Specific precedence recommendations

| Conflict                                              | Proposed resolution                                                                                                    |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `postal code` versus generic `code`                   | Postal phrase wins for its own value.                                                                                  |
| Explicit OTP versus incidental order number elsewhere | Assess local spans; order context must not veto the OTP.                                                               |
| Bare year versus explicit `code 2026`                 | Preserve reported explicit-year override; full date-shaped overrides remain OPEN.                                      |
| Equal numeric groups versus phone/postal context      | Negative entity context wins. Equal grouping never proves authentication.                                              |
| Quantity suffix versus `Your code is`                 | Quantity meaning wins for `36 cans`; do not create `36cans`.                                                           |
| Sender `auth@` versus conflicting content             | Sender spelling cannot override a strong contradictory entity. Whether sender-only acceptance should remain A is OPEN. |
| Same code repeated in subject/body                    | Deduplicate the value, preserve all occurrences, avoid counting repetition as independent proof.                       |
| Different equally supported codes                     | M; retain deterministic display order without auto-selection.                                                          |
| Current OTP versus quoted old OTP                     | Prefer explicit current-message association; if unresolved, M. Exact quote policy OPEN.                                |

## 11. Performance, resource, and bundle limits

**CONFIRMED:** Limited hardware and a slower permissible first run. **PROPOSED:** Section 18 now defines the exact desktop R1 profile and release gates, superseding the earlier unspecified-budget placeholders. **OPEN:** Proven feasibility, actual performance, final minimum browser/OS versions, mobile scope, and comparison with the existing application. Section 17's measured source artifacts remain separate from extraction benchmarks and final bundle sizes.

### 11.1 Proposed measurement and limit contract

| Dimension      | What to measure                                         | Limit / policy status                                                                                                                          |
| -------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Cold start     | Local parser/data initialization plus the first message | R1 proposed p95 500 ms / p99 1,500 ms; watchdog 2,000 ms. See Section 18 for cohorts.                                                          |
| Warm latency   | Ordinary versus maximum-admitted message cohorts        | Ordinary p95 50 ms / p99 150 ms; large p95 250 ms / p99 500 ms; warm watchdog 1,000 ms.                                                        |
| CPU work       | Span, match, association, candidate and queue counts    | Exact R1 counters in Section 18.2; avoid candidate-by-whole-message rescans.                                                                   |
| Memory         | Peak/settled feature increment and cache serialization  | Proposed release gates: idle +16 MiB, peak +64 MiB, residual soak growth +8 MiB. These are measured gates, not portable hard heap enforcement. |
| Bundle         | Shared extraction JS/data and required notices          | Proposed release ceilings: 1.5 MiB installed, 512 KiB compressed; native Safari container reported separately.                                 |
| Adaptive state | Bounded language metadata and cache residency           | 32 language-history entries, eight hot packs, 4 MiB serialized derived-cache cap; broader coverage may not be silently dropped.                |
| Large input    | HTML bytes, prepared text units, structure/work limits  | HTML 1 MiB; prepared text 262,144 UTF-16 units; remaining exact caps in Section 18.2. No prefix-only automatic result after a cap hit.         |
| API mode       | Local request/response ceilings and deadline            | Submitted text 64 KiB or stricter provider limit; response 32 KiB; deadline 15 seconds; zero automatic retries in R1. No offline fallback.     |

**PROPOSED efficiency rules:** Reuse compiled matchers; bound and cache locally available indexes; pre-index candidate neighborhoods; avoid repeated full-body scans for every language or candidate; restrict expensive context work to bounded blocks; retain sufficient negative checks before A. Evaluate a combined keyword index against per-pack scans rather than assuming either is faster. Keep loading lazy where compatible with full offline availability.

Deterministic character/candidate/work caps should govern extraction; wall-clock timing is for measurement and cancellation. A timing race should not silently change which candidate wins. Limit handling must be repeatable and cannot initiate a different mode.

### 11.2 Required benchmark corpus

Include cold/default-language first run; warm English/default/history languages; unseen-script discovery; mixed scripts; long quoted mail; large HTML tables; many code-like numbers; long separator chains; many repeated keywords; no-OTP newsletters; and malformed HTML. Report correctness and verdict changes alongside speed. A faster path that skips postal guards is not an acceptable optimization.

Bundle review must inspect transitive dependencies for model files, WASM inference engines, tokenizers, hidden downloads, and large unrelated locale tables. Static Unicode/keyword metadata is allowed in principle, but its size and license must still be reviewed. No local language model may be introduced as a “tiny detector.”

## 12. Regression strategy and matrix

### 12.1 How to read and use the matrix

This is an **OTP test design**, not an OTP test execution report. No OTP regression cases were run for this deliverable. Section 17 separately reports package-integrity and source-dataset consistency checks performed during the dependency audit.

The matrix contains **286 uniquely identified rows**: 60 reported-baseline rows, 14 known-defect rows, and 212 expansion/system/stress rows. This includes 48 extreme-condition rows (E) and 24 footer/copyright/translation rows (T) added in version 1.5. Several rows group variants that must become separate full fixtures later. This is a document inventory, not a passing-test count.

- **B** rows preserve S1's reported baseline. Some are fragments whose original complete fixtures are unavailable; reproduce them with the original fixture when possible. A new constructed message is not automatically a measured baseline.
- **F** rows capture known defects. Target outcomes are PROPOSED, not approved implementations.
- **U/L/H/C/M/P/X/Y/E/T** rows extend coverage. Current behavior is `?` unless S1 establishes it. Targets are PROPOSED; `OPEN` marks unresolved acceptance policy.
- **A*** means eligible for A only with the stated strong verification context, no contradictory entity, and no unresolved competitor. It never means shape alone authorizes copying.
- **R/M** or **M/R** is a deliberately OPEN policy branch, not a pass criterion. Resolve it before converting that row into an executable acceptance test.

For new fixtures, specify full subject, sender, plain text/HTML, mode, default/history languages, country hints, rules/pack versions, expected raw/canonical code, verdict, reason, selected candidates, and prohibited candidates. For any A outcome assert exactly one intended auto-copy and notification. For M/R assert zero auto-copy. Keep reported-baseline snapshots separate from approved-target assertions so intentional fixes do not erase the historical defect.

### 12.2 Reported baseline: supported and uncertain

| ID  | Fragment / fixture condition                             | Current      | Proposed target / assertion                           |
| --- | -------------------------------------------------------- | ------------ | ----------------------------------------------------- |
| B01 | Eligible verification label + `482`                      | A            | A*, `482`.                                            |
| B02 | Same + `4829`                                            | A            | A*, `4829`.                                           |
| B03 | Same + `48291`                                           | A            | A*, `48291`.                                          |
| B04 | Same + `482901`                                          | A            | A*, `482901`.                                         |
| B05 | Same + `4829013`                                         | A            | A*, `4829013`.                                        |
| B06 | Same + `48290133`                                        | A            | A*, `48290133`.                                       |
| B07 | Qualifying label + `482-901`                             | A            | A*, raw groups 3+3; copy `482901`.                    |
| B08 | Qualifying label + `4829-0133`                           | A            | A*, groups 4+4; copy `48290133`.                      |
| B09 | Qualifying label + `482 901`                             | A            | A*, `482901`; retain space provenance.                |
| B10 | Qualifying label + `AB2002`                              | A            | A*, preserve letters and case.                        |
| B11 | Qualifying label + `A1B2C3`                              | A            | A*.                                                   |
| B12 | Qualifying label + `12AB34`                              | A            | A*.                                                   |
| B13 | Qualifying label + `AB-2002`                             | A            | A*, `AB2002`.                                         |
| B14 | `4rty56` with verification term within ±100 characters   | A            | A*; exact boundary policy tested separately.          |
| B15 | Qualifying label + `A-1-2-3-4`                           | A            | A*, `A1234`; preserve letter-led grammar.             |
| B16 | Bare `482901`, sender `verification@…`                   | A            | OPEN: preserve A or demote sender-only evidence to M. |
| B17 | Bare `482901`, sender `account@…`                        | A            | Same sender-only decision.                            |
| B18 | Bare `482901`, sender `auth@…`                           | A            | Same sender-only decision.                            |
| B19 | Body only `482901`, standalone line; no auth sender      | M            | M.                                                    |
| B20 | Subject only `4829`; no corroboration                    | M            | M.                                                    |
| B21 | Subject only `482901`; no corroboration                  | M            | M.                                                    |
| B22 | `Re: 482901` / `Fwd: 482901` subject; no corroboration   | M            | M; test each prefix independently.                    |
| B23 | Sole content in `div`, `td`, `strong`, `h1`              | M            | M; expand each tag.                                   |
| B24 | Same with `class="otp-code"`                             | M            | M; class alone cannot upgrade.                        |
| B25 | `482901 … expires in 10 minutes`                         | M            | M; don't choose `10`.                                 |
| B26 | `482901 … 有効期限`                                      | M            | M unless separate verification evidence exists.       |
| B27 | `<td>4</td><td>82901</td>` without verification evidence | M → `482901` | M/R OPEN reconstruction policy; never A.              |

### 12.3 Reported baseline: exclusions

| ID  | Example / condition                                                                                                        | Current                | Proposed target / assertion                                              |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------ |
| B28 | `1`, `12` even with a label                                                                                                | R                      | R under current length policy.                                           |
| B29 | `123456789`, `123456789012`                                                                                                | R                      | R; never return a 3–8-character substring.                               |
| B30 | `ABCDEF`, `abcdef`                                                                                                         | R                      | R unless alphabetic extension is approved.                               |
| B31 | `Thanks. 482901 ok`                                                                                                        | R                      | R.                                                                       |
| B32 | `Order 482901`                                                                                                             | R                      | R for this value.                                                        |
| B33 | `Invoice no. 482901`                                                                                                       | R                      | R.                                                                       |
| B34 | `Ref 4rty56`                                                                                                               | R                      | R.                                                                       |
| B35 | Immediate tracking/ticket/transaction/payment/account/member/booking/receipt/shipment/parcel/voucher/promo/SKU/card labels | R                      | R for the labeled entity; expand each label.                             |
| B36 | Immediate amount/total/balance/qty labels                                                                                  | R                      | R; expand each.                                                          |
| B37 | `Tel: 03-1234-5678`                                                                                                        | R                      | R; no fragment returned.                                                 |
| B38 | `Phone: 555-123-4567`                                                                                                      | R                      | R; no fragment returned.                                                 |
| B39 | Full international phone beginning `+48`                                                                                   | R reported as fragment | R; acquire full original fixture.                                        |
| B40 | `2026-10-25`                                                                                                               | R                      | R in ordinary date context.                                              |
| B41 | `25 Oct 2026`                                                                                                              | R                      | R; no day/year fragment.                                                 |
| B42 | `2026年10月25日`                                                                                                           | R                      | R.                                                                       |
| B43 | `20261025`                                                                                                                 | R                      | R under current date policy; explicit OTP override OPEN.                 |
| B44 | `48-29-01`                                                                                                                 | R                      | R baseline; explicit OTP target OPEN.                                    |
| B45 | `14:30`                                                                                                                    | R                      | R.                                                                       |
| B46 | `192.168.1.201`                                                                                                            | R                      | R; never return `168`/`201`.                                             |
| B47 | `$4829`, `£4829`                                                                                                           | R                      | R; expand currency fixtures.                                             |
| B48 | `4829%`, `4829 points`                                                                                                     | R                      | R; expand separately.                                                    |
| B49 | `4829.0133`                                                                                                                | R                      | R; do not join into eight digits.                                        |
| B50 | `1,234,567`                                                                                                                | R                      | R; no subgroup extraction.                                               |
| B51 | `4829 minutes`, `30 ml`                                                                                                    | R                      | R; test each suffix.                                                     |
| B52 | `4829th`, `5am`, `3h ago`                                                                                                  | R                      | R; expand separately.                                                    |
| B53 | Bare `2026`                                                                                                                | R                      | R.                                                                       |
| B54 | Explicit `code 2026` in qualifying context                                                                                 | Accepted reported      | A* if source fixture confirms supported verdict; preserve year override. |
| B55 | `482` as part of larger grouped numeric value                                                                              | R                      | R; retain parent-span relation.                                          |
| B56 | Repeated `Section1` and `Section2` family                                                                                  | R                      | R.                                                                       |
| B57 | `Coupon code SAVE20`                                                                                                       | R                      | R as OTP, regardless of coupon subsystem result.                         |
| B58 | Subject `Weekend sale!`; body `Use code 482901`                                                                            | R                      | R for promotional usage.                                                 |
| B59 | Code only in anchor URL                                                                                                    | R                      | R.                                                                       |
| B60 | Code only in anchor text                                                                                                   | R                      | R baseline; any visible-link policy change OPEN.                         |

### 12.4 Known false-positive regression targets

| ID  | Example / condition                                       | Current        | Proposed target / assertion                                            |
| --- | --------------------------------------------------------- | -------------- | ---------------------------------------------------------------------- |
| F01 | `Postal code 94107`                                       | A              | R; reason postal label.                                                |
| F02 | `Zip code 94107`                                          | A              | R.                                                                     |
| F03 | `PIN code 110001` in source's postal usage                | A              | R; distinguish authentication PIN fixtures.                            |
| F04 | `Postal code 123-4567`                                    | A → `1234567`  | R; raw groups remain 3+4.                                              |
| F05 | Eligible numeric candidate `88-2002`                      | A reported     | M if otherwise anchored; R when known entity/no discovery route.       |
| F06 | Eligible numeric candidate `123-4567`                     | A reported     | Same unequal-group cap.                                                |
| F07 | Eligible numeric candidate `4-82901`                      | A reported     | Same unequal-group cap.                                                |
| F08 | Eligible numeric candidate `4829-01`                      | A reported     | Same unequal-group cap.                                                |
| F09 | `Use code SAVE20 at checkout`                             | A → `SAVE20at` | R; never manufacture `SAVE20at`.                                       |
| F10 | `Your code is 36 cans`                                    | A → `36cans`   | R; label cannot bypass quantity exclusion.                             |
| F11 | Competing `111-222 or 333-444`, source qualifying fixture | A → `333444`   | M, both distinct candidates if UI permits, zero auto-copy.             |
| F12 | Space-joining fixtures yielding `94107zip`                | M/A            | Never return glued token; underlying postal value R in ZIP context.    |
| F13 | Space-joining fixture yielding `4829is`                   | M/A            | Never return glued token; underlying `4829` assessed from raw context. |
| F14 | Space-joining fixture yielding `36cans`                   | M/A            | R for quantity; never return glued token.                              |

### 12.5 Unicode and format expansion

For U01–U08 use explicit local verification intent and no negative entity; copy policy remains OPEN even where canonical mapping is proposed.

| ID  | New fixture                                                                   | Current                     | Proposed target / assertion                                  |
| --- | ----------------------------------------------------------------------------- | --------------------------- | ------------------------------------------------------------ |
| U01 | `OTP: ٤٨٢٩٠١`                                                                 | ?                           | A* eligibility; canonical `482901`, raw retained.            |
| U02 | `OTP: ۴۸۲۹۰۱`                                                                 | ?                           | Same.                                                        |
| U03 | `OTP: ४८२९०१`                                                                 | ?                           | Same.                                                        |
| U04 | `OTP: ৪৮২৯০১`                                                                 | ?                           | Same.                                                        |
| U05 | `OTP: ๔๘๒๙๐๑`                                                                 | ?                           | Same.                                                        |
| U06 | `OTP: ４８２９０１`                                                           | ?                           | Same; no assumption that NFKC policy is globally enabled.    |
| U07 | `OTP: ٠٠٤٨٢٩`                                                                 | ?                           | Canonical `004829`; preserve leading zeroes.                 |
| U08 | Every supported Unicode decimal digit set using a generated six-digit fixture | ?                           | Correct value mapping and span for each pinned data version. |
| U09 | `OTP: 48٢9०1`                                                                 | ?                           | M by proposed mixed-set cap.                                 |
| U10 | `OTP: ①②③④⑤⑥`                                                                 | ?                           | R under proposed non-decimal policy.                         |
| U11 | `OTP: four eight two nine zero one`                                           | ?                           | R; no word-number conversion.                                |
| U12 | `验证码：四八二九零一`                                                        | ?                           | R under spelled/algorithmic-number policy.                   |
| U13 | `OTP: 482 901` with U+00A0                                                    | ?                           | M initially; A* only after separator policy validated.       |
| U14 | `OTP: 482 901` with U+202F                                                    | ?                           | Same, exact separator retained.                              |
| U15 | `OTP: 482–901` with en dash                                                   | ?                           | Same.                                                        |
| U16 | `OTP: 482‑901` with nonbreaking hyphen                                        | ?                           | Same.                                                        |
| U17 | `OTP: 4 8 2 9 0 1`                                                            | ?                           | M initially; never merge unrelated list items.               |
| U18 | Explicit `OTP: 48-29-01`                                                      | ?; bare shape R reported    | OPEN date/group override; keep no A until resolved.          |
| U19 | `OTP: 12`                                                                     | R by reported length policy | R pending length extension.                                  |
| U20 | `OTP: 1234567890`                                                             | R by reported length policy | R, no substring.                                             |
| U21 | `OTP: AB12-CD34`                                                              | ?                           | M pending grouped-alphanumeric grammar.                      |
| U22 | `OTP: АB12` with Cyrillic first letter                                        | ?                           | M/R OPEN; never silently substitute Latin `A`.               |
| U23 | `OTP: 4rTy56`                                                                 | ? for exact case            | A* shape; copied case unchanged.                             |
| U24 | `OTP: O0I1l2`                                                                 | ?                           | Preserve exact characters; no confusable substitution.       |
| U25 | Digits with inserted U+200B zero-width spaces                                 | ?                           | M/R OPEN; no automatic invisible-character repair.           |
| U26 | RTL verification sentence with ASCII digits                                   | ?                           | Preserve logical digit order, accurate highlight.            |
| U27 | Candidate surrounded by bidi controls                                         | ?                           | M/R OPEN; controls cannot silently enter copied value.       |
| U28 | Non-BMP character before a candidate                                          | ?                           | Correct source span under declared offset convention.        |

### 12.6 Language, keywords, and adaptation

Non-English fixtures below are representative tests requiring native review; only the five keyword examples in L01 are reported current coverage.

| ID  | Fixture / setup                                                                                                   | Current                   | Proposed target / assertion                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------- |
| L01 | Each of `認証コード`, `验证码`, `Код`, `رمز`, `Bestätigungscode` with eligible code and source qualifying context | A reported                | Preserve measured fixture; do not assume generic terms always prove OTP.           |
| L02 | `Votre code de vérification est 482901`                                                                           | ?                         | A* after French pack review.                                                       |
| L03 | `Tu código de verificación es 482901`                                                                             | ?                         | A* after Spanish pack review.                                                      |
| L04 | `Seu código de verificação é 482901`                                                                              | ?                         | A* after Portuguese pack review.                                                   |
| L05 | `आपका सत्यापन कोड 482901 है`                                                                                        | ?                         | A* after Hindi pack review.                                                        |
| L06 | `رمز التحقق الخاص بك هو ٤٨٢٩٠١`                                                                                   | ?                         | A* after Arabic phrase/digit/copy policy review.                                   |
| L07 | `验证码：482901` without spaces                                                                                   | ? for exact fixture       | Match local phrase boundary; A* after fixture validation.                          |
| L08 | Mixed English/Japanese message with one clear OTP                                                                 | ?                         | A*; no forced single-language label.                                               |
| L09 | Numeric-only body; no language evidence                                                                           | M baseline for six digits | M; no language-history update.                                                     |
| L10 | Default Hindi + English history; first Arabic verification mail                                                   | ?                         | Discover available Arabic pack locally; cache priority must not make it invisible. |
| L11 | Same mail after Arabic enters history                                                                             | ?                         | Same semantic outcome; measure warm speed separately.                              |
| L12 | Brand/domain resembles a language keyword                                                                         | ?                         | No unsupported language-history update.                                            |
| L13 | Keyword embedded in unrelated longer Latin word                                                                   | ?                         | No spurious positive match.                                                        |
| L14 | Accented/decomposed equivalent localized phrase                                                                   | ?                         | Same keyword match under declared normalization; candidate unchanged.              |
| L15 | Localized postal phrase containing local word for code                                                            | ?                         | R for its own number, not A from embedded positive term.                           |
| L16 | English positive phrase + non-English postal/quantity context                                                     | ?                         | Applicable negative checks still run.                                              |
| L17 | Wrong/unknown standalone language hint                                                                            | ?                         | Does not prevent structural discovery or broader local matching.                   |
| L18 | Unavailable language pack, network disconnected                                                                   | ?                         | No download/API call; incomplete coverage reported as needed.                      |
| L19 | Adversarial one-off messages in many languages                                                                    | ?                         | Bounded/resettable history; no unbounded pack list growth.                         |
| L20 | Fixed message/configuration/pack/state repeated                                                                   | ?                         | Identical offline candidate order, verdict, and reasons.                           |

### 12.7 HTML, message structure, and ambiguity

| ID  | New fixture                                                         | Current             | Proposed target / assertion                                                          |
| --- | ------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------ |
| H01 | Strong OTP label + `<span>482901</span>`                            | ?                   | A* if visible/local; raw-to-text mapping retained.                                   |
| H02 | Strong OTP label + six one-digit table cells in explicit code block | ?                   | M initially; reconstruction-to-A policy OPEN.                                        |
| H03 | Six unrelated table values                                          | ?                   | R as a constructed concatenated code.                                                |
| H04 | `Order 482` in one cell, `901` in another                           | ?                   | Never construct `482901`.                                                            |
| H05 | OTP text split only by inline styling tags                          | ?                   | Preserve word/token identity where provable; no arbitrary word joining.              |
| H06 | `<script>482901</script>` / style content                           | ?                   | R as OTP source; no script execution.                                                |
| H07 | Hidden element contains different code from visible one             | ?                   | Hidden-content policy OPEN; hidden code must not create silent A tie resolution.     |
| H08 | Visible code `482901`, URL has `777888`                             | ?                   | Link value excluded; visible candidate assessed locally.                             |
| H09 | Code only in image alt text                                         | ?                   | M/R OPEN; do not imply OCR support.                                                  |
| H10 | HTML entity-encoded digits in visible block                         | ?                   | Decode through declared parser; preserve span transformations.                       |
| H11 | Malformed/unclosed HTML near code                                   | ?                   | Bounded parse; M or diagnostic if structure cannot be trusted.                       |
| H12 | Same OTP in subject and body                                        | ?                   | One value, multiple provenance records; no duplicate auto-copy.                      |
| H13 | Current`482901`; quoted old `777888`                                | ?                   | Prefer current local evidence if clear; M if unresolved.                             |
| H14 | Strong OTP `482901`; order number `123456` elsewhere                | ?                   | A* for OTP; R for order value.                                                       |
| H15 | Strong OTP in authentication paragraph; sale footer                 | ?                   | A* under proposed local-context design; deliberate change from any global deal veto. |
| H16 | `Your OTP is 482901. Expires in 10 minutes.`                        | ? for exact fixture | A* `482901`; no duration candidate.                                                  |
| H17 | `Use 111222 or 333444 to sign in`                                   | ?                   | M; no order-based A.                                                                 |
| H18 | Same competing values in reverse order                              | ?                   | Still M; display order may change, automatic outcome must not.                       |
| H19 | `Previous code 111222 is invalid. Your new OTP is 333444.`          | ?                   | A* `333444` only if invalidation/local relation is explicitly supported; else M.     |
| H20 | `Enter the code below` followed by an unrelated footer number       | ?                   | Do not cross unrelated block boundaries to manufacture support.                      |

### 12.8 Country and entity disambiguation

| ID  | New fixture / metadata                                            | Current          | Proposed target / assertion                                            |
| --- | ----------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------- |
| C01 | `Postal code 94107`, no country                                   | A baseline       | R without requiring country lookup.                                    |
| C02 | `Your verification code is 94107`, US country hint                | ?                | A*; postcode-shaped value alone must not block OTP.                    |
| C03 | Address block with `123-4567` and explicit country                | ?                | R for postal field; retain metadata provenance.                        |
| C04 | `Your one-time PIN is 110001`                                     | ?                | A* with authentication intent; no global PIN blacklist.                |
| C05 | `PIN: 110001`, no other context                                   | ?                | M if eligible discovery; no A from ambiguous PIN alone.                |
| C06 | Conflicting UI country and address country                        | ?                | Do not force a format guess; local address label governs postal value. |
| C07 | Alphanumeric postcode in address block                            | ?                | R as OTP; country data is optional corroboration.                      |
| C08 | Foreign-country OTP mail despite local user default               | ?                | No hard country restriction on OTP format/language.                    |
| C09 | `Account number 482901` versus `Account verification code 482901` | ? for exact pair | R for first, A* for second; test phrase precedence.                    |
| C10 | Coupon`SAVE20` plus unrelated valid login OTP                     | ?                | R coupon; independently assess OTP.                                    |
| C11 | Equal groups used as a reference: `Order reference 482-901`       | ?                | R; equal grouping is insufficient.                                     |
| C12 | `Verification code 20261025`                                      | ?                | OPEN explicit date-shaped override; no silent policy change.           |

### 12.9 Mode isolation and online contract

| ID  | Scenario                                            | Current | Proposed target / assertion                                                       |
| --- | --------------------------------------------------- | ------- | --------------------------------------------------------------------------------- |
| M01 | Offline mode with API credentials configured        | ?       | Zero AI/API calls; local deterministic path only.                                 |
| M02 | Offline no match                                    | ?       | No online invocation.                                                             |
| M03 | Offline processing/rule error                       | ?       | Explicit diagnostic; no online invocation.                                        |
| M04 | Online mode returns clear valid extraction          | ?       | Online result shown under agreed online verdict policy; no offline extraction.    |
| M05 | Online timeout/network failure                      | ?       | Online error; zero calls to offline extractor.                                    |
| M06 | Online authentication/rate-limit/service failure    | ?       | Online error; any approved retry stays within online mode.                        |
| M07 | Online response malformed or lacks required fields  | ?       | Validation failure, no local rescue extraction.                                   |
| M08 | API invents a code absent from submitted source     | ?       | Reject response or manual/error per online policy; no auto-copy.                  |
| M09 | API returns two conflicting codes                   | ?       | M/error according to online contract; no arbitrary automatic choice.              |
| M10 | User explicitly changes selected mode after failure | ?       | New run uses the newly selected mode; not automatic fallback.                     |
| M11 | Switch mode while earlier API request is pending    | ?       | Late response cannot overwrite newer-mode result; exact cancellation policy OPEN. |
| M12 | Offline language discovery reaches unseen language  | ?       | Stays local; no remote language detection or model download.                      |

### 12.10 Performance, integrity, and invariants

| ID  | Scenario                                                      | Proposed assertion                                                                    |
| --- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| P01 | Cold start versus warm run on minimum hardware                | Record separate latency/memory; enforce budgets once set.                             |
| P02 | Very large body / HTML                                        | Deterministic input/work caps; incomplete scan cannot silently authorize A.           |
| P03 | Thousands of number-like candidates                           | Bound enumeration, ranking, and provenance memory.                                    |
| P04 | Very long alternating dash/space/digit chain                  | Bounded work; no prefix/suffix salvage.                                               |
| P05 | Repeated keywords in many scripts                             | No catastrophic regex/backtracking behavior; no per-candidate full-message explosion. |
| P06 | Extreme HTML nesting / malformed markup                       | Bounded parser behavior; no unbounded recursion/work.                                 |
| P07 | All language packs and country tables installed               | Measure total installed/compressed bytes and peak initialization memory.              |
| P08 | Inspect dependencies and offline runtime traffic              | No model payloads/inference or unexpected network requests.                           |
| P09 | Repeated exact run with frozen adaptation state               | Exact deterministic output including tie display order and reasons.                   |
| P10 | Reorder language cache without changing available evidence    | Same verdict; scheduling must not change semantic acceptance.                         |
| P11 | Add unrelated number in footer                                | Must not steal automatic selection from a clearly local OTP.                          |
| P12 | Add a second equally supported distinct code                  | A becomes M; never a silent automatic tie choice.                                     |
| P13 | Repeat same code across visual blocks                         | Deduplicate without treating copies as independent proof.                             |
| P14 | Change only raw digit script under approved mapping           | Equivalent search value; raw provenance and copy-policy difference retained.          |
| P15 | Normalization changes string length before candidate          | Accurate raw highlight and extracted value.                                           |
| P16 | Diagnostics and adaptation storage inspected                  | No live OTP/body retention by default; bounded metadata only.                         |
| P17 | Candidate M/R result reaches UI                               | Zero automatic copy; M manual affordance and R suppression correct.                   |
| P18 | Supported candidate reaches UI twice through duplicate events | One intended notification/copy per agreed event policy; deduplication semantics OPEN. |

### 12.11 Browser and dataset dependencies

All targets are **PROPOSED** and have not been executed.

| ID  | Scenario                                                                   | Proposed assertion                                                                                                            |
| --- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| X01 | Browser preferences list English; incoming mail is another language        | Preferences prioritize work but cannot gate language coverage or decide mail language.                                        |
| X02 | Mail HTML declares a wrong or missing `lang`                               | Treat declaration as a hint; local content evidence still governs.                                                            |
| X03 | Extension `i18n.detectLanguage` absent, unreliable, or unknown             | Baseline extraction still works without a detector; no mode switch or remote call.                                            |
| X04 | Browser's built-in AI detector is available but its model is not installed | Strict model-free offline path never instantiates it or downloads a model.                                                    |
| X05 | Postal validator recognizes a legitimate OTP's shape/value                 | `Your verification code is 94107` remains eligible; postal validity alone never vetoes it.                                    |
| X06 | Postal package removes spaces/dashes during validation                     | Original candidate groups/separators remain intact in provenance and scoring.                                                 |
| X07 | Package snapshot lacks a country or newly assigned postcode                | Missing data means unknown; explicit postal labels still work, no runtime lookup.                                             |
| X08 | Local dataset version updated with an extension release                    | Record provenance/version, rerun regressions, compare changed verdicts and installed size.                                    |
| X09 | Extension background worker restarts, if the selected platform uses one    | Rebuild/load bounded indexes locally; no unbounded repeated setup or lost adaptation state. Exact lifecycle integration OPEN. |
| X10 | Network disconnected before first extraction after installation            | All required code/data already packaged or installed; correct baseline operation without fetching scripts, packs, or models.  |

### 12.12 Safari, Firefox, JavaScript/TypeScript, and port equivalence

All targets are **PROPOSED acceptance tests** for the confirmed cross-browser requirement. No Safari, Firefox, or Chromium extension was built or run in this document task.

| ID  | Scenario                                                                                                        | Proposed assertion                                                                                                                                                 |
| --- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Y01 | Same complete corpus and frozen state in Chromium, Firefox/Gecko, and Safari/WebKit                             | Identical core candidates, canonical values, verdicts, reason identifiers, and deterministic ordering. Presentation capabilities are checked separately.           |
| Y02 | Safari has no `i18n.detectLanguage`                                                                             | Full baseline extraction still works locally; no download, online switch, or reduced core format support.                                                          |
| Y03 | Firefox exposes a CLD detector but strict model-free mode is selected                                           | Detector is not invoked; availability must not silently change the policy.                                                                                         |
| Y04 | Browser preferences differ while message, available packs, and explicit extraction configuration are held fixed | Preferences may reorder scanning but cannot change the semantic result after required checks complete.                                                             |
| Y05 | Unicode property support/data differs between minimum browser versions                                          | Pinned tables/approved build transformation preserve declared character coverage; unsupported syntax cannot prevent extension startup.                             |
| Y06 | Required feature is genuinely absent on a proposed minimum version                                              | Produce an explicit unsupported-version finding and fix the compatibility plan; do not silently narrow accuracy.                                                   |
| Y07 | Shared core runs without `window`, DOM, Node.js, or extension globals                                           | Core consumes prepared data and returns decisions; browser interaction stays in adapters.                                                                          |
| Y08 | HTML preparation occurs in different supported browser contexts                                                 | Equivalent prepared blocks, raw mappings, and boundaries; no cross-cell candidate fabrication.                                                                     |
| Y09 | Background context unloads/restarts on Safari, Firefox, or Chromium                                             | Bounded state restores correctly; no duplicate copy, missing configuration, or remote reinitialization.                                                            |
| Y10 | Namespace/callback/Promise API differences                                                                      | Adapter produces the same result contract and handles errors consistently.                                                                                         |
| Y11 | Candidate is supported but clipboard action is unavailable or denied                                            | Extraction result remains intact; no false claim that copying succeeded. Manual copy remains possible under the agreed UI policy.                                  |
| Y12 | Notification capability differs or action fails                                                                 | Extraction and copy outcome are reported separately; capability failure cannot alter the candidate verdict.                                                        |
| Y13 | Built package inspected for each target                                                                         | Runtime JS/data are locally packaged, no Node built-ins, remote executable imports, or unexpected native/model dependency.                                         |
| Y14 | JS/TS port compared with upstream rule fixtures                                                                 | Equivalent supported behavior; intentional deviations documented with their reason and tests.                                                                      |
| Y15 | Java/native regex converted to ECMAScript                                                                       | Full-match/partial-match, anchors, Unicode digits, case, escaping, and whitespace semantics explicitly tested.                                                     |
| Y16 | Same port fixtures on all three engines                                                                         | No engine-dependent acceptance or normalization caused by the port.                                                                                                |
| Y17 | Postal helper normalizes its own input                                                                          | Raw OTP groups/separators and copy representation remain unchanged.                                                                                                |
| Y18 | Upstream dataset or port version changes                                                                        | Reproducible generation, provenance/license records, corpus diff, and per-target size/performance review.                                                          |
| Y19 | Minimum supported browser and current release for each target                                                   | Core and packaged-extension checks pass in actual browsers; an engine-only test is not sufficient extension certification.                                         |
| Y20 | Safari mobile / Firefox Android if later included in supported platforms                                        | Run platform-specific lifecycle, permission, clipboard, notification, offline-first-run, and resource checks before claiming support. Mobile support remains OPEN. |

### 12.13 Extreme-condition and resource stress matrix

All targets below are **PROPOSED** for the resource profile in Section 18. No stress runs have been performed. Apply every applicable row to actual Chrome, Firefox, and Safari extension packages, on the version/device configurations in Section 18.5. Each boundary test includes limit minus one, exactly the limit, and limit plus one in the declared unit.

| ID  | Stress case                                                                                     | Required outcome / evidence                                                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E01 | Subject at 1,024 UTF-16-unit boundary                                                           | Within limit remains eligible; oversize returns an input-limit diagnostic, no automatic copy, no silent prefix-only acceptance.                                      |
| E02 | Sender metadata at 512-unit boundary                                                            | Same explicit boundary handling; never accept sender-derived evidence from a silently cut local part.                                                                |
| E03 | HTML at 1,048,576 UTF-8 bytes, including multibyte text                                         | Byte accounting is correct before expensive parsing/copies; oversized 2 MiB and 10 MiB inputs are rejected conservatively.                                           |
| E04 | Prepared visible text at 262,144 UTF-16 units                                                   | Count supplementary characters as two UTF-16 units; record incomplete preparation when cap is exceeded.                                                              |
| E05 | 20,000 parsed nodes, including implicitly created nodes                                         | Enforce the node budget; release partial tree on exceed; never auto-copy from a partial parse.                                                                       |
| E06 | HTML nesting depth 128                                                                          | Root-depth convention is consistent; excessive nesting stops safely with a resource diagnostic.                                                                      |
| E07 | 128 attributes on a single element                                                              | Over-budget attribute collection cannot lead to an accepted automatic result. Record where the selected parser can enforce the check.                                |
| E08 | 20,000 attributes across the message                                                            | Bound aggregate attribute work and retained structures.                                                                                                              |
| E09 | One attribute value at 8,192 UTF-16 units                                                       | Reject over-budget input structure; preserve no oversized attribute in diagnostics.                                                                                  |
| E10 | One continuous 100,000-digit value                                                              | No 3–8-digit substring salvage; work remains bounded by admitted input and span-count policy.                                                                        |
| E11 | 4,096 numeric-like spans                                                                        | Over-cap work returns incomplete, not a guessed winner from the scanned prefix.                                                                                      |
| E12 | 128 otherwise eligible candidate occurrences                                                    | Occurrence cap is distinct from deduplication; repeated values do not authorize ignoring unseen suffix content.                                                      |
| E13 | 32 distinct eligible values                                                                     | No automatic selection if the distinct-value cap is exceeded.                                                                                                        |
| E14 | 4,096 keyword/entity match events                                                               | Stop without dropping excess negative matches and continuing toward A.                                                                                               |
| E15 | 4,096 candidate/context associations                                                            | No quadratic scan or silent omission of conflicting evidence.                                                                                                        |
| E16 | More than five manual candidates or output over 65,536 UTF-8 bytes                              | Show bounded candidate list with remaining-count notice; bound snippets. If essential result fields cannot fit, report an output-limit error and suppress auto-copy. |
| E17 | Repeated verification and postal keywords through a near-limit body                             | Bounded matching; repeated wording is not independent evidence; no catastrophic pattern behavior.                                                                    |
| E18 | 100,000-character separator/letter/digit chain                                                  | Bounded scan, no arbitrary joining, no candidate assembled from the last convenient eight characters.                                                                |
| E19 | Near-limit malformed HTML with unmatched tags/comments                                          | No browser execution/rendering of supplied markup; parser containment, node/depth limits, and cleanup demonstrated.                                                  |
| E20 | Bidi controls, zero-width separators, mixed digit sets, and confusable letters                  | Preserve provenance and existing uncertainty caps; no invisible repair or character substitution enabling automatic copy.                                            |
| E21 | CRLF, lone surrogates, entities, combining marks, and non-BMP prefix characters                 | Correct declared-unit counters and raw span mapping; no crash or corrupted copied value.                                                                             |
| E22 | Declared Unicode 18 digits/scripts absent from a browser's native tables                        | Pinned data behavior remains consistent; unsupported native syntax cannot prevent extension startup.                                                                 |
| E23 | Default/history language differs from every local phrase in the message                         | Broader local checks still run; no reliance on language preferences as a hard gate; unknown semantics stay uncertain.                                                |
| E24 | Cold pack/index load or cache eviction during extraction                                        | No network/model download; required checks cannot be silently skipped to stay within cache limits.                                                                   |
| E25 | Deliberately non-returning parser/matcher test double                                           | Independent controller cancels the execution context at the watchdog; no same-thread timer claim; discarded late results cannot copy.                                |
| E26 | Busy main thread, throttled timers, sleeping tab, or delayed callback                           | On resumption recheck deadline and request revision before side effects; no claim of an exact real-time deadline while the browser is suspended.                     |
| E27 | Background process unloads during a job                                                         | Mark job incomplete/interrupted; restore only bounded configuration/history; no stale automatic replay.                                                              |
| E28 | Message changes or navigation occurs before result delivery                                     | Epoch/revision mismatch invalidates the result; newest message cannot receive the previous message's OTP.                                                            |
| E29 | DOM changes 100 times/second                                                                    | Coalesce/debounce; after the stability deadline return unstable-source status; bound rescan frequency and queue growth.                                              |
| E30 | One active job plus four queued requests, then further submissions; waiting age around 5,000 ms | Queue-full/expired responses are explicit; pending entries retain descriptors, not unbounded copies of bodies.                                                       |
| E31 | Repeated identical events and browser restart                                                   | At most one intended copy/notification for the same event revision; idempotency metadata is bounded and contains no OTP text.                                        |
| E32 | Cancellation, worker exception, or host out-of-memory termination                               | No automatic success or cross-mode recovery; release owned references and report processing failure when possible.                                                   |
| E33 | Thirty-minute / 10,000-job soak with mixed sizes and languages                                  | No cap growth, unbounded listener accumulation, duplicate action, or retained message/code data; memory gates and all completion/error counts reported.              |
| E34 | Idle/peak memory profiling on each target                                                       | Meet +16 MiB settled idle and +64 MiB peak feature-memory targets in the defined harness; do not report missing memory telemetry as a pass.                          |
| E35 | Warm small-message and maximum-admitted-message latency cohorts                                 | Meet p95/p99 gates on each target/device profile; timeouts are counted, not removed from timing statistics.                                                          |
| E36 | One hundred genuine cold initializations                                                        | Meet cold latency gates with no hidden prewarming; track data/parser initialization separately.                                                                      |
| E37 | Source-data or cache corruption / version mismatch                                              | Invalidate affected data, report unavailable coverage, no API rescue and no automatic verdict from incomplete required checks.                                       |
| E38 | Code returned just before deadline but copy is delayed past deadline                            | Revalidate current request and original deadline at the final side-effect boundary; no expired automatic action.                                                     |
| E39 | Clipboard unavailable/denied or notification call fails                                         | Report action failure separately; no false successful-copy claim and no retry loop.                                                                                  |
| E40 | Offline selected, translation/API facilities installed and credentials present                  | Zero translation, detector-model, AI API, or external-postcode requests initiated by extraction.                                                                     |
| E41 | Online timeout at 15 seconds or response arriving later                                         | Cancel locally, discard late output, no offline extractor call and no automatic retry.                                                                               |
| E42 | Online request over 65,536 UTF-8 text bytes or provider's smaller limit                         | Explicit input-limit error; no silent clipping, translation, or mode crossover.                                                                                      |
| E43 | Online response over 32,768 bytes, invalid schema, or invented code                             | Invalid-response/response-limit diagnostic; no local rescue extraction and no automatic copying.                                                                     |
| E44 | Package payload exceeds 1.5 MiB raw or 512 KiB compressed                                       | Release gate fails; do not silently remove languages/negative guards to claim size compliance.                                                                       |
| E45 | Footer-heavy mail with many address, legal, phone, and year values                              | Candidate-local filtering; bottom position and copyright cues cannot determine OTP status on their own.                                                              |
| E46 | Valid current OTP plus near-identical old OTP in quotation/history                              | Current-source association must be clear; otherwise manual ambiguity, not order-based selection.                                                                     |
| E47 | User independently enables/disables browser translation during extraction                       | Stable source snapshot or invalidated result; zero duplicate action and no model/API invocation by the extension.                                                    |
| E48 | Same full corpus, data, configuration and state on all three engines                            | Complete core results agree; distinguish resource interruption from a completed semantic verdict; publish every disagreement.                                        |

### 12.14 Footer, copyright, postcode, and translation hypotheses

Targets are **PROPOSED** under Section 19. A* still requires otherwise sufficient local verification evidence, full required checks, and no unresolved competing code. Percentage/copyright rules are new hypotheses, not measured current behavior.

| ID  | Fixture / perturbation                                                                                                          | Proposed target / assertion                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T01 | Explicit `Postal code 94107` in last 5% of a long current message                                                               | R by the local postal label, independently of its tail position.                                                                                                                 |
| T02 | Same postal phrase at the beginning or middle                                                                                   | Still R; postal rejection must not depend on a footer heuristic.                                                                                                                 |
| T03 | Eligible standalone numeric candidate in last 5%, no other meaning                                                              | M; bottom position alone cannot turn it into a postcode.                                                                                                                         |
| T04 | Explicit `Your verification code is 482901` in the final 1%                                                                     | A*; tail position alone cannot demote a clearly bound OTP.                                                                                                                       |
| T05 | `Copyright © 2026` / equivalent decoded `&copy;`                                                                                | Reject the year value under year/legal context; equivalent source mapping retained.                                                                                              |
| T06 | `© 2026 Company. Your verification code is 482901.`; repeat with explicitly labeled OTP `2026`                                  | A* for the OTP occurrence; reject only the legal-year occurrence. Never transfer a negative entity label between equal-valued occurrences or reject every value after copyright. |
| T07 | Business/address block, postcode-shaped number, copyright nearby, but no explicit postal label or strong authentication meaning | M at most when the number has an eligible discovery route; no location-only hard R or A.                                                                                         |
| T08 | Explicit one-time PIN `110001` after a copyright block                                                                          | A* if local verification relation is clear; shared postal shape cannot veto it.                                                                                                  |
| T09 | Candidate carries both a direct OTP label and a conflicting local postal label                                                  | M for unresolved semantic conflict; no automatic copy.                                                                                                                           |
| T10 | Current-body length 399 versus 400 UTF-16 units                                                                                 | Tail-percentage feature disabled below 400; local intent/entity rules remain active on both.                                                                                     |
| T11 | Candidate midpoint immediately below, exactly at, and above 95%                                                                 | Flag boundary follows Section 19's exact formula; no verdict based on boundary alone.                                                                                            |
| T12 | Configured tail percentage 1, 5, 10, or 25                                                                                      | Only weak tail flag changes as specified; clear OTP/postal cases retain their decisions.                                                                                         |
| T13 | Percentage config 0, 26, NaN, fraction, or malformed value                                                                      | Reject invalid setting, report config issue, retain last valid setting or default 5; no hidden broadening.                                                                       |
| T14 | Add trailing whitespace, hidden padding, or webmail chrome/footer                                                               | Coordinate uses the declared normalized current-body view; those additions cannot manufacture tail evidence.                                                                     |
| T15 | Old quoted message contains long address/copyright material                                                                     | Exclude confidently identified quotations from current-body coordinate; unclear quote boundaries do not lend current OTP evidence.                                               |
| T16 | Candidate in current message; unrelated copyright in a distant block                                                            | No copyright-proximity flag beyond declared block/distance window.                                                                                                               |
| T17 | Copyright marker placed before most of the email by an adversarial sender                                                       | No global “everything below is footer” rule.                                                                                                                                     |
| T18 | Sender wraps the whole message in an HTML `footer` element                                                                      | Structural footer flag remains weak; does not suppress a clearly labeled OTP.                                                                                                    |
| T19 | Reviewed localized postal/copyright phrasing in a mixed-script footer                                                           | Same candidate-local behavior; no assumption that English `code` is the only positive or negative term.                                                                          |
| T20 | Viewport resize, zoom, scroll position, RTL layout, or CSS reflow                                                               | Logical text coordinate and completed core verdict remain unchanged.                                                                                                             |
| T21 | Browser translation unavailable, disabled, or unsupported for the language                                                      | Baseline extraction unaffected; no automatic translation or request to install a model.                                                                                          |
| T22 | Original message available while browser displays its translation                                                               | Extract from original source snapshot; preserve original digits/case/grouping and source spans.                                                                                  |
| T23 | Only a known translated view is available; translation changes `SAVE20`, a postal label, or digit spacing                       | Record translated-source provenance and M ceiling for eligible candidates; no automatic promotion from translated meaning or repaired digits.                                    |
| T24 | User toggles translate/original repeatedly during a pending job                                                                 | Suppress stale/duplicate actions; translation is never invoked by extraction and never acts as an offline/online fallback.                                                       |

## 13. Unresolved decisions register

All entries are **OPEN**. Recommendations indicate a direction for review, not authorization to implement.

| ID  | Decision / missing fact                                                                                | Recommendation / needed evidence                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D01 | Exact current source, function boundaries, rule order, signatures, and return types                    | Inspect the implementation and bind S1 cases to full fixtures before migration.                                                                                                                                                            |
| D02 | Full list and quality of the 16 language packs and negative translations                               | Produce a manifest; add native review and per-language false-positive fixtures.                                                                                                                                                            |
| D03 | Validation of proposed accuracy and action gates                                                       | Section 18.6 sets exact proposed finite-corpus/held-out gates; corpus acquisition, review, and measured achievability remain OPEN.                                                                                                         |
| D04 | Retain 3–8 limit or add short/long codes                                                               | Preserve baseline initially; extend only with issuer evidence and entity-conflict tests.                                                                                                                                                   |
| D05 | Alphabetic-only and non-Latin alphanumeric OTPs                                                        | Keep pure letters R; define extension and confusable policy separately.                                                                                                                                                                    |
| D06 | Raw versus canonical Unicode copy                                                                      | Keep both representations; choose explicit copy policy with issuer compatibility tests.                                                                                                                                                    |
| D07 | Final digit/separator policy and runtime integration                                                   | Section 17 selects Unicode 18.0.0 source data. Copy semantics, permitted separators, and browser integration tests remain OPEN.                                                                                                            |
| D08 | Unequal groups, one-digit groups, and 2+2+2 override                                                   | M for unexplained new reconstruction; preserve current R date behavior until decided.                                                                                                                                                      |
| D09 | Full-date-shaped values explicitly labeled OTP                                                         | Do not infer the year override applies to dates; decide precedence explicitly.                                                                                                                                                             |
| D10 | Sender-only automatic acceptance                                                                       | Consider M unless stronger content/trust evidence exists; source does not establish authenticated sender metadata.                                                                                                                         |
| D11 | Exact positive/negative thresholds, scoring weights, and tie margin                                    | Calibrate on labeled fixtures; avoid undocumented constants.                                                                                                                                                                               |
| D12 | Context units and windows; cross-line/block links                                                      | Define offsets and relationship rules; benchmark against current 75/±100-character routes.                                                                                                                                                 |
| D13 | Mandatory language ID                                                                                  | Start without it; add only a model-free optional hint if measured benefits justify cost.                                                                                                                                                   |
| D14 | Adaptive-history evidence and implementation                                                           | R1 selects 32 history entries, eight hot packs, and a serialized-cache cap. Admission/eviction semantics and coverage-preserving integration still require implementation and testing.                                                     |
| D15 | Pack shipping, loading, offline availability, and updates                                              | Keep runtime offline; decide bundled breadth and updates before promising coverage.                                                                                                                                                        |
| D16 | Remaining country/postal gaps and conflicts                                                            | Section 17 selects and audits a Google/libaddressinput source snapshot plus ISO inventory. Assignment-level directory completeness, missing patterns, and country-hint conflicts remain OPEN.                                              |
| D17 | HTML joining, hidden text, alt text, links, and quoted history                                         | Preserve structure and current link-only exclusion; review new routes separately.                                                                                                                                                          |
| D18 | Replace whole-message deal veto with local-context arbitration                                         | Recommended to preserve real OTPs in mixed mail; validate against promotion regressions.                                                                                                                                                   |
| D19 | Multi-candidate UI                                                                                     | Prefer showing distinct M candidates with reasons; define behavior if UI can display only one.                                                                                                                                             |
| D20 | Feasibility and validation of exact resource profile                                                   | Section 18 defines proposed R1 limits, device profiles, and timing/memory/payload gates. No measurements prove compliance; minimum supported browser/OS versions remain to be finalized.                                                   |
| D21 | Online provider, schema, token accounting, and confidence policy                                       | R1 supplies request/response/deadline/concurrency limits and zero automatic retries. Provider-specific stricter limits and response semantics remain OPEN; no-fallback boundary persists.                                                  |
| D22 | Shared online validation versus independent extraction                                                 | Permit basic source/schema validation provisionally; do not import offline verdict logic implicitly.                                                                                                                                       |
| D23 | Error/no-match/incomplete-coverage presentation                                                        | Distinguish states internally; agree concise user-facing behavior.                                                                                                                                                                         |
| D24 | Diagnostic retention, logging, and duplicate notification/copy semantics                               | Keep secrets out of logs; define lifecycle and deduplication.                                                                                                                                                                              |
| D25 | Minimum versions, supported OS/mobile platforms, and content/background execution contexts             | Chrome, Firefox, and Safari are confirmed targets. Inventory the real manifest and runtime. Do not assume identical extension features or a universal background-service-worker configuration.                                             |
| D26 | Whether a browser-provided statistical classifier is allowed despite the strict no-local-model wording | Not enabled in this proposal. Keep model-free extraction functional; separately assess extension CLD only if this policy is deliberately changed.                                                                                          |
| D27 | Production packaging and update ownership for the selected postal data                                 | Section 17 chooses the inspected 252-entry upstream snapshot with an application-owned JS/TS adapter, not an external postal validator. Exact source pin is recorded; final generated bundle size and future update ownership remain OPEN. |
| D28 | JavaScript versus TypeScript authoring/build details and browser adapters                              | JS/TS runtime approach is confirmed; recommend TypeScript source compiled to baseline-compatible JavaScript, with the final toolchain chosen after inspecting the project.                                                                 |
| D29 | Semantics and verification of the selected metadata adapter                                            | Section 17 chooses data extraction plus a narrow JS/TS adapter, with no full native library port. Regex behavior, provenance preservation, and cross-engine tests remain to be implemented and verified.                                   |
| D30 | Native Safari packaging and browser-store release work                                                 | Keep the extraction core in JS/TS; account separately for Safari's packaging/container requirements. This task does not build, sign, publish, or certify a browser extension.                                                              |
| D31 | Validation of footer-position/copyright hypotheses                                                     | Section 19 defines default 5%, configurable 1–25%, minimum size, local proximity, and weak-effect rules. Validate T01–T24 before enabling new ambiguity caps; do not turn position into a hard postcode classifier.                        |
| D32 | Original-source access when the user translates a page                                                 | Translation remains optional/deferred and is never invoked by extraction. Verify source provenance; a known translated-only view cannot supply automatic-copy evidence.                                                                    |
| D33 | Cancellable bounded parser integration on every target                                                 | Prove execution-owner/worker/lifecycle support, parser counting hooks, and memory containment. A timer beside a blocking parser is insufficient; no browser support claim without those tests.                                             |

## 14. Review and later implementation entry criteria

**PROPOSED sequence, with no implementation performed here:**

1. Validate this document's REPORTED CURRENT tables against source code and exact original fixtures. Correct discrepancies without rewriting them as confirmed facts.
2. Resolve format/copy, grouping, entity-precedence, sender-only, and ambiguity decisions that affect automatic acceptance.
3. Approve the candidate/provenance contract, independent-mode boundary, language-pack strategy, and initial resource budgets.
4. Convert the selected regression rows into full fixtures with one unambiguous target per case; keep unresolved rows pending.
5. Establish baseline correctness, cold/warm performance, bundle size, and memory on the minimum hardware.
6. In a separate implementation task, migrate incrementally, rerun reported baselines and approved fix targets, and document every intentional verdict change.

Completion for that later task should require: no mode crossover; no local model; no unexplained automatic tie; fixed postal/glued-word regressions; preserved raw candidate provenance; declared language/Unicode coverage; and measured compliance with approved resource limits. These are proposed acceptance criteria, not a claim that the current implementation meets them.

## 15. Libraries, datasets, and browser-extension features

**Research date:** 25 October 2026. **CONFIRMED, S5/S6:** Browser extension with required Safari/WebKit and Firefox support and a JS/TS implementation approach. **PROPOSED:** Reuse established internationalization and postal-format data instead of manually maintaining every digit, locale, or postcode pattern. Keep application-specific OTP intent and ambiguity rules explicit. No packages were installed and no browser capability was tested in this task.

### 15.1 What is actually needed

The recommended initial dependency plan is:

1. **Browser preference hints:** Read the user's preferred language list/UI locale where available, with the explicit application preference taking priority. Combine with English and validated language history.
2. **Unicode handling:** Reuse the browser's supported Unicode normalization/property mechanisms plus pinned digit-value data where needed. Verify minimum-version support; do not build an entire internationalization stack from scratch.
3. **A small local country/postal-format table:** Reuse an established validator or derive a versioned metadata subset. This helps interpret a nearby address field, not decide whether an arbitrary number is an OTP.
4. **Reviewed OTP and non-OTP phrase packs:** Maintain the application-specific semantic phrases, precedence, and regressions. General locale/country data is not a ready-made OTP detector; do not assume it contains translated authentication phrases.
5. **No required standalone language detector at first:** Use direct phrase/script evidence. Browser-provided detection remains an optional, separately evaluated enhancement; it must not become a single point of failure.

This is a proposed allocation of responsibilities, not a final package selection. Exact installed dependencies and the target browser compatibility floor remain unknown. Section 16 adds the cross-browser requirement; no feature described here may make Safari or Firefox dependent on a Chromium-only facility.

### 15.2 What the browser and OS can provide

| Capability                                                                     | Verified reference finding                                                                                                                                                                                                                                                                                                                                                                                                                            | Fit and proposed use                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `navigator.language` / `navigator.languages`                                   | The HTML standard defines preferred language tags, ordered by preference. This is user preference, not identification of the current email. [HTML standard](https://html.spec.whatwg.org/multipage/system-state.html#language-preferences).                                                                                                                                                                                                           | Good starting hints; no text classifier needed. Reprioritize after preference changes.                                                                                                                                                                    |
| Extension `i18n.getUILanguage` / `getAcceptLanguages`                          | Chromium extension APIs expose UI language and accepted languages as distinct concepts. [Chrome extension i18n](https://developer.chrome.com/docs/extensions/reference/api/i18n).                                                                                                                                                                                                                                                                     | Prefer these where appropriate to the actual extension context. Do not infer message language or postal country with certainty.                                                                                                                           |
| Extension `chrome.i18n.detectLanguage` / Firefox `browser.i18n.detectLanguage` | These APIs use CLD. Mozilla's compatibility data lists Firefox support and Safari non-support. [Chrome extension i18n](https://developer.chrome.com/docs/extensions/reference/api/i18n#method-detectLanguage), [Mozilla API documentation](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/i18n/detectLanguage), [compatibility source](https://github.com/mdn/browser-compat-data/blob/main/webextensions/api/i18n.json). | Optional investigation only. Not available as a Safari baseline and not enabled under the strict no-model policy. Do not equate this API with the newer `LanguageDetector`.                                                                               |
| Newer web `LanguageDetector`                                                   | Chrome documents a locally run language model and possible first-use model download. [Chrome Language Detector](https://developer.chrome.com/docs/ai/language-detection).                                                                                                                                                                                                                                                                             | Exclude under current strict no-local-model policy, even if already present in the browser. A browser-owned model still uses local resources. Do not assume availability in an extension context.                                                         |
| Mail/document `lang` declarations                                              | An incoming message can provide a language hint, but this draft does not verify how the existing mail parser exposes it.                                                                                                                                                                                                                                                                                                                              | Use as declared metadata, not trusted language proof. Do not confuse the webmail page's UI language with the opened message's language.                                                                                                                   |
| Windows Extended Linguistic Services                                           | Microsoft documents native language and script detection; language detection checks scripts and ranks languages using a proprietary algorithm. [Microsoft Language Detection](https://learn.microsoft.com/en-us/windows/win32/intl/microsoft-language-detection).                                                                                                                                                                                     | A native Windows API is not assumed callable from an ordinary browser extension. Adding a native companion would enlarge scope; model-free implementation and cross-version repeatability are not established. Not recommended for the initial extension. |

**Important policy distinction:** Offline and deterministic operation do not automatically imply model-free operation. CLD2 is documented as a probabilistic classifier and CLD3 as a neural model. This does not prove which implementation a specific browser version uses. The present strict constraint excludes importing either as a local detector by default. [CLD2](https://github.com/CLD2Owners/cld2), [CLD3](https://github.com/google/cld3).

### 15.3 Reusable data/library shortlist

This is the earlier candidate shortlist, retained to explain the alternatives. **Section 17 supersedes it with an exact selected dependency set and measured audit.** The shortlist itself is not a claim of complete coverage, installation, or benchmarked performance.

| Candidate                                   | What it provides                                                                                                                                                                                                                                                                                 | Proposed disposition and limitations                                                                                                                                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unicode UCD and CLDR / `cldr-json`          | Standard character properties and structured internationalization data. [UCD](https://www.unicode.org/reports/tr44/), [CLDR JSON](https://github.com/unicode-org/cldr-json).                                                                                                                     | Reuse browser facilities first; bundle only required, pinned data slices. CLDR is a locale-data source, not an OTP-intent classifier. Full-dataset size is not justified yet.                                                                                                                      |
| Google `libaddressinput` metadata           | Address fields and country postal-format metadata. Its documentation describes country-level postal regexes and subregion prefix checks. [Project](https://github.com/google/libaddressinput), [metadata description](https://github.com/google/libaddressinput/wiki/AddressValidationMetadata). | Preferred data-source candidate for a generated offline format table. The full C++/Java libraries are not the default browser-extension dependency. Acquire/pin needed metadata during release preparation, not per-message extraction. This is not a complete directory of assigned postal codes. |
| `validator.js` narrow `isPostalCode` module | Country-specific pattern validation; source is a table of regular expressions with locale selection. [Project](https://github.com/validatorjs/validator.js), [validator source](https://github.com/validatorjs/validator.js/blob/master/src/lib/isPostalCode.js).                                | Practical alternative, especially if already in the extension. Measure the narrow import and audit target-country rules; do not import every validator unnecessarily. A pattern match is not proof of postal meaning or actual postal assignment.                                                  |
| `postal-codes-js`                           | JavaScript postal validation; its documentation says spaces and dashes are removed during validation. [Project](https://github.com/Cimpress-MCP/postal-codes-js).                                                                                                                                | Evaluate only if its release/source/data freshness and target coverage are acceptable. Keep its normalized validation result separate from OTP provenance; never let it erase the raw grouping used by scoring. A package name or broad coverage claim does not establish current data.            |
| GeoNames downloadable postal data           | Separate postal-code files, useful when actual code-to-place lookup is required. [Download index and readme](https://www.geonames.org/export/zip/).                                                                                                                                              | Optional later source, not initially needed for OTP extraction. Audit per-country freshness/completeness, licensing, and package size. A worldwide directory costs more maintenance and still cannot prove that a matching number is not an OTP.                                                   |
| `franc` / `franc-min`                       | Local language identification with script/trigram data; its project warns about small samples. [Project](https://github.com/wooorm/franc), [implementation](https://github.com/wooorm/franc/blob/main/packages/franc/index.js).                                                                  | Not part of the strict model-free proposal. Smaller statistical profiles differ from an LLM, but are still classification data, not an OTP keyword dictionary. Reconsider only if the no-model policy changes and short-mail benefit is measured.                                                  |
| `libpostal`                                 | A statistical address parser/normalizer with trained models. [Project](https://github.com/openvenues/libpostal).                                                                                                                                                                                 | Exclude under the current constraint. It is different from Google's `libaddressinput` metadata; the similar names should not cause accidental selection.                                                                                                                                           |

**CLDR postcode caveat:** CLDR's old `postalCodeData` / `postCodeRegex` structures are deprecated; its documentation points to `libaddressinput` instead. Do not choose an old CLDR postal table merely because other CLDR data is useful. [CLDR deprecated structures, Annex A.16](https://www.unicode.org/reports/tr35/).

### 15.4 Postal format, directory membership, and message meaning

These are three separate checks:

| Check                | Question answered                                                                               | What it cannot decide                                                                    |
| -------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Format               | Could this string have the shape of a postcode for this country?                                | Whether the code is assigned, or whether this message uses it as postal data.            |
| Directory membership | Does a chosen dataset list this postal value?                                                   | Whether the same digits are a valid OTP in the present message.                          |
| Local context        | Does the message bind this candidate to an address, authentication request, order, or quantity? | Postal assignment without a directory; exact issuer acceptance without further evidence. |

**PROPOSED:** Use context first and country formats as corroboration. `Postal code 110001` should be excluded without searching a massive PIN directory; `Your verification code is 110001` should remain eligible even if the digits are also an assigned postal code. A postal helper must never become a global numeric blacklist.

### 15.5 Updated datasets while keeping extraction offline

**PROPOSED release workflow:** Obtain selected upstream snapshots during development/release preparation; record source URL, upstream version or retrieval date, checksum, relevant license/attribution, supported countries/languages, and generated output size. Include the validated slice in the extension package. Run dataset-difference and OTP regressions before shipping an update.

Runtime extraction then reads packaged local data, including on the first run without a network connection. Normal extension updates can deliver newer data through the distribution mechanism; the exact release/update process is OPEN. Do not promise that an offline installation automatically has the latest assignments. Automatic per-message fetching, remote script imports, language-model downloads, and postcode API lookups are not part of this proposal. Release-time research/data preparation is not online extraction or a fallback between modes.

Prefer one postal-data source of truth. Installing multiple validators rarely creates reliable consensus because they may share upstream data or disagree on normalization. Track changes and regressions rather than treating “two libraries said yes” as independent evidence.

### 15.6 Recommended decision for the first extension design

**PROPOSED, refined by Section 17:** Start with browser language preferences + Unicode handling + reviewed localized phrase packs + one local postal-format source. The data audit in Section 17 selects the generated `libaddressinput` metadata route and rejects `validator.js` as the global postal source. Keep language identification optional. Add neither a worldwide postcode directory nor a local classifier until a measured gap justifies it and the applicable constraints permit it.

The remaining application work is the OTP-specific logic: preserve groups and boundaries, bind local intent, prevent postal/quantity/promotion false positives, rank candidates, and avoid automatic ambiguity. External datasets support these decisions; they do not replace them.

## 16. Cross-browser JavaScript/TypeScript design and library porting

### 16.1 Required support versus verified compatibility

**CONFIRMED, S6/S7:** Chrome/Chromium, Firefox/Gecko, and Safari/WebKit must be supported. The eventual extractor must use JavaScript/TypeScript. **PROPOSED:** Share one extraction implementation across all three browser families. Required support is a design obligation, not a statement that the present extractor has passed those environments.

Safari/WebKit, Firefox/Gecko, and Chromium are separate compatibility targets. A successful Chromium test or a generic WebKit engine run does not demonstrate that a packaged Safari extension works. Minimum versions, Firefox ESR inclusion, Safari on macOS versus iOS/iPadOS, and Firefox Android are OPEN. Do not advertise mobile support before selecting and testing it.

| Component                       | Proposed shared responsibility                                                                                                           | Browser-specific boundary                                                                                                                          |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core extraction/evidence engine | Pure JS/TS logic over prepared message records; candidate provenance, digit mapping, keyword matching, entities, scoring, and ambiguity. | No `chrome` / `browser` calls, native OS calls, Node.js modules, clipboard, network, or DOM dependency in the core.                                |
| Message preparation             | Shared rules for blocks, spans, links, quotes, and normalization.                                                                        | DOM/mail integration in an appropriate document context or a bundled parser; do not assume every background context provides a DOM.                |
| Local resources                 | Same pinned Unicode tables, keyword packs, country metadata, and ported utility behavior.                                                | Packaging/loading adapter; all required assets available offline in each distribution.                                                             |
| Extension integration           | Common result envelope, mode selection, configuration and event semantics.                                                               | Browser namespace, supported APIs, background lifecycle, storage, permissions, copy/notification actions, and error reporting.                     |
| Build/distribution              | Shared source and data generation, with a defined JavaScript target.                                                                     | Browser-specific manifests/build variants and Safari packaging as needed. No assumption that a single manifest is valid for every minimum version. |

**PROPOSED authoring choice:** TypeScript for maintainable contracts and adapters, compiled to JavaScript compatible with the chosen minimum browsers. Existing suitable JavaScript dependencies are acceptable; TypeScript declaration files alone do not make a runtime API portable. Final build tools remain OPEN until the actual project is available.

### 16.2 Platform findings that affect the design

| Finding from current primary documentation/data                                                                                                                                                                                                                                                                                                                                        | Design consequence                                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mozilla's compatibility data lists `i18n.detectLanguage` in Firefox but not Safari. It lists language preference APIs separately. [Compatibility source](https://github.com/mdn/browser-compat-data/blob/main/webextensions/api/i18n.json).                                                                                                                                            | Browser content-language detection cannot be a required shared service. Baseline extraction uses local phrase/script evidence. Missing optional hints are handled inside the same mode, not through online fallback. |
| Mozilla documents different background configurations: Chromium Manifest V3 uses a service worker, Firefox uses background scripts/event pages, and Safari supports its documented background options. [Background configuration](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/background).                                                    | Use a lifecycle adapter and version-appropriate manifest configuration; keep bounded persistent state outside assumptions about a permanently alive process.                                                         |
| Apple documents Safari extension compatibility differences and its web-extension creation/package workflow. [Safari compatibility](https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility), [Creating a Safari web extension](https://developer.apple.com/documentation/safariservices/creating-a-safari-web-extension). | Portable JS/TS core does not remove Safari packaging and API integration work. Keep native container/build requirements separate from the offline extraction algorithm.                                              |

No minimum version is inferred from an API's historical introduction alone. Select a support floor after inventorying every needed API, syntax feature, Unicode-data behavior, packaging requirement, and permission-dependent action.

### 16.3 Browser adapters and polyfills

**PROPOSED:** Expose a narrow adapter for language preferences, local storage, message transport, lifecycle, notifications, and copy actions. Normalize namespaces, asynchronous styles, and error results there. Feature-detect optional APIs before invoking them. An unsupported presentation capability must not change the core evidence verdict or be reported as a successful copy.

A wrapper can normalize an existing API's calling convention; it cannot manufacture Safari's missing language detector or make a local classifier comply with the no-model constraint. Use bundled deterministic JS/TS logic/data for required functionality that lacks a common native API, or revise an explicitly optional feature.

**Dependency note:** Mozilla's `webextension-polyfill` repository is marked archived as of the research date. Its existence should not be treated as proof of current maintenance or complete API parity. Evaluate the actual pinned version, existing project use, or a narrow local adapter before selecting it. [Repository](https://github.com/mozilla/webextension-polyfill). This is a dependency-selection consideration, not a requirement to replace an already suitable adapter.

### 16.4 Library/data portability decision order

**PROPOSED**, within the user's willingness to port suitable libraries:

1. **Reuse a browser-safe JS/TS implementation** when it meets format coverage, semantic behavior, license, offline, model-free, maintenance, and resource requirements. Verify its runtime dependencies, not just an advertised browser badge.
2. **Generate local JS/JSON data from an established source** when the useful part is metadata rather than a native algorithm. For `libaddressinput`, prefer the needed country-format slice over porting the full C++/Java application/library stack.
3. **Write a small compatibility adapter** when only input/output shapes or browser API conventions differ. Keep this separate from the extraction rules.
4. **Port the smallest necessary deterministic algorithm** when no suitable implementation or data-only solution exists. Preserve source provenance, permitted attribution, upstream fixtures, and version/update mapping.
5. **Measure the port across engines** for correctness, startup, warm latency, bundle bytes, and memory before acceptance. If the port does not fit the constraints, choose a smaller approach or leave the feature explicitly unresolved.

Porting does not change an algorithm's nature. A C++ classifier or model remains a classifier/model when translated to TypeScript or compiled to WebAssembly. It stays excluded under the confirmed no-local-model policy. A general WebAssembly/native runtime is not a prerequisite for this JS/TS design.

### 16.5 Port-equivalence requirements

These are **PROPOSED** review requirements for a later port, not implementation work in this task:

- Record upstream project/version, selected files/data, provenance/license notices, intentional differences, and a reproducible update procedure.
- Verify regular-expression semantics when translating from Java/C++ or other environments: whole-string versus prefix matching, anchors, character classes, Unicode behavior, case, escape layers, and separator handling. Do not copy a regex string and assume equivalence.
- Preserve string values, leading zeroes, original case, source offsets, and grouping. Postal-validation normalization cannot leak into OTP candidate construction.
- Compare against upstream fixtures and an application-specific false-positive corpus. Run the same ported fixtures in actual Safari, Firefox, and Chromium targets.
- Keep runtime code and required data packaged locally; no Node.js filesystem/process dependency, native helper, CDN import, generated runtime code requirement, or model download is assumed.
- Use pinned tables or approved build transformations where needed to keep declared Unicode coverage consistent. Syntax compilation alone cannot standardize different browsers' built-in Unicode data versions.

### 16.6 Acceptance boundary

The proposed acceptance goal is semantic parity: identical prepared input, configuration, adaptation state, and pinned data produce the same candidates and verdicts across supported engines. Optional browser hints should improve scheduling only; they should not make one browser more permissive about automatic copying.

Run the full corpus in all selected browser versions and validate packaged-extension integration separately. Include background suspension/restart, storage restoration, first-run offline operation, permission-dependent actions, Unicode span mapping, and per-target resource measurement. Any engine or adapter difference must be fixed, explicitly specified, or classified as an unsupported version before claiming compatibility.

**Implementation status:** Documentation only. No JS/TS extractor, library port, browser package, build, signing, publication, or compatibility certification has been performed.

## 17. Exact dependency and dataset decision — 25 October 2026

### 17.1 Decision and scope of the guarantee

**Selected recommendation, PROPOSED for the later implementation:** use `parse5@8.0.1`, its pinned `entities@8.1.0` dependency, the assigned-country slice of `iso-3166@4.4.0`, official Unicode 18.0.0 data, selected CLDR 49.0.0 data, the IANA language registry with File-Date `2026-09-17`, and the inspected Google/libaddressinput country metadata snapshot acquired on 25 October 2026. Implement a narrow application-owned JS/TS adapter for the postal metadata. Do not adopt a third-party postal validator as the global source of truth.

This section supersedes the undecided alternatives in Sections 15–16. Selection is a concrete design decision in this document; it does not mean packages have been installed into an application or browser compatibility has been certified.

**Coverage result:** The audit accounts for every one of the **249 assigned country/territory entries** in the selected ISO dataset, plus the address service's **AC, TA, and XK** entries: **252 identifiers total**. This is complete accounting against the inspected inventories. Of these, **182 provide a postcode pattern**, **one has a postcode field without a pattern (KP)**, and **69 provide neither a pattern nor a postcode field in their primary format**. Missing fields are source-data limitations, not proof that a jurisdiction has no postal system.

**The requested universal semantic guarantee is not achieved:** no evaluated library/dataset established every assigned postcode worldwide or correct automatic OTP interpretation in every language. All countries in an identifier list, all Unicode decimal digits, and all registered language IDs are useful forms of breadth, but they are different from universal OTP accuracy. Do not label the resulting application “all postcodes/all languages supported” until the unresolved data and phrase-review requirements are fulfilled.

### 17.2 Exact selected components

Dates in the package tables are publication dates in **Asia/Calcutta (IST)**, derived from npm timestamps. Dataset File-Date/version values retain the upstream's literal date. Pins are exact; do not silently replace them with a moving `latest` or caret range.

| Component / exact pin                                                                                                                 | Use                                                                                                       | Selection rationale and runtime boundary                                                                                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`parse5@8.0.1`**                                                                                                                    | Shared HTML preparation, with source-location information where available.                                | One parser/data representation across Chrome, Firefox, and Safari; avoids making the core depend on a DOM in background contexts. Load for HTML processing, not numeric-only plain-text work. Select the main parser package, not Node stream add-ons.     |
| **`entities@8.1.0`**                                                                                                                  | HTML entity handling required by `parse5`.                                                                | Explicitly lock this transitive version even though the upstream dependency range is `^8.0.0`. No separate second entity decoder is needed.                                                                                                                |
| **`iso-3166@4.4.0`, narrow `1.js` data entry**                                                                                        | Country/territory inventory and alpha-2/alpha-3/numeric identifiers.                                      | Contains 249 assigned records. Avoid importing subdivisions/historical/reserved tables through the broad root when unnecessary. Keep AC/TA/XK as separately sourced address-service identifiers; do not relabel them as assigned ISO entries.              |
| **Google/libaddressinput snapshot `2026-10-25`**, combined SHA-256 `da224bf2a76fd70241b1a45402701ccae649fe5454d6c667d3ceb6a13052a5d1` | Country-specific postcode formats, examples, address-field presence, and declared country language hints. | Bundle the audited 252-entry snapshot. Preserve empty/unknown cases explicitly. A small JS/TS adapter will interpret this data; do not port the full C++/Java library. This snapshot identifier is assigned by this audit, not an upstream release number. |
| **Unicode UCD `18.0.0`**, files in Section 17.5                                                                                       | Decimal values, script ranges/extensions, script aliases, and keyword case-folding data.                  | Official versioned source; produce bounded data slices for the extension later. Keep candidate digit mapping separate from keyword case handling. Browser-native Unicode data alone must not define differing coverage across engines.                     |
| **`cldr-core@49.0.0`**, only `supplemental/languageData.json` and `supplemental/numberingSystems.json` as build inputs                | Optional language/script and numbering-system hints.                                                      | These support routing/locale interpretation, not OTP intent. Do not load the full CLDR package or `likelySubtags` in the common extraction path. They cannot replace the UCD digit-value definition or the IANA identifier inventory.                      |
| **IANA Language Subtag Registry, File-Date `2026-09-17`**, SHA-256 `755fad43283be7b41ebe3c89ad054b6eaf928f404f9c0edb74799e0eab74beb1` | Registered language/script/region identifiers, aliases, deprecations, and pack-manifest validation.       | Use the direct current registry snapshot, not the older npm wrapper. Generate only the needed indexes later; do not rescan the raw registry for every email. It identifies tags, not the language or intent of an email.                                   |
| **`@types/firefox-webext-browser@143.0.1`**, development only                                                                         | Type-check the Firefox-style extension boundary where used.                                               | Types do not add APIs or prove Safari support. They emit no runtime JavaScript. Browser adapters must still limit themselves to capabilities checked for each target.                                                                                      |
| **Application-owned phrase packs and evidence rules**, version to be assigned after the existing data is inspected                    | OTP/verification, postal/address, commerce, quantity, expiry, and ambiguity semantics.                    | Essential application data, with no verified universal replacement selected. Only the reported 16-language baseline is established by S1, and its complete list was not supplied. No new language becomes reviewed merely by appearing in IANA/CLDR.       |

Use browser language preferences through the adapter; use built-in locale-tag utilities where compatible. **No standalone language detector, local classifier/model, native companion, external postcode API, or broad browser polyfill is selected.** Missing optional language hints cannot disable the shared baseline or invoke the online mode.

Primary package records inspected: [parse5 version record](https://registry.npmjs.org/parse5/8.0.1), [entities version record](https://registry.npmjs.org/entities/8.1.0), [ISO package version record](https://registry.npmjs.org/iso-3166/4.4.0), [CLDR package version record](https://registry.npmjs.org/cldr-core/49.0.0), [Firefox types version record](https://registry.npmjs.org/@types/firefox-webext-browser/143.0.1). These were read directly from the registry during the audit; browser search previews alone were not used for their numeric sizes or timestamps.

### 17.3 Measured package sizes and maintenance

**Method:** Download published tarballs without installation, verify each archive against its npm SHA-512 integrity value, inspect regular files, and compare their total bytes with npm's `dist.unpackedSize`. All inspected package archives passed those two consistency checks. Source inspection is not a security audit or a browser test.

“Download” is the actual `.tgz` byte count. “Unpacked” includes documentation, declarations, source, duplicated module formats, and other package files; it is **not** the extension's installed footprint. All values are bytes, with no inferred minification/tree-shaking savings.

| Selected package                | Exact version | Published (IST) | Download bytes | Unpacked bytes | Maintenance / source freshness finding                                                                                                                                                                         |
| ------------------------------- | ------------- | --------------- | -------------: | -------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parse5`                        | 8.0.1         | 20 Apr 2026     |         56,234 |        337,099 | Latest stable npm tag at audit; repository activity observed 23 Oct 2026. Source-location support documented upstream.                                                                                         |
| `entities`                      | 8.1.0         | 8 Sep 2026      |        100,412 |        330,191 | Latest stable npm tag at audit. The package declares Node >=20.19.0 for its tooling/runtime support; inspected distributed JS has no executable Node built-in import. Browser bundling still needs validation. |
| `iso-3166`                      | 4.4.0         | 4 Nov 2025      |         81,101 |        480,075 | Latest npm release and latest repository commit found are from that release. Relatively infrequent releases are compatible with a stable identifier list, but do not establish future freshness.               |
| `cldr-core`                     | 49.0.0        | 23 Oct 2026     |        288,152 |      3,528,834 | Newly published stable release at audit. The two inspected selected files declare CLDR 49 but still contain `_unicodeVersion: 16.0.0`; do not infer Unicode 18 alignment from the package number.              |
| `@types/firefox-webext-browser` | 143.0.1       | 29 Sep 2026     |         86,181 |        455,384 | Current published declarations at audit. Development data only; not a browser compatibility floor.                                                                                                             |

The three selected runtime packages (`parse5`, `entities`, `iso-3166`) total **237,747 download bytes** and **1,147,365 unpacked package bytes**. This includes the entire ISO package even though only one data entry is proposed for the extension. CLDR and the Firefox declarations are not included in that runtime-package subtotal.

Selected source pins: parse5 package git head `0d56627fc924d40f560fd260ade0e1a935e2369c`; entities `c71f5625c6bb604c63fb62ff500736b4563c4c00`; ISO `13e7feb32753216511747ff1d96f0d51c560050d`; CLDR `a4b67247b446fd51b475991017a2481911210c60`. Repository activity and package publication are separate facts; a newer commit does not mean the selected published archive contains it.

### 17.4 Relevant runtime-size references, not a final bundle claim

| Artifact inspected                          | Raw bytes | Diagnostic gzip level-9 bytes | Meaning                                                                                                                   |
| ------------------------------------------- | --------: | ----------------------------: | ------------------------------------------------------------------------------------------------------------------------- |
| All 15 distributed `parse5` `.js` modules   |   276,652 |                        40,404 | Raw files concatenated in a stable order for compression measurement; not a linked/minified bundle.                       |
| All 10 distributed `entities` `.js` modules |   115,388 |                        41,312 | Same diagnostic method; unused encoder/escape modules may be removed by a later build.                                    |
| `iso-3166/1.js`                             |    28,849 |                         4,725 | Only the assigned-country slice; actual source file.                                                                      |
| Combined 252-entry country snapshot         |    94,509 |                        34,767 | Actual combined JSON audit snapshot, not a generated optimized production table.                                          |
| CLDR `languageData.json`                    |    70,281 |                         4,172 | Build input; contains 923 keys/records, not proof of 923 independently supported OTP languages.                           |
| CLDR `numberingSystems.json`                |    10,695 |                         2,965 | Build input; 97 systems: 78 numeric and 19 algorithmic. “Numeric” here is not identical to UCD decimal-digit eligibility. |

The first four raw rows total **515,398 bytes**; their separate diagnostic gzip values sum to **121,208 bytes**. These are useful source-artifact reference values only. They exclude the future generated Unicode/IANA/CLDR slices, OTP phrase packs, extraction/evidence code, adapters, UI, manifest, notices, and build overhead. They are neither a promised final size nor a memory measurement. The final extension bundle cannot be measured before an implementation/build exists.

### 17.5 Exact source datasets, sizes, and provenance

Unicode 18.0.0 was released on **16 September 2026**. Use its versioned URLs, not `UCD/latest`. The IANA snapshot's declared File-Date is the relevant data date; its HTTP Last-Modified date is not a substitute for that value. The country service does not supply an authoritative per-country revision date in the inspected records; acquisition on 25 October does not prove that every upstream rule was revised recently. [Unicode publication history](https://unicode.org/history/publicationdates.html), [IANA registry](https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry).

| Source / selected file                                                                                                                   | Pin                              | Raw bytes | gzip-9 bytes |
| ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | --------: | -----------: |
| [UnicodeData.txt](https://www.unicode.org/Public/18.0.0/ucd/UnicodeData.txt)                                                             | UCD 18.0.0                       | 2,243,593 |      311,120 |
| [Scripts.txt](https://www.unicode.org/Public/18.0.0/ucd/Scripts.txt)                                                                     | UCD 18.0.0                       |   196,089 |       45,881 |
| [ScriptExtensions.txt](https://www.unicode.org/Public/18.0.0/ucd/ScriptExtensions.txt)                                                   | UCD 18.0.0                       |    21,145 |        5,276 |
| [CaseFolding.txt](https://www.unicode.org/Public/18.0.0/ucd/CaseFolding.txt)                                                             | UCD 18.0.0                       |    88,776 |       16,697 |
| [PropertyValueAliases.txt](https://www.unicode.org/Public/18.0.0/ucd/PropertyValueAliases.txt)                                           | UCD 18.0.0                       |    83,536 |       13,814 |
| [Language Subtag Registry](https://www.iana.org/assignments/language-subtag-registry/language-subtag-registry)                           | File-Date 2026-09-17             |   731,819 |       98,277 |
| [Country index](https://chromium-i18n.appspot.com/ssl-address/data)                                                                      | Acquired 25 Oct 2026             |       783 |          469 |
| [Per-country metadata endpoint](https://github.com/google/libaddressinput/wiki/AddressValidationMetadata) combined into the audited JSON | 252 records acquired 25 Oct 2026 |    94,509 |       34,767 |

The full UCD and registry files are **release/build inputs**, not a requirement to ship their full text or parse them on every email. Production data-slice sizes remain unmeasured because no generation/implementation has been performed. Preserve source spans and raw candidate values when using any generated tables. UCD case-folding is for keyword matching; it must not silently alter copied OTP letters. Native normalization behavior for newly encoded characters must be included in cross-engine checks; do not assume a compiler updates the browser's built-in Unicode tables.

SHA-256 pins for the audited source bytes:

| Artifact                  | SHA-256                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| UnicodeData.txt           | `0736451de439ae7baf1425136617da495e09ee5afbe6e394374db7009ea08950` |
| Scripts.txt               | `0071fd81b6aeae25f6e8bce8efec3066a6476a91b49bdb2f52dc76e817862a6a` |
| ScriptExtensions.txt      | `5c9d34a922f687726f2a8bcf57d49f905987e51f1b21b58c95a00fbe255cec23` |
| CaseFolding.txt           | `a004797658a457bec4dc11683e39f69249ea3b595b752dbea6721c4c9f587b0d` |
| PropertyValueAliases.txt  | `06c4c8eaf7b0bf34abe73b113da1215bd784ac254d4c223600b90267caa4bbbd` |
| IANA registry             | `755fad43283be7b41ebe3c89ad054b6eaf928f404f9c0edb74799e0eab74beb1` |
| Country index             | `5e5390be65b639badd5b0ce4a12d8f705a635ef1e07c4894e50a51fb918fe662` |
| Combined country snapshot | `da224bf2a76fd70241b1a45402701ccae649fe5454d6c667d3ceb6a13052a5d1` |

Licensing/provenance records to retain: parse5 and ISO MIT notices; entities BSD-2-Clause; CLDR package's Unicode-3.0 notice; official UCD distribution terms; Google address **data** CC-BY 4.0 attribution (distinct from libaddressinput's Apache-2.0 **code**); IANA's applicable protocol-registry CC0 dedication; Firefox declarations' MIT notice. Record modifications to derived data. [Google component licenses](https://github.com/google/libaddressinput), [IANA licensing terms](https://www.iana.org/help/licensing-terms).

### 17.6 Why the evaluated alternatives were not selected

| Alternative                            | Version / publication (IST)                              | Download / unpacked bytes                    | Audit finding and decision                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | -------------------------------------------------------- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `postal-code-checker`                  | 2.3.0 / 17 Jul 2026                                      | 70,373 / 287,527                             | Good JS/TS alternative with no runtime dependencies, but its included snapshot is dated 17 Jul 2026: 249 country entries, 178 with patterns and 71 without; no AC/TA/XK records. The current country service supplies a TT pattern absent in this archive. Prefer the freshly pinned upstream metadata and narrow adapter. |
| `validator` postal module              | 13.15.35 / 3 Apr 2026                                    | 200,992 / 824,460                            | The inspected `isPostalCode` table has **70 country locales**, not 249. Its narrow ESM file is only 2,822 raw / 1,274 gzip bytes, but that small size does not solve the coverage gap. Not selected as the worldwide source.                                                                                               |
| `postal-codes-js`                      | 2.5.2 / 24 Sep 2020                                      | 91,275 / 437,689                             | Old publication, `detect-node` and `path` dependencies, and destructive input-normalization behavior make it a weaker fit. Dependency sizes are not included in those package-only figures.                                                                                                                                |
| `language-subtag-registry` npm wrapper | 0.4.2 / 9 Dec 2025                                       | 199,983 / 1,550,921                          | The inspected embedded registry File-Date is **2025-08-25**, older than the direct IANA snapshot. Prefer official current source bytes and a generated narrow index.                                                                                                                                                       |
| `@unicode/unicode-18.0.0`              | 2.1.0 / 25 Oct 2026                                      | 471,439 / 1,435,474                          | Fresh and dependency-free, but contains 4,338 files and much unrelated property data. Direct official UCD inputs make decimal values and the exact selected properties explicit. Do not import its broad root as the default runtime approach.                                                                             |
| `webextension-polyfill`                | 0.12.0 / 14 May 2024                                     | 43,702 / 204,709                             | Repository marked archived on 30 Jul 2026. Choose a narrow owned browser adapter for the APIs actually needed; the polyfill cannot add Safari's absent language detector.                                                                                                                                                  |
| GeoNames `allCountries.zip`            | Downloaded 25 Oct 2026; server Last-Modified 24 Oct 2026 | **19,701,004 ZIP / 140,620,460 text bytes**  | Actual download contains **1,826,965 rows from 122 country codes**. Rows are place/postcode records, not unique postcodes. Several national datasets are partial; do not ship this large incomplete directory as the universal answer.                                                                                     |
| UPU Universal POST*CODE Database       | Public update **2026.1**                                 | Distribution size not independently obtained | Potential licensed directory source if actual assignment-level data becomes a separate product requirement. Not purchased or selected; country-specific access conditions and available coverage must be assessed before claiming completeness.                                                                            |

Direct package metadata supporting the first six comparisons: [postal-code-checker](https://registry.npmjs.org/postal-code-checker/2.3.0), [validator](https://registry.npmjs.org/validator/13.15.35), [postal-codes-js](https://registry.npmjs.org/postal-codes-js/2.5.2), [language-subtag-registry](https://registry.npmjs.org/language-subtag-registry/0.4.2), [Unicode package](https://registry.npmjs.org/@unicode/unicode-18.0.0/2.1.0), [polyfill](https://registry.npmjs.org/webextension-polyfill/0.12.0). Archive contents, not the package description, supplied the coverage counts and embedded dates.

The direct current [GeoNames readme](https://download.geonames.org/export/zip/readme.txt) says approximately 120 supported countries and notes partial codes for multiple jurisdictions, including reduced data for CA/NL/GB in the combined file and limitations for CL/CN/IE/MT/AR/BR. A fresh ZIP timestamp does not prove every postal assignment in it is current. Public search previews returned older sizes/dates; the table above uses the actual downloaded bytes and current readme. [UPU's current product/update documents](https://www.upu.int/en/Postal-Solutions/Programmes-Services/Addressing-Solutions?cid=146&csid=20) describe the licensed alternative; they do not establish that its data may be freely bundled into this extension.

No small generic OTP extractor is selected as a substitute for the present evidence model. For example, the inspected [OTP Message Extractor documentation](https://github.com/fencercensor/otp-message-extractor/blob/main/README.md) describes Arabic/English and 4–8 digit numeric codes; that does not satisfy the reported 3-digit baseline or worldwide phrase coverage. This comparison establishes a mismatch, not a claim to have exhaustively surveyed every existing package.

### 17.7 Language and script coverage, precisely stated

| Dimension                     | Measured source coverage                                                                                                                                                                                     | What the implementation may claim after corresponding tests                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Decimal digits                | UCD 18.0.0 contains **770 `Nd` characters in 77 decimal digit sets**.                                                                                                                                        | Recognition/mapping of all those declared decimal sets, once implemented and tested. This does not include every character with a numeric meaning.                                    |
| Scripts                       | The inspected Scripts file has **177 script-property values including Common and Inherited**.                                                                                                                | Script-aware routing across that declared data. A script is not a language, and Common/Inherited are not two additional spoken languages.                                             |
| Language identifiers          | IANA has **8,276 language records**, including **232 deprecated records** and a private-use range record; also 258 extlang, 225 script, 305 region, 139 variant, 26 grandfathered, and 67 redundant records. | Identifier/alias handling for the snapshot. These counts are records, not a count of living languages with reviewed OTP vocabulary. Private-use codes need user/application metadata. |
| Locale routing hints          | Selected CLDR languageData has **923 records/keys**; numberingSystems has **97 systems**.                                                                                                                    | Optional local hints only; neither figure is a semantic extraction language count. Numeric CLDR systems and UCD `Nd` sets have different definitions.                                 |
| OTP/negative phrase semantics | Only S1's **reported 16-language baseline** is established, with no complete supplied inventory.                                                                                                             | No increase in confirmed semantic coverage from merely selecting these dependencies. New packs require translations, negative-context examples, and review.                           |

**Required worldwide strategy:** Every known language identifier must be representable in the pack manifest, including an explicit unreviewed/unknown state. Keep candidate discovery Unicode-aware and language-independent; scan available packs beyond preferences when necessary; apply the established manual/uncertain rules when verification intent cannot be established. An unknown language is not a license to auto-copy an arbitrary number. Preserve support for mixed-language messages and script variants. Do not pretend that a locale list, a translation package, or a statistical detector supplies reviewed OTP meanings for every language.

All-language automatic coverage remains a substantive data-collection/review task. The exact current 16-language lexicon must be obtained first. The sources selected here provide a global foundation and explicit missing-state handling; they do not finish that task. This gap cannot be repaired by porting an identifier library into TypeScript.

### 17.8 Country and postcode coverage inventory

All 252 upstream identifiers were successfully retrieved; all 249 assigned ISO records were found in that set. No country was silently dropped. All **182 supplied country regexes compiled**, and all **433 supplied example values matched their own source country patterns** using whole-value matching in the audit runtime. These are dataset consistency checks, not OTP regression tests, semantic equivalence testing in Safari/Firefox, or postal-authority validation.

Important gaps discovered:

- **KP:** The upstream format explicitly contains a postal field but supplies no regex. Keep pattern status unknown; do not invent a numeric rule.
- **TT:** Current upstream supplies a six-digit pattern and example `500234`; the July `postal-code-checker@2.3.0` snapshot has an empty pattern list. This demonstrates why package publication date and underlying data freshness must be audited separately. [Current TT record](https://chromium-i18n.appspot.com/ssl-address/data/TT).
- **AC, TA, XK:** Present in the address service, absent from the package's 249 assigned-country list. Keep these explicit supplemental address identifiers. Do not obtain their patterns by guessing from neighboring countries.
- **69 entries without a postal field/pattern:** Preserve that exact source status. Do not interpret it as independently confirmed nonexistence of postcodes; still recognize local postal labels and allow future authority-verified corrections.
- A valid or assigned postal value can also be an OTP. Every postal rule remains candidate-local corroboration, never a global blacklist.

Inventory legend: **P** = source supplies a country pattern; **G** = source format contains a postcode field but pattern is missing; **N** = neither supplied in the primary source format. These are source-data statuses. The directory column records only whether the inspected GeoNames combined file contains rows for the code; **present is not complete** and absent is not proof that postcodes do not exist. Country names below follow the selected inventory for identification, not an application policy on territorial recognition.

| Code | Country / address identifier                         | Inventory    | Postal status | GeoNames rows |
| ---- | ---------------------------------------------------- | ------------ | ------------- | ------------- |
| AC   | ASCENSION ISLAND                                     | Supplemental | P             | Absent        |
| AD   | Andorra                                              | Assigned ISO | P             | Present       |
| AE   | United Arab Emirates                                 | Assigned ISO | N             | Present       |
| AF   | Afghanistan                                          | Assigned ISO | P             | Absent        |
| AG   | Antigua and Barbuda                                  | Assigned ISO | N             | Absent        |
| AI   | Anguilla                                             | Assigned ISO | P             | Present       |
| AL   | Albania                                              | Assigned ISO | P             | Present       |
| AM   | Armenia                                              | Assigned ISO | P             | Present       |
| AO   | Angola                                               | Assigned ISO | N             | Absent        |
| AQ   | Antarctica                                           | Assigned ISO | N             | Absent        |
| AR   | Argentina                                            | Assigned ISO | P             | Present       |
| AS   | American Samoa                                       | Assigned ISO | P             | Present       |
| AT   | Austria                                              | Assigned ISO | P             | Present       |
| AU   | Australia                                            | Assigned ISO | P             | Present       |
| AW   | Aruba                                                | Assigned ISO | N             | Absent        |
| AX   | Åland Islands                                        | Assigned ISO | P             | Present       |
| AZ   | Azerbaijan                                           | Assigned ISO | P             | Present       |
| BA   | Bosnia and Herzegovina                               | Assigned ISO | P             | Absent        |
| BB   | Barbados                                             | Assigned ISO | P             | Absent        |
| BD   | Bangladesh                                           | Assigned ISO | P             | Present       |
| BE   | Belgium                                              | Assigned ISO | P             | Present       |
| BF   | Burkina Faso                                         | Assigned ISO | N             | Absent        |
| BG   | Bulgaria                                             | Assigned ISO | P             | Present       |
| BH   | Bahrain                                              | Assigned ISO | P             | Absent        |
| BI   | Burundi                                              | Assigned ISO | N             | Absent        |
| BJ   | Benin                                                | Assigned ISO | N             | Absent        |
| BL   | Saint Barthélemy                                     | Assigned ISO | P             | Absent        |
| BM   | Bermuda                                              | Assigned ISO | P             | Present       |
| BN   | Brunei Darussalam                                    | Assigned ISO | P             | Absent        |
| BO   | Bolivia, Plurinational State of                      | Assigned ISO | N             | Absent        |
| BQ   | Bonaire, Sint Eustatius and Saba                     | Assigned ISO | N             | Absent        |
| BR   | Brazil                                               | Assigned ISO | P             | Present       |
| BS   | Bahamas                                              | Assigned ISO | N             | Absent        |
| BT   | Bhutan                                               | Assigned ISO | P             | Absent        |
| BV   | Bouvet Island                                        | Assigned ISO | N             | Absent        |
| BW   | Botswana                                             | Assigned ISO | N             | Absent        |
| BY   | Belarus                                              | Assigned ISO | P             | Present       |
| BZ   | Belize                                               | Assigned ISO | N             | Absent        |
| CA   | Canada                                               | Assigned ISO | P             | Present       |
| CC   | Cocos (Keeling) Islands                              | Assigned ISO | P             | Present       |
| CD   | Congo, Democratic Republic of the                    | Assigned ISO | N             | Absent        |
| CF   | Central African Republic                             | Assigned ISO | N             | Absent        |
| CG   | Congo                                                | Assigned ISO | N             | Absent        |
| CH   | Switzerland                                          | Assigned ISO | P             | Present       |
| CI   | Côte d'Ivoire                                        | Assigned ISO | N             | Absent        |
| CK   | Cook Islands                                         | Assigned ISO | N             | Absent        |
| CL   | Chile                                                | Assigned ISO | P             | Present       |
| CM   | Cameroon                                             | Assigned ISO | N             | Absent        |
| CN   | China                                                | Assigned ISO | P             | Present       |
| CO   | Colombia                                             | Assigned ISO | P             | Present       |
| CR   | Costa Rica                                           | Assigned ISO | P             | Present       |
| CU   | Cuba                                                 | Assigned ISO | P             | Absent        |
| CV   | Cabo Verde                                           | Assigned ISO | P             | Absent        |
| CW   | Curaçao                                              | Assigned ISO | N             | Absent        |
| CX   | Christmas Island                                     | Assigned ISO | P             | Present       |
| CY   | Cyprus                                               | Assigned ISO | P             | Present       |
| CZ   | Czechia                                              | Assigned ISO | P             | Present       |
| DE   | Germany                                              | Assigned ISO | P             | Present       |
| DJ   | Djibouti                                             | Assigned ISO | N             | Absent        |
| DK   | Denmark                                              | Assigned ISO | P             | Present       |
| DM   | Dominica                                             | Assigned ISO | N             | Absent        |
| DO   | Dominican Republic                                   | Assigned ISO | P             | Present       |
| DZ   | Algeria                                              | Assigned ISO | P             | Present       |
| EC   | Ecuador                                              | Assigned ISO | P             | Present       |
| EE   | Estonia                                              | Assigned ISO | P             | Present       |
| EG   | Egypt                                                | Assigned ISO | P             | Absent        |
| EH   | Western Sahara                                       | Assigned ISO | P             | Absent        |
| ER   | Eritrea                                              | Assigned ISO | N             | Absent        |
| ES   | Spain                                                | Assigned ISO | P             | Present       |
| ET   | Ethiopia                                             | Assigned ISO | P             | Absent        |
| FI   | Finland                                              | Assigned ISO | P             | Present       |
| FJ   | Fiji                                                 | Assigned ISO | N             | Absent        |
| FK   | Falkland Islands (Malvinas)                          | Assigned ISO | P             | Present       |
| FM   | Micronesia, Federated States of                      | Assigned ISO | P             | Present       |
| FO   | Faroe Islands                                        | Assigned ISO | P             | Present       |
| FR   | France                                               | Assigned ISO | P             | Present       |
| GA   | Gabon                                                | Assigned ISO | N             | Absent        |
| GB   | United Kingdom of Great Britain and Northern Ireland | Assigned ISO | P             | Present       |
| GD   | Grenada                                              | Assigned ISO | N             | Absent        |
| GE   | Georgia                                              | Assigned ISO | P             | Absent        |
| GF   | French Guiana                                        | Assigned ISO | P             | Present       |
| GG   | Guernsey                                             | Assigned ISO | P             | Present       |
| GH   | Ghana                                                | Assigned ISO | N             | Absent        |
| GI   | Gibraltar                                            | Assigned ISO | P             | Present       |
| GL   | Greenland                                            | Assigned ISO | P             | Present       |
| GM   | Gambia                                               | Assigned ISO | N             | Absent        |
| GN   | Guinea                                               | Assigned ISO | P             | Absent        |
| GP   | Guadeloupe                                           | Assigned ISO | P             | Present       |
| GQ   | Equatorial Guinea                                    | Assigned ISO | N             | Absent        |
| GR   | Greece                                               | Assigned ISO | P             | Absent        |
| GS   | South Georgia and the South Sandwich Islands         | Assigned ISO | P             | Present       |
| GT   | Guatemala                                            | Assigned ISO | P             | Present       |
| GU   | Guam                                                 | Assigned ISO | P             | Present       |
| GW   | Guinea-Bissau                                        | Assigned ISO | P             | Absent        |
| GY   | Guyana                                               | Assigned ISO | N             | Absent        |
| HK   | Hong Kong                                            | Assigned ISO | N             | Present       |
| HM   | Heard Island and McDonald Islands                    | Assigned ISO | P             | Present       |
| HN   | Honduras                                             | Assigned ISO | P             | Present       |
| HR   | Croatia                                              | Assigned ISO | P             | Present       |
| HT   | Haiti                                                | Assigned ISO | P             | Present       |
| HU   | Hungary                                              | Assigned ISO | P             | Present       |
| ID   | Indonesia                                            | Assigned ISO | P             | Present       |
| IE   | Ireland                                              | Assigned ISO | P             | Present       |
| IL   | Israel                                               | Assigned ISO | P             | Absent        |
| IM   | Isle of Man                                          | Assigned ISO | P             | Present       |
| IN   | India                                                | Assigned ISO | P             | Present       |
| IO   | British Indian Ocean Territory                       | Assigned ISO | P             | Present       |
| IQ   | Iraq                                                 | Assigned ISO | P             | Absent        |
| IR   | Iran, Islamic Republic of                            | Assigned ISO | P             | Absent        |
| IS   | Iceland                                              | Assigned ISO | P             | Present       |
| IT   | Italy                                                | Assigned ISO | P             | Present       |
| JE   | Jersey                                               | Assigned ISO | P             | Present       |
| JM   | Jamaica                                              | Assigned ISO | N             | Absent        |
| JO   | Jordan                                               | Assigned ISO | P             | Absent        |
| JP   | Japan                                                | Assigned ISO | P             | Present       |
| KE   | Kenya                                                | Assigned ISO | P             | Present       |
| KG   | Kyrgyzstan                                           | Assigned ISO | P             | Absent        |
| KH   | Cambodia                                             | Assigned ISO | P             | Absent        |
| KI   | Kiribati                                             | Assigned ISO | N             | Absent        |
| KM   | Comoros                                              | Assigned ISO | N             | Absent        |
| KN   | Saint Kitts and Nevis                                | Assigned ISO | N             | Absent        |
| KP   | Korea, Democratic People's Republic of               | Assigned ISO | G             | Absent        |
| KR   | Korea, Republic of                                   | Assigned ISO | P             | Present       |
| KW   | Kuwait                                               | Assigned ISO | P             | Absent        |
| KY   | Cayman Islands                                       | Assigned ISO | P             | Absent        |
| KZ   | Kazakhstan                                           | Assigned ISO | P             | Absent        |
| LA   | Lao People's Democratic Republic                     | Assigned ISO | P             | Absent        |
| LB   | Lebanon                                              | Assigned ISO | P             | Absent        |
| LC   | Saint Lucia                                          | Assigned ISO | N             | Absent        |
| LI   | Liechtenstein                                        | Assigned ISO | P             | Present       |
| LK   | Sri Lanka                                            | Assigned ISO | P             | Present       |
| LR   | Liberia                                              | Assigned ISO | P             | Absent        |
| LS   | Lesotho                                              | Assigned ISO | P             | Absent        |
| LT   | Lithuania                                            | Assigned ISO | P             | Present       |
| LU   | Luxembourg                                           | Assigned ISO | P             | Present       |
| LV   | Latvia                                               | Assigned ISO | P             | Present       |
| LY   | Libya                                                | Assigned ISO | N             | Absent        |
| MA   | Morocco                                              | Assigned ISO | P             | Present       |
| MC   | Monaco                                               | Assigned ISO | P             | Present       |
| MD   | Moldova, Republic of                                 | Assigned ISO | P             | Present       |
| ME   | Montenegro                                           | Assigned ISO | P             | Absent        |
| MF   | Saint Martin (French part)                           | Assigned ISO | P             | Absent        |
| MG   | Madagascar                                           | Assigned ISO | P             | Absent        |
| MH   | Marshall Islands                                     | Assigned ISO | P             | Present       |
| MK   | North Macedonia                                      | Assigned ISO | P             | Present       |
| ML   | Mali                                                 | Assigned ISO | N             | Absent        |
| MM   | Myanmar                                              | Assigned ISO | P             | Absent        |
| MN   | Mongolia                                             | Assigned ISO | P             | Absent        |
| MO   | Macao                                                | Assigned ISO | N             | Present       |
| MP   | Northern Mariana Islands                             | Assigned ISO | P             | Present       |
| MQ   | Martinique                                           | Assigned ISO | P             | Present       |
| MR   | Mauritania                                           | Assigned ISO | N             | Absent        |
| MS   | Montserrat                                           | Assigned ISO | N             | Absent        |
| MT   | Malta                                                | Assigned ISO | P             | Present       |
| MU   | Mauritius                                            | Assigned ISO | P             | Absent        |
| MV   | Maldives                                             | Assigned ISO | P             | Absent        |
| MW   | Malawi                                               | Assigned ISO | N             | Present       |
| MX   | Mexico                                               | Assigned ISO | P             | Present       |
| MY   | Malaysia                                             | Assigned ISO | P             | Present       |
| MZ   | Mozambique                                           | Assigned ISO | P             | Absent        |
| NA   | Namibia                                              | Assigned ISO | P             | Absent        |
| NC   | New Caledonia                                        | Assigned ISO | P             | Present       |
| NE   | Niger                                                | Assigned ISO | P             | Absent        |
| NF   | Norfolk Island                                       | Assigned ISO | P             | Present       |
| NG   | Nigeria                                              | Assigned ISO | P             | Absent        |
| NI   | Nicaragua                                            | Assigned ISO | P             | Absent        |
| NL   | Netherlands, Kingdom of the                          | Assigned ISO | P             | Present       |
| NO   | Norway                                               | Assigned ISO | P             | Present       |
| NP   | Nepal                                                | Assigned ISO | P             | Absent        |
| NR   | Nauru                                                | Assigned ISO | N             | Present       |
| NU   | Niue                                                 | Assigned ISO | N             | Present       |
| NZ   | New Zealand                                          | Assigned ISO | P             | Present       |
| OM   | Oman                                                 | Assigned ISO | P             | Absent        |
| PA   | Panama                                               | Assigned ISO | N             | Present       |
| PE   | Peru                                                 | Assigned ISO | P             | Present       |
| PF   | French Polynesia                                     | Assigned ISO | P             | Present       |
| PG   | Papua New Guinea                                     | Assigned ISO | P             | Absent        |
| PH   | Philippines                                          | Assigned ISO | P             | Present       |
| PK   | Pakistan                                             | Assigned ISO | P             | Present       |
| PL   | Poland                                               | Assigned ISO | P             | Present       |
| PM   | Saint Pierre and Miquelon                            | Assigned ISO | P             | Present       |
| PN   | Pitcairn                                             | Assigned ISO | P             | Present       |
| PR   | Puerto Rico                                          | Assigned ISO | P             | Present       |
| PS   | Palestine, State of                                  | Assigned ISO | N             | Absent        |
| PT   | Portugal                                             | Assigned ISO | P             | Present       |
| PW   | Palau                                                | Assigned ISO | P             | Present       |
| PY   | Paraguay                                             | Assigned ISO | P             | Absent        |
| QA   | Qatar                                                | Assigned ISO | N             | Absent        |
| RE   | Réunion                                              | Assigned ISO | P             | Present       |
| RO   | Romania                                              | Assigned ISO | P             | Present       |
| RS   | Serbia                                               | Assigned ISO | P             | Present       |
| RU   | Russian Federation                                   | Assigned ISO | P             | Present       |
| RW   | Rwanda                                               | Assigned ISO | N             | Absent        |
| SA   | Saudi Arabia                                         | Assigned ISO | P             | Absent        |
| SB   | Solomon Islands                                      | Assigned ISO | N             | Absent        |
| SC   | Seychelles                                           | Assigned ISO | N             | Absent        |
| SD   | Sudan                                                | Assigned ISO | P             | Absent        |
| SE   | Sweden                                               | Assigned ISO | P             | Present       |
| SG   | Singapore                                            | Assigned ISO | P             | Present       |
| SH   | Saint Helena, Ascension and Tristan da Cunha         | Assigned ISO | P             | Absent        |
| SI   | Slovenia                                             | Assigned ISO | P             | Present       |
| SJ   | Svalbard and Jan Mayen                               | Assigned ISO | P             | Present       |
| SK   | Slovakia                                             | Assigned ISO | P             | Present       |
| SL   | Sierra Leone                                         | Assigned ISO | N             | Absent        |
| SM   | San Marino                                           | Assigned ISO | P             | Present       |
| SN   | Senegal                                              | Assigned ISO | P             | Absent        |
| SO   | Somalia                                              | Assigned ISO | P             | Absent        |
| SR   | Suriname                                             | Assigned ISO | N             | Absent        |
| SS   | South Sudan                                          | Assigned ISO | N             | Absent        |
| ST   | Sao Tome and Principe                                | Assigned ISO | N             | Absent        |
| SV   | El Salvador                                          | Assigned ISO | P             | Absent        |
| SX   | Sint Maarten (Dutch part)                            | Assigned ISO | N             | Absent        |
| SY   | Syrian Arab Republic                                 | Assigned ISO | N             | Absent        |
| SZ   | Eswatini                                             | Assigned ISO | P             | Absent        |
| TA   | TRISTAN DA CUNHA                                     | Supplemental | P             | Absent        |
| TC   | Turks and Caicos Islands                             | Assigned ISO | P             | Present       |
| TD   | Chad                                                 | Assigned ISO | N             | Absent        |
| TF   | French Southern Territories                          | Assigned ISO | N             | Absent        |
| TG   | Togo                                                 | Assigned ISO | N             | Absent        |
| TH   | Thailand                                             | Assigned ISO | P             | Present       |
| TJ   | Tajikistan                                           | Assigned ISO | P             | Absent        |
| TK   | Tokelau                                              | Assigned ISO | N             | Absent        |
| TL   | Timor-Leste                                          | Assigned ISO | N             | Absent        |
| TM   | Turkmenistan                                         | Assigned ISO | P             | Absent        |
| TN   | Tunisia                                              | Assigned ISO | P             | Absent        |
| TO   | Tonga                                                | Assigned ISO | N             | Absent        |
| TR   | Türkiye                                              | Assigned ISO | P             | Present       |
| TT   | Trinidad and Tobago                                  | Assigned ISO | P             | Absent        |
| TV   | Tuvalu                                               | Assigned ISO | N             | Absent        |
| TW   | Taiwan, Province of China                            | Assigned ISO | P             | Absent        |
| TZ   | Tanzania, United Republic of                         | Assigned ISO | P             | Absent        |
| UA   | Ukraine                                              | Assigned ISO | P             | Present       |
| UG   | Uganda                                               | Assigned ISO | N             | Absent        |
| UM   | United States Minor Outlying Islands                 | Assigned ISO | P             | Absent        |
| US   | United States of America                             | Assigned ISO | P             | Present       |
| UY   | Uruguay                                              | Assigned ISO | P             | Present       |
| UZ   | Uzbekistan                                           | Assigned ISO | P             | Absent        |
| VA   | Holy See                                             | Assigned ISO | P             | Present       |
| VC   | Saint Vincent and the Grenadines                     | Assigned ISO | P             | Absent        |
| VE   | Venezuela, Bolivarian Republic of                    | Assigned ISO | P             | Absent        |
| VG   | Virgin Islands (British)                             | Assigned ISO | P             | Absent        |
| VI   | Virgin Islands (U.S.)                                | Assigned ISO | P             | Present       |
| VN   | Viet Nam                                             | Assigned ISO | P             | Absent        |
| VU   | Vanuatu                                              | Assigned ISO | N             | Absent        |
| WF   | Wallis and Futuna                                    | Assigned ISO | P             | Present       |
| WS   | Samoa                                                | Assigned ISO | N             | Present       |
| XK   | KOSOVO                                               | Supplemental | P             | Absent        |
| YE   | Yemen                                                | Assigned ISO | N             | Absent        |
| YT   | Mayotte                                              | Assigned ISO | P             | Present       |
| ZA   | South Africa                                         | Assigned ISO | P             | Present       |
| ZM   | Zambia                                               | Assigned ISO | P             | Absent        |
| ZW   | Zimbabwe                                             | Assigned ISO | N             | Absent        |

### 17.9 Shared use in Chrome, Firefox, and Safari

| Target            | Required shared path                                                                               | Browser-specific part                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Chrome / Chromium | Identical pinned parser, local metadata, Unicode-derived tables, phrase packs, and evidence rules. | Feature-checked preferences/storage/messaging/copy/notification adapter and supported manifest/background configuration.          |
| Firefox / Gecko   | Same local data and core decisions; do not enable CLD merely because it is available.              | Firefox API calling conventions, permissions, and background lifecycle.                                                           |
| Safari / WebKit   | Same complete baseline without `i18n.detectLanguage`.                                              | Safari extension packaging/container, supported API subset, background lifecycle, and platform-specific presentation constraints. |

Selected distributed parser/data modules are ordinary JavaScript/JSON and the inspected executable files have no Node built-in import or model download. The `entities` Node engine field does not itself certify or prohibit browser use; bundling and minimum-browser syntax tests must settle compatibility. No native library port is selected. The new work is an application-owned metadata adapter/data generation and the already-needed extraction rules, which will be written in JS/TS in a later task.

Do not use one browser's native parser on one target and a different data policy on another to save bytes without demonstrating equivalent preparation and verdicts. Do not let optional OS/browser hints change semantic thresholds. Tests in real packaged extensions remain required; none were run in this document-only task.

### 17.10 Update and release policy for the selected set

**PROPOSED ownership and cadence:** Check npm and registry/data changes during release preparation, with a monthly maintenance review for the postal snapshot and language-registry changes. Adopt Unicode/CLDR stable releases through explicit version updates and regression review. This is a design recommendation, not a scheduled automation or runtime update mechanism.

For every release, record exact versions, source hashes, package integrity, source-data dates, acquisition date, country/identifier inventories, phrase-pack review status, and produced size. Prefer a new checked-in/vendored snapshot over an unpinned live URL. Any source replacement must preserve notices and describe changes. Extension-distribution updates carry approved data; offline extraction never fetches a new script, language model, country pack, or postcode directory per message.

Required data checks before a later implementation release:

1. Reconcile the ISO inventory and the address-service index; maintain explicit supplemental identifiers and missing-data statuses.
2. Keep KP and every other incomplete record visible in the coverage manifest until a reviewed source supplies a rule.
3. Compare changed postal patterns and examples, especially new/removed patterns such as TT; verify whole-value matching and preserve raw grouping.
4. Exercise all declared Unicode digit sets, alias/case behavior, offset mapping, and mixed-script policy across the chosen browser floor.
5. Validate each language pack's positive **and negative** phrases; report unreviewed languages separately from registry coverage.
6. Re-run the OTP corpus and browser-adapter/lifecycle tests; compare verdict changes separately from data syntax checks.
7. Measure actual linked/minified/packaged bytes, cold/warm memory and latency on minimum hardware. Source download sizes cannot substitute for those measurements.
8. Publish a truthful coverage manifest. The “every assigned postcode” and “automatic OTP understanding in every language” claims remain blocked by actual missing evidence, not made true by the dependency list.

**Status at delivery:** exact recommendations selected; public package/data artifact sizes, embedded dates, hashes, country accounting, and specified source-record counts measured. No OTP extractor, JS/TS library port, production data generator, browser build, installation, or browser regression execution performed. Universal assignment-level postcode and semantic language coverage remain unfulfilled requirements with documented gaps.

### 17.11 Estimated increase in the extension payload

**PROPOSED planning estimate, not a build measurement:** reserve approximately **0.7–1.2 MB of added installed JavaScript/data** and **160–350 KB of added compressed extension payload**, with a practical central estimate of **about 1 MB installed / 250 KB compressed**. Here MB and KB are decimal units. This assumes the selected dependencies are new to the extension, generated data slices are used, and the initial reviewed phrase-pack scope remains bounded. It estimates the shared extraction payload, not a complete Safari app/container or store distribution.

The measured artifact baseline is 515,398 raw bytes and 121,208 bytes when its parts are diagnostically gzipped separately (Section 17.4). It is a reference input to this estimate, not a minimum/final bundle. The following allowances describe work that does not exist yet:

| Component                                                                 | Raw reference / estimated added bytes | Diagnostic compressed reference / estimated bytes | Evidence                                                                      |
| ------------------------------------------------------------------------- | ------------------------------------: | ------------------------------------------------: | ----------------------------------------------------------------------------- |
| Selected parser/entity JS, narrow country inventory, and country snapshot |                               515,398 |                                           121,208 | Measured source artifacts; no linking/minification.                           |
| Generated Unicode, IANA, and CLDR indexes                                 |                        60,000–200,000 |                                     20,000–70,000 | Planning allowance; full build-input files will not all be shipped.           |
| Extraction/evidence logic and narrow browser adapters                     |                        40,000–100,000 |                                     10,000–30,000 | Planning allowance; application implementation is unavailable.                |
| Initial reviewed keyword/negative-context phrase packs                    |                        20,000–100,000 |                                      5,000–30,000 | Planning allowance; actual current 16-language lexicon has not been provided. |

These rows give roughly **635–915 KB raw** and **156–251 KB diagnostic compressed** before a packaging/uncertainty margin. The broader planning range above allows for notices, data representation, module boundaries, and actual archive behavior. Diagnostic gzip values do not exactly predict ZIP/CRX/Safari distribution compression. Minification and unused-module removal may reduce bytes; do not count those savings as measured yet.

**Net increase versus gross feature size:** The current extension bundle is not available, so a precise increase or percentage cannot be calculated. Reused dependencies/data and replaced existing extractor code reduce the net addition. The parser/entity artifacts alone account for 392,040 raw bytes and 81,716 diagnostic gzip bytes in the reference; an already suitable shared HTML preparation pipeline may avoid part or all of a second parser payload. That reuse requires equivalent structure/provenance behavior, not merely the existence of some HTML processing.

**Worldwide vocabulary is outside a fixed estimate:** The country-format snapshot is already global within the 252-entry inventory, but reviewed OTP/negative phrases for every language do not exist in the supplied material. Their eventual size may exceed the phrase allowance substantially. No finite all-language payload limit is promised before the vocabulary and review scope are defined. Adding a complete assignment-level postcode directory would also change the estimate; the inspected incomplete GeoNames text alone is about 140.6 MB and is not selected.

Development-only package downloads, TypeScript declarations, raw UCD/registry inputs, tests, and source maps are excluded from the proposed shipped payload unless a later build explicitly includes them. Disk/download bytes are not RAM usage or latency. Measure the actual before/after packaged bundles separately for Chrome, Firefox, and Safari during implementation; no product code was implemented to produce this estimate.

## 18. Extreme-condition handling, exact resource profile, and release gates

### 18.1 Status and governing behavior

**CONFIRMED, S9:** Add extreme-condition handling, exact proposed limits, and stress tests for Chrome, Firefox, and Safari without implementing code. **PROPOSED:** Adopt the numerical desktop resource profile **R1** below for the first implementation. These are concrete design limits and acceptance targets, not measurements of an existing extractor or values already approved by performance testing. Changing a value requires a recorded profile revision and rerunning affected cases.

Three kinds of limit are deliberately distinguished:

| Kind                       | Meaning                                                                                                                        | On exceed / failure                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Logical admission/work cap | Counted input, structures, candidates, queue items, or output bytes; enforceable by the implementation at declared boundaries. | Stop or refuse the affected job explicitly; do not auto-copy from a prefix or incomplete required check.                                               |
| Execution watchdog         | Cancel a stalled/overdue job through an independently responsive controller.                                                   | Processing-timeout result; discard later responses and side effects. Browser suspension can delay cancellation, so recheck the deadline on resumption. |
| Measured release gate      | Latency percentile, feature memory, responsiveness, or packaged payload requirement.                                           | Release fails the declared profile. Do not claim a portable hard RAM guarantee or passing browser without measurements.                                |

A resource interruption is not an R verdict saying “this message has no OTP.” Keep processing status separate from supported/uncertain/rejected candidate semantics. Suggested internal statuses include input/work limit, queue full, timeout, unstable source, data unavailable, interrupted execution, and invalid online response. Exact internal names may follow the project's conventions; their behavior is fixed here.

**On incomplete processing:** default to no automatic copy and no success-style OTP notification. An optional partial manual result must contain only fully mapped, eligible observed spans and be clearly marked incomplete; never claim it is the best/only code. If the result cannot be represented safely or accurately, return the diagnostic only. No failure initiates another extraction mode, translation, model download, or external postcode lookup.

### 18.2 R1 logical caps and queue policy

MiB/KiB mean binary units in this section: 1 MiB = 1,048,576 bytes; 1 KiB = 1,024 bytes. A UTF-16 unit is the JavaScript string indexing unit; a supplementary code point occupies two. Counts apply to one message snapshot/revision unless stated otherwise. Exactly the limit is admitted; one unit beyond it is over limit. Admission is not a promise of a supported OTP verdict.

| Item                                        |                                Exact proposed R1 limit | Enforcement / accounting rule                                                                                                                                                   |
| ------------------------------------------- | -----------------------------------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subject                                     |                                     1,024 UTF-16 units | No silently truncated subject evidence.                                                                                                                                         |
| Sender metadata used for extraction         |                                       512 UTF-16 units | Includes supplied address/display metadata used by the classifier, not unrelated account records.                                                                               |
| Supplied HTML body                          |                                  1,048,576 UTF-8 bytes | Check before heavy parsing/copies; size counting itself must stop after finding exceed, not allocate an unbounded encoded copy.                                                 |
| Current-message visible/prepared text       |                                   262,144 UTF-16 units | Includes all current body text needed for evidence. Reaching the cap during preparation makes the view incomplete; do not judge only a convenient prefix.                       |
| Parsed HTML nodes                           |                                                 20,000 | Include implicit nodes created by the chosen fragment parser.                                                                                                                   |
| HTML nesting                                |                                              Depth 128 | Prepared fragment root is depth zero; count created element ancestors beneath it consistently.                                                                                  |
| Attributes                                  |                       128 on one element; 20,000 total | Bound both per-element and cumulative retained structures.                                                                                                                      |
| One attribute value                         |                                     8,192 UTF-16 units | Bound before retaining/duplicating it in application structures.                                                                                                                |
| Numeric-like spans visited                  |                                                  4,096 | Count before positive/negative classification; long values cannot be split into convenient OTP substrings.                                                                      |
| Eligible candidate occurrences              |                                                    128 | Count occurrences before deduplication.                                                                                                                                         |
| Distinct eligible canonical values          |                                                     32 | Preserve all evidence needed for selection within this cap.                                                                                                                     |
| Keyword/entity match events                 |                                                  4,096 | Positive and negative matches share the counter; never discard excess negative evidence and continue to A.                                                                      |
| Candidate/context associations evaluated    |                                                  4,096 | Bounds the join between candidates and context, including repeated matches. Avoid candidate-by-full-message rescans.                                                            |
| Manual candidates displayed                 |                                                      5 | Selection still considers all admitted candidates. Report that more exist when only five are shown; display truncation is not evidence of a unique winner.                      |
| Result envelope                             |                                     65,536 UTF-8 bytes | Excludes the original input. Bound snippets/reasons first; if essential outcome/provenance cannot fit, report an output limit and suppress automatic action.                    |
| Text passed to one postal-format regex      |                                        32 UTF-16 units | Entire candidate value only, never the whole message. A longer address value can still be identified by its explicit postal label, but format validation is unavailable for it. |
| Reviewed postal/utility regex source        |                         2,048 UTF-16 units per pattern | Validate pinned patterns during release preparation. Syntax compilation is not proof against backtracking; test adversarial bounded inputs and retain watchdog containment.     |
| Country hints used for format corroboration |                         At most 3 explicit/local hints | No “matches some country” sweep used as postal proof. More conflicting hints leave country inference unresolved; explicit local postal semantics still apply.                   |
| Concurrent extraction jobs                  |                                1 per extension profile | Bound active CPU work across tabs, not one unbounded worker per tab.                                                                                                            |
| Pending jobs                                |                                          4 descriptors | Do not queue four large body copies; acquire a bounded snapshot when admitted. Extra requests receive queue-full status. Coalesce the same message/revision.                    |
| Maximum waiting age before admission        |                      5,000 ms from the initial request | Includes stabilization/queue waiting. If exceeded, expire the request explicitly; do not execute a stale queued action after a suspension.                                      |
| DOM/source stabilization                    |                150 ms unchanged; 1,000 ms maximum wait | If changes never settle, report unstable source; do not indefinitely postpone or accept a stale snapshot.                                                                       |
| Rescan rate for one message                 |                        At most 2 admitted scans/second | Newest revision supersedes older work for the same message. Different messages are not silently discarded to make room.                                                         |
| Remembered language preferences/history     |                                             32 entries | Language evidence only, no retained body/code values. History limits do not limit bundled language coverage.                                                                    |
| Hot language-pack cache                     |                                                8 packs | Default/English/recent preferences influence residency/order. Broader local checks remain available; cache eviction must not skip required negative checks.                     |
| Serialized derived cache                    |                                  4,194,304 UTF-8 bytes | Exact storage/serialization cap, not an estimate of actual JS heap consumption. Rebuild locally if invalid; do not store OTPs or bodies.                                        |
| Action-idempotency metadata                 | 128 message-event revision identifiers, TTL 10 minutes | Store identifiers/version/status only. Drop expired entries; do not persist code values. Restart cannot replay an old success action.                                           |

All input views require bounded acquisition. If the existing mail integration has already allocated a very large DOM/body, these limits do not retroactively cap that host application's memory; account separately for memory owned by extraction. Do not create several full-size normalization/serialization copies where source mappings suffice.

**Parser feasibility requirement:** A proposed cap is not implemented merely by checking it after a synchronous parser finishes. Verify where `parse5` permits counting/aborting nodes, depth, and attributes. Some tokenizer allocations may precede an application callback. The input cap, execution isolation, and peak-memory tests must contain that exposure. If the selected integration cannot meet R1, change its guarded integration/parser choice or revise the profile explicitly; do not assert a pre-allocation guarantee the library cannot provide.

### 18.3 Watchdogs, memory, responsiveness, and payload

| Dimension                                |                                  Exact proposed R1 value | Interpretation                                                                                                                                                                 |
| ---------------------------------------- | -------------------------------------------------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Warm-job watchdog                        |                 1,000 ms from admitted snapshot dispatch | Includes preparation, inter-context transfer, required checks, and selection in an active browser. No late automatic side effect after the original deadline.                  |
| Cold-job watchdog                        |                     2,000 ms from cold admitted dispatch | Includes local parser/data/index initialization. Cold means relevant execution context and indexes were unloaded, not a warmed cache with a new message.                       |
| Main-thread extraction chunk target      |                                             At most 5 ms | Move non-cooperative parsing/matching off the UI event loop or use a demonstrably yielding approach.                                                                           |
| Main-thread extraction task release gate |                          No attributable task over 50 ms | Measure under the defined harness; distinguish unrelated page/browser work and scheduler pauses. A 5 ms target is not a guarantee against GC/OS pauses.                        |
| Settled idle feature memory              |                            At most +16 MiB over baseline | Measured release gate in an isolated extension harness after workload settlement.                                                                                              |
| Peak feature memory                      |                            At most +64 MiB over baseline | Measured release gate, not a portable runtime kill threshold.                                                                                                                  |
| Residual growth after soak               | At most +8 MiB versus the first settled warm measurement | Same harness/configuration and comparable settlement/collection procedure; investigate retained message trees/listeners.                                                       |
| Added shared extraction JS/data payload  |              At most 1,572,864 bytes installed (1.5 MiB) | Feature payload including required local data/notices; exclude development inputs/maps and unrelated existing UI. Allocate shared dependencies once and report the accounting. |
| Compressed shared extraction payload     |                          At most 524,288 bytes (512 KiB) | Measure actual packaged feature assets; a diagnostic gzip sum is not the pass metric. Safari native container/signing overhead is recorded separately.                         |

The payload caps are proposed release ceilings with margin over Section 17.11's estimate, not a larger newly measured estimate. Future worldwide phrase data may exceed them; that requires an explicit profile/data-pack design revision, never silent removal of coverage.

A timeout on the same blocked JavaScript thread cannot stop a blocking parser. Use an independently controlled cancellable execution context where supported, such as a dedicated computation worker owned by an appropriate extension context. `Worker.terminate()` can stop a worker, but it must be invoked from an operational owner; do not assume a service-worker background can create/own it identically on all browsers. The per-browser execution adapter is a required feasibility test. If safe bounded execution is unavailable in a target context, return a processing-unavailable result there and fix the integration before claiming support. [Worker termination documentation](https://developer.mozilla.org/en-US/docs/Web/API/Worker/terminate).

Browsers may suspend timers, processes, or tabs. On every result delivery and immediately before automatic copy/notification, check the request identity/revision, source validity, selected mode, and original deadline again. A late result cannot become A merely because a delayed watchdog callback has not run yet. Completed core semantics must remain deterministic; interruption is a separate processing outcome and must not select a different candidate by a timing race.

There is no verified common browser API in this design for enforcing an exact per-feature heap limit. For example, `measureUserAgentSpecificMemory()` has limited availability. Use deterministic structure/work caps for runtime protection and browser/OS profiling for the numerical memory gates. Missing telemetry is “not measured,” not “passed.” [Memory API documentation](https://developer.mozilla.org/en-US/docs/Web/API/Performance/measureUserAgentSpecificMemory).

### 18.4 Online-mode resource envelope

The selected online path remains independent. The following are **PROPOSED local ceilings**, not claims about a specific provider's capacity or terms:

| Item                     | R1 online ceiling / policy                                                                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Source text submitted    | 65,536 UTF-8 bytes, or the provider's documented smaller text/token limit. Do not silently clip larger input.                                            |
| Response envelope        | 32,768 UTF-8 bytes. Exceed or malformed schema produces a response-limit/invalid-response error.                                                         |
| Request deadline         | 15,000 ms from dispatch. Discard late output; cancellation must not be represented as proof that a remote server stopped processing.                     |
| Concurrency / queue      | One active extraction request and four pending descriptors.                                                                                              |
| Automatic retries        | Zero in R1. A user-initiated retry remains in online mode.                                                                                               |
| Output-source validation | Require a source-supported span/value under the explicitly approved canonicalization policy. Invented codes or unresolved conflicts cannot trigger copy. |
| Failure                  | Explicit diagnostic; no call to the offline extractor, translation facility, or postcode service to rescue it.                                           |

Provider selection, exact request schema/token accounting, and online confidence policy remain OPEN. Shared nonsemantic preparation is not permission to run offline extraction/evidence classification on API failures.

### 18.5 Browser/device matrix and timing gates

**PROPOSED required desktop test profiles:**

| Profile | Hardware / operating environment                                                                         | Required browsers                                                                                                      |
| ------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| W1      | 2 logical CPU cores, 4 GiB RAM, Windows 11, extensions tested individually with otherwise identical load | Chrome and Firefox. Use a documented physical/VM allocation; record CPU model, build, memory pressure, and power mode. |
| M1      | Apple M1 Mac, 8 GiB RAM, supported macOS version, native architecture                                    | Actual Safari; also run Chrome and Firefox on this Mac to compare engine/core behavior under the same hardware.        |

The profiles are test targets, not assertions that every host with those headline specifications has identical speed. Minimum supported browser/OS versions still need to be selected from the real project. Until then, the release test matrix must cover the **current stable and immediately previous major** Chrome/Firefox/Safari versions available in their supported environments, plus **current Firefox ESR**. Record exact versions at execution; do not substitute a moving label in the final report. For Safari, use actual Safari/macOS extension packages; a generic automated WebKit run is only an additional preliminary check.

Safari on iOS/iPadOS and Firefox Android remain unclaimed until dedicated mobile profiles and extension integration are selected and tested. Desktop results do not certify mobile support.

| Timing cohort in an active browser                                                                  | Required p95 | Required p99 | Sampling                                                               |
| --------------------------------------------------------------------------------------------------- | -----------: | -----------: | ---------------------------------------------------------------------- |
| Warm ordinary mail: prepared body up to 16,384 UTF-16 units, at most 100 nodes and 16 numeric spans |        50 ms |       150 ms | At least 1,000 jobs per browser/device cohort.                         |
| Warm admitted large mail: up to R1 input/structure caps                                             |       250 ms |       500 ms | At least 1,000 jobs, including varied HTML/text and negative evidence. |
| Cold initialization plus ordinary message                                                           |       500 ms |     1,500 ms | At least 100 genuinely cold initializations per browser/device cohort. |

These are **active-job latencies**, starting at admission after a stable source and execution slot are available. Include bounded snapshot acquisition/preparation, local loading, message transport, assessment, and result delivery; record those phases separately. Intentional stabilization and queue waiting are reported separately, not hidden in an impossible 50 ms target that already waits 150 ms for source stability. Also measure initial request-to-result latency: on ordinary empty-queue workloads require p95 at most **300 ms** and p99 at most **500 ms**; for cold ordinary empty-queue workloads require p99 at most **2,500 ms**. The 5,000 ms pre-admission age cap still applies under load.

Exclude external AI network time from offline timing. Treat watchdog timeouts as failures at their deadline, not samples to drop before computing percentiles. Within-budget valid fixtures must complete without resource interruption to claim their normal behavior; deliberately over-limit/adversarial fixtures pass through correct bounded failure.

### 18.6 Stress protocol, quality gates, and evidence

Use fixed, recorded fixture seeds **0–9** for generated perturbations and a frozen rules/data/configuration/history snapshot. Run the 286 matrix rows, including new E/T families, on every applicable target configuration. Rows expand into separate boundary, script, size, and lifecycle variants; 286 is not an execution count.

**Correctness and action gates, PROPOSED:**

- Every approved deterministic regression fixture must match its expected candidate/verdict/reason and side-effect count.
- Zero wrong automatic copies on the negative, ambiguity, limit-exceed, interrupted, stale-result, footer/copyright, and translation-perturbation regression sets. This is a finite-corpus gate, not a universal error-free claim.
- On a separate held-out labeled corpus, automatic precision at least **99.9%**, candidate recall at least **99%**, and automatic recall at least **95%** for declared supported strong-evidence formats/languages. Manual candidates count toward candidate recall, not automatic recall.
- Corpus size at least **max(10,000, 100 × L + 2,200)** messages, where L is the number of languages advertised as reviewed/supported. Include at least 100 positive fixtures per such language, 2,000 negative messages, and 200 unknown/mixed-language cases. Keep provider/template families separated between tuning and held-out evaluation. Report counts and uncertainty intervals; insufficient automatic decisions cannot justify a statistical guarantee.
- Unknown/unreviewed languages are a separately reported coverage group; do not hide them in supported-language recall or call registry coverage semantic accuracy.
- Soak for **at least 30 minutes and at least 10,000 admitted jobs**, whichever takes longer, per required browser/device profile. Include cancellation, memory pressure, repeated message revisions, and cold/warm transitions. These are later execution requirements, not a request to run tests in this document task.

Record exact browser/OS/hardware and package/data/profile versions; corpus IDs/seeds; expected versus actual outcomes; completion/limit/timeout/error totals; automatic-copy/notification counts; p50/p95/p99; idle/peak/settled memory and measurement method; queue/cache high-water marks; attributable UI long tasks; actual payload bytes; and every failed or unmeasured gate. Test data should be synthetic or appropriately redacted; do not persist live OTP/body data as routine telemetry.

An engine disagreement, missing observability, unsupported execution context, or exceeded resource gate blocks a **tested-compatible** claim for that profile. Correct it or revise the documented support/profile with evidence. A passing stress corpus still cannot prove safety under every possible message or browser/OS failure.

## 19. Footer-position, copyright, and browser-translation hypotheses

### 19.1 Status of the user's observations

**CONFIRMED, S9:** The user suggests that a number near the bottom 5% (or another percentage) or after a copyright sign may be a postcode. They also suggest browser-default translation as a rare possibility and do not consider it required. **PROPOSED:** Record the location/copyright observations as weak evidence features; keep browser translation outside the required extraction pipeline.

These are hypotheses, not established current behavior, prevalence statistics, or guarantees. Addresses/legal footers often deserve scrutiny, but an OTP may also appear at the bottom or below a copyright notice. Neither “bottom” nor `©` is sufficient to reject or accept a candidate.

### 19.2 Exact proposed tail-percentage feature

Use a **separate footer-coordinate view** of the bounded current message, not the whole webmail page, viewport pixels, scroll position, or device screen. Build it from confidently identified current-body visible blocks, decode entities, normalize CRLF, collapse whitespace runs within each block to one space, join blocks by one LF, and trim outer whitespace. Include visible link text for coordinate purposes even when the current candidate policy excludes values inside links. Exclude confidently known hidden and quoted/history content. Keep mappings to original spans.

If those boundaries cannot be determined reliably, or the source is incomplete/over limit, mark the position feature unavailable. Do not invent a complete-message percentage from a clipped prefix. This coordinate view must not be reused to manufacture candidate tokens or join arbitrary words/cells.

**PROPOSED defaults:**

| Setting / feature      | Exact definition                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tail percentage x      | Default **5**, configurable as an integer **1–25 inclusive**. Invalid values generate a configuration issue and retain the last valid value, or default 5 if none exists. |
| Minimum body size      | Apply percentage feature only at **N>= 400 UTF-16 units** in the footer-coordinate view. Shorter mail still uses ordinary positive/negative context.                      |
| Candidate position     | Map start s and exclusive end e into that view; use midpoint fraction **(s + e) / (2 × N)**.                                                                              |
| Tail flag              | True if midpoint fraction is **at least 1 − x/100**. The flag is false below the boundary and unavailable if mapping is ambiguous.                                        |
| Structural footer flag | An HTML footer/signature/address-like block can contribute a separate weak flag; a sender wrapping the whole message in `footer` cannot force rejection.                  |
| Effect of tail alone   | **No verdict change.** It cannot prove postcode meaning, enable A, or independently force R/M.                                                                            |

Whitespace/hidden padding and browser zoom/reflow must not manufacture tail evidence. Real added message content can change a logical percentage; that change still cannot be used as a hard decision rule.

### 19.3 Copyright proximity and candidate-local precedence

Recognize the decoded `©` sign and reviewed localized copyright phrases. Define a weak proximity flag only if a marker **precedes the candidate within 200 UTF-16 units** in the coordinate view and lies in the **same block or immediately preceding block**. A distant marker at the top does not classify every subsequent number as a footer value. No match means no copyright feature, not proof of OTP intent.

| Evidence combination                                                                                                      | Proposed outcome constraint                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Explicit local postal/ZIP/address label bound to the number                                                               | R for that postal entity, regardless of bottom percentage or copyright. Generic embedded `code` cannot override it. |
| Tail/copyright plus postcode shape and an address/business block, but no clear binding to postal or authentication intent | M at most for an otherwise eligible candidate; do not hard-reject or auto-copy from shape/location alone.           |
| Strong direct OTP relation at the bottom or after `©`, with no contradictory local entity                                 | Preserve A eligibility; footer flags alone do not demote it.                                                        |
| Direct OTP meaning and directly conflicting postal meaning for the same value                                             | M until the association is resolved; no automatic choice between contradictory meanings.                            |
| `© 2026` in legal context                                                                                                 | Suppress the copyright year; do not suppress a different actual OTP that follows it.                                |
| Only `footer` element, copyright, or low position without other entity evidence                                           | No independent classification authority.                                                                            |

No numeric scoring weight is assigned to these cues before validation. If combined footer/address ambiguity is used to cap a generic-code candidate at M, it is an ambiguity rule, not a claim that the value is definitely postal. Localized phrase review and T01–T24 are required before enabling such caps in production. Store the separate observed flags in transient provenance so a reviewer can see why uncertainty was raised.

Apply entity/copyright evidence to **occurrences and their spans**, before merging equal canonical values. If `2026` is a copyright year in one location and an explicitly labeled authentication code in another, the legal-year exclusion must not migrate to the OTP occurrence merely because the values are equal. Preserve each source association and highlight the selected OTP occurrence. A single occurrence with truly conflicting meanings remains M.

### 19.4 Browser translation: deferred optional idea

**PROPOSED decision:** No automatic browser translation, no dependency on translated English, no translation-model download, no remote translation, and no translation-as-fallback in the offline extractor. A browser's Translate menu and a programmatically callable translation API are different capabilities; neither is assumed uniformly accessible to extensions across all three targets.

Primary documentation shows why “built into the browser” is not sufficient for this design:

| Facility                          | Documented behavior relevant here                                                                                                                                                                 | Decision                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Chrome web Translator API         | Uses a trained model and can download it/language packs on first use. This is distinct from the page-translation UI. [Chrome documentation](https://developer.chrome.com/docs/ai/translator-api). | Not invoked under the strict model-free offline profile.                                              |
| Firefox built-in page translation | Translates on device after the required language files are installed; files can be downloaded as needed. [Mozilla documentation](https://support.mozilla.org/en-US/kb/website-translation).       | User/browser facility, not an assumed model-free shared extension service; not invoked by extraction. |
| Safari page translation           | Apple documents sending page contents to its servers for translation. [Apple documentation](https://support.apple.com/en-gb/guide/safari/ibrw6ea421e3/mac).                                       | Cannot be silently used as an offline processing step.                                                |

The user may independently use their browser's translation feature. The extension should prefer an available original message snapshot from its established mail integration and continue to use original digits, case, grouping, and spans. It must not claim reliable access to an original/translated mapping without verifying that integration.

If only a **known translated view** is available, identify that provenance and cap otherwise eligible candidates at **M**; translated words or changed separators cannot provide sufficient automatic evidence. Invalidate pending results if the source view/revision changes. If translation status cannot be observed, record the source-integrity limitation instead of inventing a universal translation detector/API. Do not manipulate translation menus or scrape private browser UI to work around the missing capability.

Translation could remain a future, explicitly selected manual aid, subject to the mode/model constraints and a separate source-integrity design. It is **not required**, not included in the selected dependency or payload budget, and not a proposed solution to worldwide postcode/language coverage. Ordinary localized matching, postcode context, and uncertainty handling must work without it.

## 20. Reference notes

- **Application evidence:** S1–S9 in Section 1.1 and the linked source conversation. Reported behavior has not been independently executed.
- **Unicode data and digit values:** [Unicode UAX #44 — Unicode Character Database](https://www.unicode.org/reports/tr44/).
- **Decimal digit terminology:** [Unicode Digit Terminology](https://www.unicode.org/terminology/digits.html).
- **Normalization:** [Unicode UAX #15 — Unicode Normalization Forms](https://www.unicode.org/reports/tr15/).
- **Script routing:** [Unicode UAX #24 — Unicode Script Property](https://www.unicode.org/reports/tr24/).
- **JavaScript regular-expression digit semantics:** [ECMAScript — CharacterClassEscape](https://tc39.es/ecma262/multipage/text-processing.html#sec-characterclassescape).

Sections 15–16 preserve the exploratory rationale; Section 17 records selected dependency/data recommendations and measured source audit; Sections 18–19 add proposed numerical resource/release gates and footer/translation hypotheses. No OTP implementation, cross-browser stress execution, or universal postcode/language accuracy has been established.
