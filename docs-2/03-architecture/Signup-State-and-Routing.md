# Identity routing and signup state ownership

Status: **IMPLEMENTED** from complete identity-router, provider-health, wizard-session, signup-attempts, signup-page, signup-state, submit-action, site-memory and freshness files. Complete notification-policy was also read to interpret the whole mixed intelligence test file. Named background handlers, storage wrappers, content gate/runtime, autofill wrapper and UI link opener were checked at their relevant sections. No real signup, notification, browser, provider call or test ran.

This supplements [autofill product behavior](../01-product/Autofill-and-Signup.md), [intelligence algorithms](Intelligence-Algorithms.md), [runtime authorization](Runtime-Handler-Contracts.md), [verification records](Verification-Records-and-Preferences.md), [content support](Content-Support-and-Telemetry.md) and [notification delivery](Notification-Delivery.md). Filling, submission, account-created evidence and email-confirmed evidence are separate outcomes.

## JOURNEY-001 — Identity routing precedence and argument ownership

Normalize the requested domain. If identities argument is absent/falsey, read identities and selectedIdentityId together from local storage; that stored selection replaces the optional selected argument. A supplied empty array does not trigger storage fallback and returns identityId=null/reason=none/identity=null. Inputs are typed rather than deeply parsed by this helper.

For a nonempty list, select the first applicable route:

1. First enabled matching site rule's identity ID, when that ID exists in the list. Optional rule import/read error is ignored. The reason token is domain_hint, not a separate rule token.
2. Exact normalized-domain sticky ID when still present in the list.
3. Exact site profile's lastIdentityId when still present. Both this and sticky lookup return reason=sticky.
4. First identity in list order with any safe matching domainHint or domainFieldOverrides key; return domain_hint. No global longest-scope competition occurs across identities.
5. Supplied/current selected ID when present; return selected.
6. First isDefault identity, otherwise first list entry; return default.

The result contains the original selected Identity reference, not a redacted clone or application of its field overrides. The helper itself does not decrypt passwords or persist its decision. rememberIdentityForDomain delegates sticky persistence separately, normally from site-memory outcome handling. Domain-scope matching for hints refuses shared public suffix authorization; routing is still separate from runtime sender authorization.

The route handler checks content-supplied domain with isDomainAllowedForSender before delegation; extension UI is exempt from that page-domain check. The selected identity/list may be passed by the caller. Do not infer a credential-release grant from a route result.

Evidence: complete identity-router.ts; site-rules hostMatchesPattern/matchSiteRule/resolveRuleIdentityId sections, storage site/sticky getters and message-handler routeIdentityForDomain. Site rules take list priority, not newest-rule or most-specific-rule priority.

## JOURNEY-002 — Provider health input, freshness and fallback precision

Preserve the exact weighted rates, shrinkage, latency and unresolved-failure arithmetic in INTEL-001. Boundary details: mean create latency exactly 1,500 ms has no latency penalty; exactly 3,000 uses 0.92, above 3,000 uses 0.85. Unresolved failure age exactly five minutes uses 0.85; exactly thirty minutes uses 1. A failure tied with success does not receive the penalty.

isProviderHealthStale uses numeric updatedAt or 0, then falsey timestamp or age strictly greater than 24 hours. Exactly 24 hours is not stale; future/Infinity timestamps can appear fresh, while NaN is falsey/stale. providerHealthScore reads Date.now internally, independently of a separately supplied staleness-probe clock. Stale scores cap at 50 rather than raising bad history to 50.

Create/fetch recorders ignore a falsey provider ID, otherwise lock provider_health_lock across load/mutate/save. Increment attempts; on success increment successes, stamp success and append Math.max(0, supplied latency), retaining last 12 samples. This is not finite validation: NaN/Infinity can enter a successful sample. Failures do not append latency; use supplied truthy error or create_failed/fetch_failed, clipped to 200 code units. Create success clears lastError; fetch success leaves that text. Both stamp updatedAt. Load failure returns an empty map; save ranks updatedAt, keeps 40 and rekeys by each value's providerId. The save wrapper itself is intentionally lock-free.

Ranking preserves caller IDs, including duplicates, and stable score ties. No deep count/ring normalization occurs here, so malformed numeric histories can produce NaN rather than a guaranteed 0–100 result. Missing health creates a fresh in-memory empty score-50 record without persisting it.

resolveCreateProvider filters falsey IDs, accepts valid explicit unless forceHealthPick, then valid site-rule provider, then best health with threshold30. forceHealthPick still allows the site rule. getBestHealthyProvider returns the highest ranked record even when none meets threshold. With ordinary nonempty string IDs this makes later preferred/first fallback branches unreachable; a health read/scoring error propagates instead of activating them. The separate best-health default threshold is35. Failover ordering excludes exact tried IDs, then ranks, without deduplicating inputs or replacing navbar order.

Evidence: complete provider-health.ts; provider-health storage load/save and caps; INTEL-001 remains the main formula contract. The mixed intelligence unit file tests score examples, not recording/concurrency/provider resolution.

## JOURNEY-003 — Wizard session storage and merge

Store map under autofillWizardSessions_v1, with normalized domain::tab:ID or domain::shared. Prefer storage.session.get; a rejected returned Promise falls back to local.get. If session is absent or its get throws synchronously before that Promise catch attaches, the outer catch returns an empty map instead. A successful session read without the key does not consult local. Outer read/shape/iteration failures yield an empty map.

Load retains records whose now−(updatedAt || 0) is strictly less than two hours. This is a **sliding inactivity** filter, not fixed expiry from startedAt. Future timestamps can survive; no complete record/domain/step/filled schema is checked. Filtering is read projection, not immediate deletion from storage. A corrupt null value can fail the entire load, not merely that row.

Under autofill_wizard_sessions_lock, upsert loads matching normalized key and builds:

| Field                      | Merge rule                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| domain/tabId               | Normalized requested domain; requested tabId or previous tabId                                            |
| step                       | Truthy partial step, otherwise previous step, otherwise form                                              |
| email/identityId/addressId | Explicit non-undefined value, including null, otherwise previous                                          |
| filled                     | Previous map then partial map; no field whitelist, size cap or secret stripping                           |
| startedAt/updatedAt        | Previous truthy startedAt or now; fresh now for updatedAt                                                 |
| paths                      | Set union previous then partial, last 12 unique entries; repeat does not move an existing path to the end |

saveAll sorts values newest updatedAt first, keeps 30 and reconstructs keys from each value. This can repair a mismatched stored key or collapse duplicate canonical values; upsert returns its built object even when trimming/collision changes what survives. Raw session.set is tried first; on rejection/throw write the trimmed map to local through the retry helper. There is no deletion or merge of an older copy in the other storage area. Later successful empty session reads can mask a local fallback copy.

Normal fill caller stores email plus identity/address IDs and pathname, not passwords in filled. The low-level shape and local fallback do not enforce that producer convention. There is no automatic per-tab-close purge in this module.

## JOURNEY-004 — Wizard lookup, clearing and receiver precedence

getWizardSession with tab ID reads only its exact normalized key; without tab ID, filter values by exact normalized domain and return newest updatedAt. Clear under the same lock removes one exact tab key or every value with that domain, then saves the trimmed remainder.

advanceWizardStep builds an upsert input in this order: explicit domain, step, tabId, then extra. Therefore extra can override domain, step or tabId in this leaf. The handler casts extra without stripping these fields; injecting sender.tab.id as the positional argument does not prevent a supplied extra.tabId from winning. The upsert handler, in contrast, spreads partial and then overwrites tabId with sender.tab.id. Neither wizard handler family performs the credential-style domain comparison here, and advance accepts a required string step without runtime enum validation. Do not turn the intended tab-scoped convention into a stronger universal authorization guarantee.

The background wizard read cache has 500 ms TTL and key session|raw requested domain|sender tab. Upsert/advance invalidate the requested domain/tab key; tab-scoped clear invalidates that key, tabless clear invalidates all. Domain normalization happens in the storage helper, not this cache key; alias/case variants can refer to one record while retaining different entries until expiry. An extra override can also make mutation target differ from the invalidated requested key. Pending read cache semantics are specified separately.

Content runtime resumes only the top frame or a frame with an initial auth surface, refreshes site privacy, resumes outcome tracking when formScanning, and checks wizard only when otpDetection. Existing session plus detected otp step advances it and can open wait panel only when smartOtpAttach and session email; profile step only advances metadata. The live caller supplies normal pathname extras, not overriding metadata.

Evidence JOURNEY-003/004: complete wizard-session.ts; bridge wrappers and content resume/autofill sections; all four message handlers and wizard cache declaration. Caller-scope discrepancies are documented, not repaired by this task.

## JOURNEY-005 — Fixed-lifetime signup attempts and caller binding

Attempts live in signupAttempts_v1 as an array, maximum last 30. Read session in a try/await; synchronous or asynchronous failure reads local and remembers that area for subsequent writes. Successful missing session value means empty, not local fallback. saveAttempts uses writeWithRetry in the selected area; a later session write failure does not switch to local.

Admission requires a truthy entry with string id/credentialId/domain/email, boolean submitted, integer tabId/frameId, finite updatedAt/startedAt/expiresAt, startedAt <= now, expiresAt > now and expiresAt <= startedAt+two hours. There is no separate plain-object check. Empty strings, negative integer IDs, future updatedAt, duplicate IDs or malformed optional verification binding are not separately rejected. Read filtering/capping does not immediately rewrite storage.

beginSignupAttempt holds signup_attempts_lock then LOGIN_INFO lock. Find exact credential ID with normalized domain equal to actual caller host. Reject already verified/general signupStatus verified, falsey email, nonfinite/future timestamp or age greater than five minutes; exactly five minutes is permitted. Reuse an admitted attempt for the same credential/tab/frame/domain without extending expiry. Otherwise mint UUID, copy email/domain and owner metadata, submitted=false, fixed startedAt and expiresAt=now+two hours. Write credential.signupAttemptId before saving the attempt. Failure between these writes can leave a credential marker without a stored attempt; there is no rollback.

Public reference contains only id, credentialId, domain, email, submitted and expiresAt. No password or mail-link token is returned. getSignupAttempt sorts attempts by updatedAt descending and requires an existing login record matching credential ID, attempt marker, **exact email string** and normalized domain, then caller authorization.

Primary caller authorization requires original tab and frame, plus exact normalized domain before submission; after submission, a shared safe site boundary can match another subdomain. Alternate verification caller requires stored new-tab ID, top frame0, exact normalized host and SHA-256 of canonical URL with fragment removed. Browser sender adapter derives tab/frame/host/URL from sender document URL first, falling back to tab URL; requires tab ID and HTTP(S). Leaf callers are typed inputs, not independently identified browser senders.

## JOURNEY-006 — Progress persistence, timestamps and notification receipt

reportSignupProgress holds attempt lock, loads a current attempt, checks caller, then holds LOGIN_INFO while matching the same exact credential/marker/email/domain tuple. Submitted reports additionally require original tab/frame; every other progress report requires attempt.submitted already true.

| Progress             | Current mutation                                                                                         |
| -------------------- | -------------------------------------------------------------------------------------------------------- |
| submitted            | Set attempt.submitted; fill submittedAt only if nullish; set signupStatus=submitted only if not verified |
| created              | Set signupStatus=verified, verified=true; fill verifiedAt if nullish; does not confirm email             |
| verification_pending | Set emailVerificationStatus=pending unless already confirmed; does not itself set verified               |
| email_confirmed      | Set general verified state and timestamp, email status confirmed and emailVerifiedAt if nullish          |
| failed               | Set signupStatus=failed only if not verified; does not remove attempt                                    |

The background leaf does not inspect DOM or remotely prove these reports; validation of progress strings occurs in the runtime handler and evidence collection belongs to content. An already verified record can gain pending email status until confirmed; later failed/pending reports cannot downgrade confirmed/general success. Failed attempts are not terminally deleted and may receive later successful progress. No undetected transition is handled here despite that token existing in the exported status union.

Write loginInfo only when JSON serialization differs; return false when exact record is absent. Then update attempt.updatedAt and save attempts without extending expiresAt. General login mutation and attempt write are separate commits: later failure can follow an already-durable account status.

On first email_confirmed with falsey verificationNotifiedAt, set that marker before notification and enable sending unless notificationSettings.enabled === false. Disabled notifications still consume the marker. After attempt save, issue fire-and-forget signup-confirmed:credentialId notification with localized domain-only text and no password/link. Wrapper success or actual OS display is not awaited. A failed notification is not retried here because the marker already persists; a failed attempt save can prevent notification after the marker was committed. Repeated confirmation preserves existing timestamps and normally emits no second notification.

## JOURNEY-007 — Stored-mail confirmation attribution and tab navigation

openSignupVerificationLink parses URL, accepts HTTP(S) and rejects username/password. This is user-requested tab navigation, not a privileged provider fetch/SSRF guard. Bind an attempt only with a supplied addressId, HTTPS target, existing address and a stored message whose magicLinks contains the exact canonical target.href string. Finding the first such message ends message selection; it does not search later duplicate messages for a better attribution.

For that message, derive sender domain from the final @ mailbox suffix in from. Receipt prefers truthy received_at then stored_at, coerces Number and treats values <1e12 as seconds; this differs from generic toMs's threshold. Require finite time, at least attempt.startedAt−one minute and at most current time+one minute. Attempt must be admitted/submitted, email match address case-insensitively, sender and attempt share safe site boundary, and exact associated credential still exist. No check here uses the verification strip's maximum age, link score, declared expiresAt, message archive/delete flags or remote confirmation response.

If exactly one candidate body contains its credential's truthy username as a case-sensitive substring, choose it; otherwise choose only when total candidates exactly one. Multiple named or unnamed candidates stay unbound. Body precedence is body_plain || body_html || empty, not concatenation or sanitized text. Attribution identifies a plausible local attempt, not authenticated mail provenance.

No candidate: create target tab directly. Candidate: create about:blank tab, require its ID, reacquire attempt lock, reload admitted attempts, set binding tab/normalized target hostname/fragmentless URL hash if attempt still exists, save, then update tab to target. A disappeared candidate still permits navigation without binding. Binding/save/navigation are not one transaction; failure can leave blank tab or stored binding. One binding per attempt means opening another attributable link replaces the former new-tab binding.

UI shell resolves supplied inbox address by exact case-sensitive address equality to get addressId; fallback missing ID opens link without attribution. Runtime opener is extension-UI-only. Bound top-frame reports require the exact canonical URL except fragment; unrelated navigation/query change loses the alternate match.

## JOURNEY-008 — Visible page outcome evidence

detectSignupPage begins false/unknown/false. Query headings, paragraphs, labels, heading/dialog/status/alert roles, aria-live nodes and the configured success/error/toast/snackbar/MediaWiki class shapes. Examine the first 160 candidates in document order, counting hidden/empty/long nodes toward that cap. A rendered candidate and every parent must lack hidden/aria-hidden=true and computed display:none/visibility:hidden/opacity exactly0; its bounding box must be positive. This does not prove in-viewport, unoccluded pixels, nor traverse closed/open shadow roots automatically.

Collapse whitespace/trim text, ignore empty or >600characters. English failure expression sets failed first. A negative English token anywhere in that candidate prevents its positive matching; other candidates can still set success. Creation, confirmed and pending corpora include the actual shipped English and Arabic/German/Spanish/French/Japanese/Chinese/Thai phrases, rather than translated UI strings. Failure/negation corpora are narrower English expressions, so this is heuristic multilingual coverage, not universal recall.

Enabled, nonreadonly, rendered OTP/verification-name/id or one-time-code inputs force pending. Otherwise a pending phrase requires no active signup email/username/password fields, unless accountCreated already true. Pending overrides an earlier confirmed result. Failure can coexist with created/confirmed evidence; downstream watcher handles failed first. Generic Welcome title, URL query and pathname alone do not prove created/confirmed.

detectSignupWizardStep chooses pending→otp first, then not-failed and created/confirmed→done, otherwise profile/details/about-you/personal/complete-profile pathname segment→profile, else form. Profile path fallback still applies when failed. Wizard wrapper without document returns form.

Evidence: complete signup-page.ts/signup-state.ts and its JSDOM tests. Exact patterns/flags and primary-action scoring data are supplied in [signup-outcome-patterns.json](configuration/signup-outcome-patterns.json), so reconstruction does not require guessing the multilingual recognition corpus. No remote inference service is used by these helpers.

## JOURNEY-009 — Primary action selection and actual submission signals

Primary selection searches form/scope, or document if none. For a native form with ID, also search ownerDocument to include linked native button/input.form controls; other unrelated controls remain excluded. Candidates include button, submit/button inputs, role=button, href/button-style anchors. Require own rect at least8×8 and own computed display/visibility/opacity allowed, not disabled, joined aria/value/title/property/text label nonempty and <=80characters, no negative action/SSO label, and a supported primary-action phrase. This visibility helper does not walk ancestors like the outcome helper.

Score base10; signup-like +40, continue/next-like +30, login-like +20, BUTTON or submit input +8, contained in scope +15, primary/submit/cta/btn-primary/contained class +12. Bonuses combine; stable ties preserve discovery order, with possible duplicates from two roots. First visible enabled nonnegative native submit inside scope is a fallback score25 even without readable action text. It still rejects negative labels. Discovery alone does not check form validity.

clickPrimaryAction finds a control, checks supplied scope validity (native checkValidity or every willValidate descendant), focuses and calls click; if that throws, tries bubbling cancelable MouseEvent. True means the call/dispatch completed, not a network request, trusted event or server acceptance. hasAutoSubmitConsent requires exactly true; read failure logs and returns false.

armSignupOutcomeAfterSubmit replaces the document's previous watcher. Capture baseline visible evidence only when not yet submitted; retain per-progress successfully-reported set. Native form submission is admitted only from trusted submit targeting exact form with valid scope and no negative submitter; native submit button click alone is ignored. Trusted nonnative suitable control click inside scope can mark submission. No-form document watcher cannot establish a new submission through its click path, but can observe an already-submitted resumed attempt.

Explicit autoClick opts schedules one 280 ms attempt; immediately before click await consent, recheck stopped/submitted and scope validity. Successful click wrapper directly starts submitted reporting even though its synthetic click does not satisfy trusted-event listeners. That is authorized auto-submission inference, not verification of request delivery. A submission report must succeed before local submitted becomes true.

Observe body child/text and selected visibility attributes; poll every1,500ms only while document visible, tick on visible change, and expire at attempt.expiresAt. Mutation-triggered ticks are not themselves hidden-document-gated. Tick requires submitted and no current report; failed evidence reports failed and returns; then pending, newly-created relative to baseline, then newly-confirmed relative to baseline. Successful email_confirmed stops watcher; created/failed alone do not. Only successful reports enter the local dedup set, so failures can retry. Stop removes listeners, timer/interval, observer and active-owner references on replacement/pagehide/deadline; it does not delete the persisted attempt.

resumeSignupOutcome gets a background attempt; same ID/scope avoids replacing watcher; otherwise a future-expiry reference arms tracking without automatic click. Main fill wrapper begins attempts only for successful newly generated credentials, not saved-login replay. Replay's separate delayed auto-submit preserves saved status. Other lower-level fill entrypoints need not install this wrapper.

## JOURNEY-010 — Lightweight confirmation and evidence limits

The static content gate can report visible outcome evidence even without loading the full form runtime. It requires live gate, not finished/in-flight, nonempty evidence, formScanning=true from the background privacy response, and an already-submitted bound attempt. Without a cached attempt it stops further unmatched lookups after three misses; it does not create a new attempt from page text. Expired cached attempt ends tracking. Report failed alone when failure evidence exists, otherwise created/pending/confirmed in that order; deduplicate acknowledged reports and finish only on confirmed. Background exact caller/record checks still apply.

This gate and full watcher use the same page-evidence helper but different ownership/baseline/poll paths. The gate's outcome function, the full watcher and background status represent observed local evidence. They cannot establish that arbitrary websites actually created or confirmed an account under every layout/language, or that an OS notification appeared.

Evidence: named content/index reportVisibleOutcome; complete submit-action.ts; autofill-buttons runFillAll tracking section, content-runtime resume section, background handlers and UI opener. No fresh live-account acceptance is claimed.

## JOURNEY-011 — Fill-outcome memory versus verified account status

recordAutofillOutcome normalizes domain and returns on empty. Hold SITE_PROFILES lock while loading existing profile or defaults (zero counts, empty fieldKindsSeen, preferredMode=auto). Always update lastIdentityId/addressId/email from truthy supplied values or retain previous, even on failure; null/empty does not clear them. Increment successCount or failureCount according to the supplied fill-success boolean. Union prior field kinds with unique kinds from supplied formScore.fields, retain nullish signupLikelihood fallback, stamp success/failure time as applicable and updatedAt. These counters are not the fixed-attempt account-created/email-confirmed counters above.

usedReplay truthy forces preferredMode=replay even when success=false. Otherwise successful nonreplay fill retains replay or changes any other mode, including generate, to auto; failed nonreplay retains prior mode. Policy URLs union previous before new and keep **first** 12, not latest12; an already-full list need not admit a newly observed URL. No URL safety/record-inner-schema validation occurs in this leaf. Save through the unlocked helper while holding its required lock.

After profile commit and lock release, successful fill with identityId awaits sticky remember; successful fill with addressId+email awaits recordAddressAutofill; successful fill with addressId then best-effort imports/schedules the matching site-rule archive. Sticky/lifecycle failures propagate after profile commit and prevent later steps; archive-schedule failures are ignored. The runtime handler invalidates replay cache only after the whole function resolves, so a partial failure can leave a changed profile behind a briefly retained read.

shouldPreferReplay returns true for missing profile; generate=false, replay=true, otherwise successCount >= failureCount (ties true). It does not itself require a saved credential or consult general/email verification flags. Caller wording “when credential exists” is a consumer prerequisite, not this leaf's check.

## JOURNEY-012 — Freshness ranking and its test-data limits

rankIdentitiesForSignup reads local loginInfo and narrows only the outer array. It uses all supplied entries regardless of age, expiry, verified status or prior fill failure. Normalize l.domain || l.website and compare **exact** normalized domain for use history, rather than applying hint parent scope. Historical email lowercases without trimming. Construct global-email, exact-site-email and exact-site-identity sets.

For each identity start50, default+5; used identity on site−40, otherwise+15. Trim preferredEmail, ignore exact **random_active**, and accept a case-insensitive match to one supplied live email, keeping that live string's casing. Otherwise choose the first supplied email unused on the site, else first supplied live email. This is deterministic, not random, and the helper trusts the caller's “live” universe without reading address status or disposable-domain policy.

With chosen email: site-used−35 or fresh+20; globally used−5 even when the use was also this site. Without email−10. Any safe matching domainHint/override key adds10. Record machine reason tokens in evaluation order, return original Identity reference and chosen original live-email value, stable score sort and first candidate/null for pick. Different identities can choose the same first unused email; this is not an allocation of distinct pairs.

There is no explicit clamp, but the fixed implemented bonuses give maximum100 and minimum−30; the earlier blanket “may exceed100” prose was incorrect. A default, unused identity with unused email and matching hint reaches100. An already-used nondefault identity/site email/global email can reach−30. Array guarding does not deep-validate each historical record or supplied identity/email; malformed members can still throw.

Evidence: complete site-memory.ts/freshness.ts; uniqueFieldKinds leaf; prior intelligence storage/lifecycle contracts and main fill caller. The new freshness unit mapping reveals its “used” fixture never seeds a saved login, so it does not establish use penalties.

## Source-derived acceptance cases

| ID             | Preconditions / action                                                                                              | Expected current behavior                                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-JOURNEY-001 | Rule, sticky, profile, hints, selected and default compete.                                                         | Exact stated precedence; rule reason domain_hint, sticky/profile reason sticky; first matching identity wins.                                           |
| AC-JOURNEY-002 | Omitted versus empty identity array; explicit selection with storage lookup.                                        | Omitted loads list/selection together; empty returns none; read replaces supplied selection; result is original list reference.                         |
| AC-JOURNEY-003 | Shared-suffix hint and content foreign-domain route; remember after outcome.                                        | Safe hint scope and handler domain check remain separate; route alone does not apply overrides/write sticky.                                            |
| AC-JOURNEY-004 | Health latency1500/3000, unresolved age5/30minutes, exact24hours and future updatedAt.                              | Strict boundaries and stale cap50; no upward neutral reset or future timestamp rejection.                                                               |
| AC-JOURNEY-005 | Success/failure record, fetched success after error, NaN/Infinity sample.                                           | Attempts/rings/lastError asymmetry preserved; clamp is not finite validation; writes serialized then recency-capped40.                                  |
| AC-JOURNEY-006 | Every provider below minimum, forceHealthPick with rule, duplicate/tried IDs.                                       | Highest fallback still chosen; rule still wins force; ordinary prefer fallback unreachable; failover exact exclusions/no dedup.                         |
| AC-JOURNEY-007 | Wizard rejected session read, absent session API, successful missing key, failed session write.                     | Rejected Promise can read local; absent/sync-get failure outer empty; missing key not local fallback; set failure writes local separately.              |
| AC-JOURNEY-008 | Wizard idle exactly2hours/future timestamp, frequent updates, >30sessions and repeated paths.                       | Read TTL strict/sliding, future retained; newest30 save; existing path does not refresh insertion order; return need not imply retained entry.          |
| AC-JOURNEY-009 | Wizard partial undefined/null/empty fields and arbitrary filled data.                                               | Undefined retains; null clears; truthy step fallback; filled merge unrestricted; normal caller only sends email.                                        |
| AC-JOURNEY-010 | Advance extra overrides tab/domain/step; raw-domain cache aliases.                                                  | Extra wins leaf merge, unlike upsert handler forced tab; requested invalidation can differ; no universal wizard domain authorization inferred.          |
| AC-JOURNEY-011 | Exact tab/unscoped get and clear.                                                                                   | Exact getter isolates requested key; unscoped chooses newest domain; unscoped clear removes all and cache invalidates all.                              |
| AC-JOURNEY-012 | Attempt malformed fields, future updatedAt, old/future start or expired/far expiry.                                 | Exact loader checks only stated fields/time window; fixed expiry; no deep optional-binding validation.                                                  |
| AC-JOURNEY-013 | Begin fresh credential at5minutes, already verified or reused tuple; fail second write.                             | Exact boundary accepted; verified refused; existing fixed attempt reused; failed attempt save can leave credential marker.                              |
| AC-JOURNEY-014 | Original tab/frame changes host before/after submission; bound top frame query/fragment changes.                    | Exact host before, same-site after; binding matches canonical URL minus fragment, query matters; submitted report original tab/frame only.              |
| AC-JOURNEY-015 | Credential deleted/replaced/changed email/marker while attempt remains.                                             | Exact login binding prevents lookup/progress resurrection; no “newest same-site credential” fallback.                                                   |
| AC-JOURNEY-016 | Created before submitted, then submitted/created/pending/confirmed/failed.                                          | Pre-submit non-submit denied; account verified differs from email confirmed; confirmed/general success not downgraded; timestamps preserved.            |
| AC-JOURNEY-017 | Repeat confirmation with notifications disabled or create API failure.                                              | Marker persists once even disabled; no automatic retry/display receipt; domain-only notification after attempt save.                                    |
| AC-JOURNEY-018 | Login write succeeds then attempt save fails; retry progress.                                                       | Multi-store commit not atomic; status/notification marker can precede rejected overall call and skipped send.                                           |
| AC-JOURNEY-019 | Open malformed/credential/nonHTTP URL, HTTP link or HTTPS without matching address/mail.                            | Reject invalid kind/userinfo; valid unbound link still opens directly; UI-only boundary applies.                                                        |
| AC-JOURNEY-020 | Exact stored canonical link with stale mail/wrong sender/mailbox, or multiple candidates with one username mention. | Time/site/email/credential checks; one named or one total candidate binds; no strip expiry/score/authenticity guarantee.                                |
| AC-JOURNEY-021 | Bind blank tab, candidate disappears or update fails; open next matching link.                                      | Navigation can remain unbound/blank or saved binding survive failure; new binding replaces prior.                                                       |
| AC-JOURNEY-022 | Hidden ancestor, zero rect, >160candidates, >600text and negated success.                                           | Bounded candidate/own-parent render checks; no viewport/shadow/remote guarantee; negative candidate skips positive matches.                             |
| AC-JOURNEY-023 | Confirmed text with active OTP, pending help on initial form and simultaneous failure/success.                      | Pending can override confirmed; help alone insufficient with signup fields; failed handled first downstream.                                            |
| AC-JOURNEY-024 | Profile pathname with failed evidence; no document wizard wrapper.                                                  | Path fallback profile still possible; wrapper returns form without document.                                                                            |
| AC-JOURNEY-025 | In-scope versus unrelated/linked native controls; negative fallback and equal scores.                               | Linked native accepted, unrelated excluded; negative guard retained; stable score order; validity checked at click.                                     |
| AC-JOURNEY-026 | Consent false/string/read failure, invalid scope and authorized delayed synthetic click.                            | Only exact true admits auto path; validity required; returned click true is not server/submission receipt.                                              |
| AC-JOURNEY-027 | Synthetic/manual/native submit, old baseline success, failed report and pagehide/deadline.                          | Trusted/new evidence gate, acknowledged dedup/retry, cleanup; persisted attempt remains until admission expiry.                                         |
| AC-JOURNEY-028 | Resume same scope/ID and lightweight confirmation after3misses/privacy off.                                         | Reuse watcher; no new attempt from text; gate stops unmatched lookups and respects privacy/expiry.                                                      |
| AC-JOURNEY-029 | Fill succeeds/fails with explicit identity/address/email or null/empty fields.                                      | Site profile counts fill result and retains truthy routing metadata; null/empty not a clearing instruction; no account-verification inference.          |
| AC-JOURNEY-030 | Failed replay, successful generation from generate preference, full policy URL list and tied replay counts.         | Replay forces mode even on failure; successful nonreplay can change generate→auto; first12URLs retained; missing/tied auto profile prefers replay.      |
| AC-JOURNEY-031 | Profile saved then sticky or lifecycle write fails; archive schedule throws.                                        | Earlier profile commit survives, later steps can be skipped and handler cache invalidation not reached; schedule-only error ignored.                    |
| AC-JOURNEY-032 | History contains expired/unverified entries or parent-only domain; live email order/preference changes.             | All history participates; use requires exact normalized domain; first unused deterministic; supplied live casing retained.                              |
| AC-JOURNEY-033 | Default/fresh/email/hint maximum versus already-used minimum; several identities share one fresh email.             | Maximum100/minimum−30 without clamp; candidates can share email; stable ties preserve supplied identity order.                                          |
| AC-JOURNEY-034 | Nonarray login history versus malformed member and empty identities.                                                | Outer array guarded, members not deeply validated; malformed entries can throw; empty identities still follow storage-read path then return empty/null. |

Seven complete test files are mapped in [Testing Specification](../04-engineering/Testing-Specification.md#reviewed-existing-assertions--routing-wizard-and-signup-outcomes). Authored cases are not executed results. See GAP-160–169 in the [gap ledger](../05-traceability/Documentation-Gaps.md); native authorization, page evidence, storage-area failures and remote account outcomes remain unverified.
