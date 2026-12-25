# Search grammar, matching, saved filters and history

Status: **IMPLEMENTED** from complete helper reads and named callers. This supplements [search UI](../02-interface/Search-Controls.md), [mailbox](../02-interface/Mailbox-Workspace.md), [Organize](../02-interface/Organize-Workspace.md), [mail rules](../01-product/Mail-Rules-and-Libraries.md) and [state queues](State-Management.md). Different search surfaces have different matching engines. These contracts do not make settings search, command palette and email search interchangeable. No tests were run or application code changed in this review.

## SEARCHHELP-001 — Email-query grammar and token state

parseSearchShortcuts initializes false booleans, empty value/exclusion strings, false presence flags, empty highlightTerms and free text. Empty/whitespace query returns that object. Tokenizer splits on literal space outside single/double quotes; removes quote delimiters, retaining quoted spaces. Inside quotes, backslash escapes only matching quote or backslash. Other backslashes remain; unclosed quote is tolerated through end. Tabs/newlines are not independent delimiters in this tokenizer, although each completed token is trimmed. There is no Boolean expression, parentheses, OR, wildcard, general escape language or query-length cap in this helper.

| Token, case-insensitive          | Parsed effect                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| is:otp / !is:otp                 | Set otpOnly true/false and otpOnlySet=true. Negation **disables the filter**, not excludes OTP-bearing messages.                |
| is:unread / !is:unread           | Set unreadOnly true/false and unreadOnlySet=true; negation is not read-only filtering.                                          |
| has:attachment / !has:attachment | Set hasAttachment true/false and hasAttachmentSet=true; negation is not no-attachments filtering.                               |
| from:value / !from:value         | Nonempty value lowercased; contains @→senderEmail/notSenderEmail, otherwise senderDomain/notSenderDomain. senderDomainSet=true. |
| to:value / !to:value             | Nonempty value lowercased into recipient/notRecipient; recipientSet=true.                                                       |
| subject:value / !subject:value   | Nonempty value lowercased into subject/notSubject; subjectSet=true. Quoted spaces can form one value.                           |

Process left-to-right. Repeated writes to the **same slot** use the last token. Positive and negative slots are independent: from:example.com !from:spam.example.com can set both; domain and full-email from tokens can also coexist. Boolean presence flags distinguish absent from explicit off. Empty-value `from:`/`subject:` is ordinary free text. Nonrecognized tokens keep their spelling, joined with one space and trimmed, as one free-text string.

highlightTerms receives **recognized shortcut tokens only**, not ordinary free text. MailboxView derives highlightTerms by discarding all colon-containing entries; every current recognized token contains a colon, so this consumer's resulting array is empty. The reusable highlight renderer is available to other callers but this path does not highlight ordinary mailbox free text. Do not infer visible highlighting from the function name or the presence of mark markup alone.

SHORTCUT_REGEX for pill detection is a separate anchored case-insensitive recognizer for the three Boolean families and nonwhitespace from/to/subject values with optional leading !. It does not tokenize quoted multiword values. Recognition and parsing therefore have related but nonidentical boundaries.

Evidence: complete src/utils/search/search-shortcuts.ts; MailboxView highlightTerms/free-text derivations and filter consumers.

## SEARCHHELP-002 — Pill reconciliation and criteria application

reconcileBooleanPill removes only exact-case positive token and its ! variant from supplied list, then appends positive when on; off appends nothing. It does not mutate input or normalize case. Thus uppercase IS:OTP is not removed by reconciliation with lowercase is:otp even though parsing/SHORTCUT_REGEX are case-insensitive.

reconcileSavedFilterQuery splits on **all whitespace**, separates pills with SHORTCUT_REGEX and text with its inverse, reconciles OTP/attachment from stored flags and unread from explicit argument or parsed query, then joins pills first/text last with one space. This differs from the quoted-string tokenizer. Example: stored `subject:"security alert" is:otp` with OTP enabled can become `subject:"security is:otp alert"`, moving the Boolean token inside the quoted subject value. This is the implemented quote/reordering limitation, not a prescribed redesign. Case variants can also remain alongside newly appended lowercase Boolean tokens.

applySearchShortcuts preserves other criteria; writes stripped free text. Present Boolean token overrides existing state, absent token preserves it. Value fields (positive/negative sender/recipient/subject) are query-owned: absent token clears them, present family uses parsed slots. Removing the last value pill therefore clears its value in the same commit; this differs from absent Boolean preservation. selectedSenders, date bounds, sort and labels remain untouched.

hasActiveFilter tests every declared value/Boolean/date/sender field and sortBy!='newest'. It tests nonempty raw strings, not trimmed meaningful text; unknown sort is active even when engine falls back to newest. applyFilters simply delegates to filterEmails. The older EmailFiltersState interface exposes fewer fields than the full FilterCriteria; it is not a complete persisted search schema.

## SEARCHHELP-003 — Message predicates and address matching

filterEmails normalizes supplied query/value strings to lowercase once per pass; it does not trim every value. Free text is one substring searched with OR across subject, From, sender display name, plain body, raw body and a label/tag blob. It does not AND independent free words. Label blob includes scoped stored labels via emailLabelKeyForEmail(original_inbox→defaultRecipient), direct label/tag/emailLabel strings and labels/tags arrays. No HTML sanitization/text extraction is done on the raw-body search field.

All distinct filter criteria combine with AND:

| Criterion           | Predicate                                                                                                                                                                                                                                                         |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OTP only            | Truthy email.isOtp **or** isRealOtp(email.otp). isRealOtp only requires a nonblank string other than trimmed six-hyphen sentinel; it is not the3–16 ASCII content normalizer, nor an expiry check.                                                                |
| Unread              | email.unread exactly true.                                                                                                                                                                                                                                        |
| Attachment          | Nonempty attachments array or hasAttachment exactly true; metadata does not guarantee downloadable bytes.                                                                                                                                                         |
| Sender domain/value | matchesAddressTerm(From,term), as below.                                                                                                                                                                                                                          |
| Sender email        | Exact lowercase bare mailbox equality after first nonempty angle-bracket address extraction.                                                                                                                                                                      |
| Recipient           | Prefer original_inbox→record address→defaultRecipient, then matchesAddressTerm. Missing recipient is not a universal acceptance when a positive term exists.                                                                                                      |
| Subject             | Lowercase subject includes supplied term; absent subject cannot satisfy positive filter.                                                                                                                                                                          |
| Exclusions          | Inverse of corresponding sender/domain/recipient/subject match. Missing subject satisfies nonempty excluded-subject condition.                                                                                                                                    |
| Selected senders    | OR of lowercase **raw From substring** matches; this differs from exact full-email and domain-boundary criteria.                                                                                                                                                  |
| Date                | toMs(received_at)≥new Date(dateFrom).getTime and ≤new Date(dateTo).getTime+86,400,000−1, when each bound present. Invalid date bound produces NaN comparisons and excludes rows. This is fixed-duration arithmetic, not local-calendar DST end-of-day adjustment. |

Address extraction uses the first `<...>` with no nested brackets, otherwise full trimmed string. Domain is substring after last @, otherwise extracted value. A filter term containing @ matches exact bare address; dotless term matches anywhere in raw lowercased value (including display name); dotted term matches exact domain or dot-subdomain only, avoiding notexample.com/example.com.evil. This search predicate is not public-suffix authorization or strict RFC validation; a public-suffix term can intentionally match many domains in search.

This helper does not remove locally archived/deleted messages or restrict to the current inbox; callers choose the corpus/tab. No provider fetch, remote search, decryption or message pagination occurs here. Cross-mailbox caller passes the bag address as defaultRecipient before merging results.

## SEARCHHELP-004 — Sorting and two different cache lifetimes

Return a new filtered/sorted array; do not reorder input. Newest(default/unknown/empty) and oldest use toMs. Text sorts: senderNameAsc/Desc use from_name→From; senderEmailAsc/Desc use raw From (not extracted mailbox); subjectAsc/Desc use subject. Lowercase keys, compare via localeCompare **without explicit in-app locale**. Equal comparison uses String(id).localeCompare ascending for both directions. Nonfinite received values follow toMs behavior and ordinary comparator rules, not a new timestamp repair here.

Module text index is a **strong Map keyed by Email object**, capped4096 entries. Use only with nonempty query and corpus length≤4096. Validate subject/from/from_name/body_plain/body/received_at sources against the cached entry; change deletes/rebuilds and adjusts normalized-size accounting. Lowercased fields are lazy; admit each while total stored normalized UTF-16 units≤8×1024×1024. At budget overflow compute but do not cache that field. No LRU eviction, query-based purge, document-storage invalidation or exported clear. Strong record/source references are not included in that normalized-string budget; it is not an8MiB total memory guarantee.

useEmailFilter separately memoizes one result using JSON.stringify(options), list length and concatenated per-record fields: ID, unread truthiness, receipt, local archive/delete flags, subject, From/name, isOtp truthiness, OTP, attachment flag/count and original inbox. **Body/plain body and direct label/tag content are absent from this signature**, as is replacement object identity. Same-key call returns the prior array/reference without invoking filterEmails, so those mutations or same-signature replacement objects can retain old matches/records. Direct filterEmails text-cache source validation does not fix a call skipped by this outer memo. Signature separators are not escaped and this is not a cryptographic identity.

Evidence: complete src/features/address/email-filters.ts; utils/otp/otp-code.ts; time conversion and label-key owners previously specified. Tests pin ordinary predicates/sorts, not all cache-admission/stale-result behavior.

## SEARCHHELP-005 — Saved filter schema and duplicate identity

createFilter stores UUID when available, otherwise timestamp+random suffix; name/query, hasOTP, hasAttachment, unreadOnly, sender domain/email, selectedSenders, from/to dates, sort, recipient/subject and four negative fields, plus createdAt=now. Supplied strings/selectedSenders are not sanitized/cloned here; defaults cover optional fields. buildFilterFromCriteria forwards all current fields. parseSavedSearchFilters accepts any array unchanged, not validated entries. load catches storage/parser error, logs and returns empty.

Duplicate identity serializes a normalized object, excluding name, ID and createdAt:

- Query trims and lowercases, but does not canonicalize token order/interior spaces or reconcile flags.
- OTP/attachment use Boolean coercion; unread uses explicit value or parsed query Boolean.
- Sender domain/not-domain trim/lowercase; sender email uses explicit value or parsed positive email, lowercase without trim.
- Date strings kept; selectedSenders lowercase and sort, with no trim/deduplication.
- sortBy uses empty fallback, **not newest**, so a legacy missing sort can differ in signature from explicit newest despite same displayed sorting.
- Recipient/subject and remaining negative values lowercase, without trim.

save/delete/rename serialize whole-key read/modify/write using updateStoredObject's same-context queue. The supplied storage area is honored through read/write seams; writer calls storage.set with structuredClone directly, without adding writeWithRetry at this seam or a cross-context lock. Duplicate save returns unchanged list through the updater, which still follows the generic write path. Delete filters all matching IDs; rename copies every object and replaces matching names. No capacity/name uniqueness/ID existence requirement at these leaves. Mutation failures log/rethrow; reads alone degrade to empty.

extractCriteriaFromFilter preserves raw query, supplied OTP, explicit/legacy unread, explicit/parsed sender email, selected-sender/date/sort and positive/negative fields. It does **not** call saved-query reconciliation; this differs from the controller load action below.

## SEARCHHELP-006 — Controller feedback, clearing and lazy actions

saveFilter validates name through validateTextInput(max64): trim, replace Unicode control chars with spaces, collapse whitespace and enforce maximum; empty is not rejected by this validator itself. Create full filter, capture in-memory saved count, await save, publish returned list. Equal returned length to that old count means duplicate error toast; other length means saved toast. This count heuristic can disagree with whether this call appended when another context changed the list. Catch logs and shows generic localized save failure; translation/feedback failure is not independently shielded.

Rename applies same name validator then publishes/success-toasts, even when no matching ID existed. Delete likewise publishes and success-toasts after leaf completion. Their catch logs/localizes failure. loadSavedSearchFilters publishes returned list, including empty on read failure without a separate error surface from this controller.

loadFilter reconciles stored Boolean pills, sets query/OTP, parses reconciled query for legacy unread/email recovery, then writes all corresponding filter values/date/sort and shows loaded toast. Sender email is a real stored field now despite an obsolete comment saying only encoded in query. Most other values use their stored fields rather than parse fallback. This action has no encompassing catch or transaction/rollback across setters; translation failure may happen after filters changed.

clearFilters empties query, OTP/attachment, every sender/recipient/subject inclusion/exclusion, selected senders and dates, resets sort newest, **but does not call setUnreadOnly(false)**. Existing unread-only state therefore remains. This is wired through AppLayout/AppShell into mailbox Clear actions, not merely an unused export; other page-local reset code can differ. No persisted saved-filter deletion occurs on clear.

createSearchFilterController lazily imports this action module on first operation and stores the resulting actions. It caches no pending initialization Promise; overlapping first calls may construct separate action objects before one wins the field assignment. No own teardown/generation or stale-target cancellation. Wrapper clearFilters is asynchronous even though underlying action is synchronous. Per-key RMW semantics and caller UI ownership remain separate from lazy loading.

Evidence: complete src/features/address/use-email-filters.ts, use-saved-search-filters.ts and search-filter-controller.ts; AppLayout setter injection, AppShell onClearFilters and mailbox clear-action call sites; validateTextInput body. No automatic fixing of these retained-clear/duplicate distinctions is part of documentation.

## SEARCHHELP-007 — Recent history persistence

searchHistoryByScope maps arbitrary scope strings to recent queries; searchHistoryLimit default5, finite-number getter rounds/clamps3–20. Read-map accepts any truthy object, including arrays, without validating per-scope values. Getter returns slice(0,limit) of scope value-or-empty; corrupt strings can return a string and other truthy shapes can throw. A read failure degrades map to empty, which a later mutation may then save.

push trims query; blank delegates to get without taking mutation lock. Nonblank under SEARCH_HISTORY lock reads current limit/map, puts new spelling first, removes previous entries with equal lowercase query, truncates to limit and retries whole-map write. Existing entries are assumed strings here, and malformed values can throw. Remove uses trim/lowercase comparison, discards nonstring entries and writes full map without independently reapplying current limit. Clear truthy scope deletes that key/retries write; no scope clears/removes entire history key directly without retry wrapper.

set limit rounds/clamps but unlike getter does not prevalidate finite number: NaN remains NaN; infinity clamps. Under shared lock write limit first, then read/trim each scope, then write map; no multi-key rollback. A failed second write can leave new limit with old full stored lists, though getters slice them. Scope count/query length and sensitive-content encryption are not governed by this helper. SearchBar separately controls when commit/load calls run, including its no-live-scope-refresh limitation.

Evidence: complete src/utils/search/search-history.ts and existing SearchBar owner. History-lock scope is separate from saved-filter same-context queue; do not conflate the two stores.

## SEARCHHELP-008 — Highlight HTML and trusted class argument

highlightMatches escapes &,<,>,double/single quotes in text first. With no terms returns escaped text. Otherwise compile one cached regex keyed by raw terms joined with NUL: trim/lowercase, retain length1–100 and no colon, dedupe, longest first, HTML-escape then regex-escape each term, combine case-insensitive/global alternatives. No surviving terms/compile error→escaped text. Single cache entry bounds count, not every caller-controlled input length; raw key has no separator escaping.

Wrap matches in mark with supplied highlightClass, default primary-container/on-primary-container/rounded/px-.5. Text and terms are escaped, **class argument is inserted as a trusted attribute string**; it is not an API for arbitrary untrusted class content. Matching occurs against HTML-escaped text (including entity spellings), not a DOM text-node walk. This helper does not sanitize received email HTML or detect which query words to highlight; consumers choose terms and trusted class.

## Acceptance contracts

| ID                | Preconditions and action                                                                                      | Expected current behavior                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-SEARCHHELP-001 | Quotes/escapes/tabs, empty values, repeated positive/negative and Boolean tokens.                             | Literal-space tokenizer, independent value slots, last same-slot write; Boolean negation turns criterion off rather than inverse filtering. |
| AC-SEARCHHELP-002 | Saved quoted subject with Boolean pill; uppercase Boolean spellings.                                          | Whitespace pill reconciliation differs from parser, can move tokens into quoted value; exact-case removal leaves variants.                  |
| AC-SEARCHHELP-003 | Existing Boolean/value criteria, then remove shortcut from query.                                             | Absent Boolean preserved; absent value/exclusion cleared; all active-criteria fields/sort checked.                                          |
| AC-SEARCHHELP-004 | Free phrase, labels in colliding inbox IDs, missing recipient and display-name From.                          | OR text fields/one phrase; scoped labels; address/email/domain/partial rules and AND across criteria.                                       |
| AC-SEARCHHELP-005 | isOtp flag, sentinel/arbitrary nonblank code, invalid dates and no-attachment manifest.                       | Actual truthiness/sentinel predicate, no age check, strict unread, metadata attachment and invalid-bound exclusion.                         |
| AC-SEARCHHELP-006 | Equal timestamps/text keys and unknown sort; multiple in-app/browser locales.                                 | Newest fallback, ID ascending ties, raw From sort and runtime localeCompare; input list unchanged.                                          |
| AC-SEARCHHELP-007 | Corpus4096/4097, repeated/new objects, large bodies and body-only mutation through memo wrapper.              | Admission/normalized-unit caps, strong retention, direct source invalidation versus outer signature's stale-result limits.                  |
| AC-SEARCHHELP-008 | Equal behavior/different token order, missing versus newest sort, sender list duplicates and different names. | Exact documented signature distinctions; name/ID/time ignored; no full semantic query canonicalization.                                     |
| AC-SEARCHHELP-009 | Concurrent saved CRUD through same queue, write failure, corrupt array entries and absent ID.                 | Latest same-context RMW and supplied area, direct cloned write; logged/rethrown mutation failures; rename/delete may no-op successfully.    |
| AC-SEARCHHELP-010 | Save with stale UI count, load legacy sender/unread, clear while unread-only true.                            | Count-based duplicate feedback; restored stored/parsed values; shared clear leaves unread-only unchanged.                                   |
| AC-SEARCHHELP-011 | History casing/whitespace, malformed scope value, limit change with second write failure.                     | Newest spelling/dedupe,3–20 getter, actual shape/NaN boundaries and ordered partial write; scope/full clear distinction.                    |
| AC-SEARCHHELP-012 | Escaped text, >100/colon terms, repeated equivalent raw arrays and mailbox parsed free query.                 | Safe text/term escaping and trusted class; single regex cache; current mailbox term derivation yields no ordinary free-text highlights.     |

Existing parser, pure filter and saved-criteria assertions plus write-migration tests are mapped in [Testing Specification](../04-engineering/Testing-Specification.md). Direct history corruption, outer memo/cache limits, controller clear/duplicate races and quoted reconciliation are source-derived boundaries without new execution claims.
