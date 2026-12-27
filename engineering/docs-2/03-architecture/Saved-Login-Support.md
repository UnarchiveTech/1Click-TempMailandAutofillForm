# Saved-login loading, replay selection and review support

Status: **IMPLEMENTED** helper behavior verified from complete sources named below and their specified caller sections. This supplements [Saved Logins UI](../01-product/Profiles-Activity-and-Clipboard.md#feat-027--saved-credentials-and-replay), [runtime handlers](Runtime-Handler-Contracts.md), [record guards](Record-Integrity-and-Recovery.md) and [security](Security-Specification.md). No password, address, profile or secret from real user storage was read. All examples are synthetic; source tests were inspected, not executed.

## LOGINHELP-001 — Decryption projection and ciphertext heuristic

`decryptCredentials` processes entries sequentially and returns new shallow records. For each truthy password await decrypt. If decrypt throws, retain the original value only when it does not look like ciphertext; otherwise set projected password undefined and add passwordNeedsReentry=true. Emit one warning with the stripped count after the loop. Keep the durable encrypted record unchanged. The helper alone has no vault-lock gate; callers decide when decryption is allowed.

The ciphertext heuristic is not a format marker or cryptographic verification. Values shorter than40 are false. Inspect at most first88 characters, require base64 alphabet with at most two padding equals, and decode with atob. Count characters below32 except tab/newline/carriage-return, or above126. Return true only when their fraction is **greater than .35**; decode failure returns false. Consequently printable-ASCII base64 is not classified as ciphertext, and other strings may be false positives/negatives. Do not replace this with a claim every failed decrypt safely identifies every encrypted password.

Successful decrypt is used even when falsy; failed non-ciphertext stays raw for legacy plaintext. Existing metadata is spread through the projection; the helper is not a comprehensive schema parser or persisted-display-flag scrubber. The later replay pool independently rejects missing passwords and values still satisfying the ciphertext heuristic.

Evidence: complete `src/features/login-info/saved-login-credentials.ts`; `src/utils/security/crypto.ts`: looksLikeCiphertext body. Encryption/KDF/key ownership remains in the security and vault specifications.

## LOGINHELP-002 — Loaded IDs and post-mutation IDs are different mechanisms

`loadLoginInfo(ext,setters)` acquires login_info_lock, reads raw loginInfo, accepts an array and filters entries to nonnull nonarray objects. It does not validate every field. An absent/falsy ID or any ID whose string form ends hyphen+digits is replaced with crypto.randomUUID. This can include an arbitrary ID ending that way, not just one recognized historical prefix. Save the repaired list only when an ID changed; then release the lock, decrypt and publish. A corrupt truthy nonstring ID not ending that pattern can survive the field-level validation boundary.

Read/repair/save/decrypt/publish exceptions log and resolve without replacing UI state or returning a failure result. Decryption occurs after the repair lock is released; no generation token prevents an older load publishing after newer state. Merely returning from load is not proof of a successful refresh.

The private stableLoginId used by mutations retains a truthy ID unless its **string method** match detects the same trailing pattern. Otherwise construct `login_` plus domain|email|username with every character other than ASCII alphanumeric/underscore/hyphen replaced by underscore. Timestamp is **not** part of this identifier despite the older comment. This is a lossy legacy fallback, not a uniqueness guarantee. Nonstring truthy ID can throw here because the implementation calls its match method directly.

## LOGINHELP-003 — Locked latest-storage deletion and before-target reorder

The shared mutation helper acquires login_info_lock, reads latest loginInfo using value-or-empty fallback, invokes the mutation, writes with retry, decrypts the written list and publishes projected records with stableLoginId. Unlike load, it does not first run the object-entry filter. Truthy malformed storage or entry fields can fail in the mutation/decryption phase. On any failure, log and resolve; there is no propagated success boolean, rollback, or toast in this helper. A failure after persistence can leave storage changed while UI stays old.

| Operation            | No-change/lookup behavior                                                                                                        | Commit behavior                                                                                                                                                   |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| deleteLoginById      | Find first matching stableLoginId. If absent, skip storage write but remove that exact ID from current UI via functional setter. | Remove only that first matching raw record, persist then project full result. Lossy legacy duplicate identifiers are not bulk-deleted.                            |
| reorderLoginInfo     | Equal input indices returns before lock; invalid original-list indices cause no change.                                          | Move before target using shared moveItemBefore, including target-index adjustment for a downward move.                                                            |
| reorderLoginInfoById | Empty/equal IDs return; copy raw items with existing ID or fallback, find exact IDs; missing/same indices cause no change.       | Reorder full latest list before target and persist copied records, including fallback IDs created for ID-less entries. It does not perform load's UUID migration. |

No-change means null mutation result, not an empty array: a valid empty result can be saved. A caller awaiting these actions cannot distinguish a logged failure from completion. Current shell passes ext and login setters; view activation/reorder/selection rules are documented separately. The independently implemented view bulk-delete action has its own lock/write boundary and should not be inferred to inherit this helper's catch or ID repair.

Evidence: complete `src/features/login-info/login-actions.ts`; AppLayout load/reorder wiring; SavedLoginsView bulk deletion. Shared array before-target convention is specified in [record integrity](Record-Integrity-and-Recovery.md).

## LOGINHELP-004 — Replay lookup and liveness scope

Normalize requested domain; empty returns credential=null/fromSiteProfile=false. Get the **exact normalized-domain** site profile; this helper does not walk to a parent's remembered profile. Profile read failure is optional. Remember lastEmail, lastAddressId and lastIdentityId independently.

Read addresses and loginInfo as array-or-empty only. Entries are not individually sanitized here; malformed entries can throw into the outer catch. Live address IDs exclude exact archived/deleted status and require hasLiveExpiry: absent/null or finite numeric≤0 is no deadline; finite future numeric is live; string/NaN/infinite/past is dead. Unknown statuses are not explicitly rejected by this predicate. Remove a remembered lastAddressId if not in the live set, but retain its lastEmail/lastIdentityId. No ID-less mailbox/email fallback repairs this pointer.

Domain matching is directional: exact normalized match always allowed, including exact public suffix. Otherwise a saved parent domain may match its dot-subdomain only when that parent is not a public suffix. No upward or sibling match. Raw login metadata is filtered to these domain matches, then mailbox eligibility: a login with falsy/missing addressId is allowed, otherwise its addressId must be in the live set. There is no email-to-address cross-check for an ID-less import. A user-supplied addressId is a **preference pool**, not a strict exclusion of credentials from other live inboxes.

Only these matching live entries are decrypted; opening one website does not decrypt all unrelated saved passwords. Read preference listOrder exactly for stored list order; every other value uses recent timestamp order. The helper's fields are typed but not all runtime strings/timestamps are validated: sorting uses timestamp-or0 subtraction, and profile/email comparison lowercases without trim.

## LOGINHELP-005 — Metadata flags, priority and return shapes

Vault-lock check rejection is caught as false in this leaf. It does not independently establish key availability; crypto can still reject later. Before decrypt, define the locked-branch hasSavedLogin as **some raw domain match has a truthy password AND some raw domain match is mailbox-eligible**. These two predicates need not be satisfied by the same record. If vault locked and that conjunction is true, return null credential, vaultLocked=true/hasSavedLogin=true and remembered metadata.

Otherwise decrypt eligible domain matches and reject missing/password-looking-like-ciphertext results. If pool empty, return null credential, vaultLocked=false and hasSavedLogin=(raw domain-match count>0), even if none was live/decryptable. Do not interpret hasSavedLogin universally as a replayable account or a row with a usable password.

Choose the first **nonempty** priority pool:

1. Login email equals profile remembered email, case-insensitively.
2. Login addressId equals requested addressId.
3. Login addressId equals remaining live profile addressId.
4. All eligible domain matches.

Within pool choose first stored row for listOrder, otherwise highest timestamp-or0. Parent saved credentials do not gain a different priority from exact-domain credentials once both are accepted. Return credential containing only email/password (empty fallback) and username/name/phone/website (null fallback). No credential ID, address ID, identity ID or timestamp inside that bundle.

The **outer package** separately returns lastEmail/addressId/identityId from the selected match when truthy, otherwise remembered profile values; fromSiteProfile reflects whether remembered profile email or live addressId existed, **not whether the winner came from a profile priority pool**. An identity-only profile does not make it true. Successful match has vaultLocked=false/hasSavedLogin=true. Any outer exception logs and returns only null credential/fromSiteProfile=false, without an explicit error flag; a malformed-storage failure can therefore look like no replay to a consumer.

`findReusableCredentialForDomain` returns only the credential from this package, discarding explanatory flags. Keep this wrapper distinct from the domain authorization enforced by callers.

Evidence: complete saved-login-credentials.ts; intelligence/storage getSiteProfile; shared expiry/array guard bodies; [runtime API](Runtime-Handler-Contracts.md).

### Message boundary differences

findReusableIdentity and findSiteReplay require domain, and for a content sender verify the domain is allowed for that sender; extension-page sender bypasses that handler-level domain condition. Both accept optional string addressId. findReusableIdentity returns found/credential/last metadata/fromSiteProfile, **omitting** vaultLocked/hasSavedLogin. findSiteReplay returns success=true plus the entire replay package and found. Since lookup catches its own errors, success=true/found=false need not prove a successful storage read.

copySiteLoginPassword always uses isDomainAllowedForSender, then resolves the same replay pool. It copies only if selected credential has password and its email lowercases equal the requested email; this is not an arbitrary per-email lookup over all stored matches. Copy uses the background clipboard owner; response reports success, not the password itself. Error envelopes and outer allowed message contexts remain in the runtime contract.

Evidence: message-handler findReusableIdentity/findSiteReplay/copySiteLoginPassword bodies. UI-driven refill has an additional destination-domain check specified separately; do not remove it because lookup matching already ran at an earlier time.

## LOGINHELP-006 — Local policy review map

`setPolicyReviewed(key,reviewed)` acquires policyReviewedMap_lock, reads the latest map, accepts a nonnull nonarray object and retains entries whose values are booleans. Merge one supplied key, including false (do not delete it), and save with retry. No key syntax, URL validity, capacity/expiry or per-login deletion cleanup is enforced here. The lock serializes calls through this owner, not a multi-key transaction with login deletion.

UI uses a per-key pending set, optimistically writes that checkbox, ignores repeat edits while pending and restores only that key's previous value on rejection. Log and localized operation-failed feedback then clear pending in finally. Other in-flight keys remain. This means reviewed locally; it neither records legal consent with a website nor submits the policy URL.

Evidence: complete `src/features/login-info/policy-review.ts`; SavedLoginsView savePolicyReview and policy rows.

## LOGINHELP-007 — Health report arithmetic and representation limits

Start100. If login email exists, find **first** case-insensitive equal local address; deleted or time-expired adds high expired_mailbox and−40. No match is not an issue. Archived alone with no elapsed deadline is not a high issue; email and ID matching differ from replay liveness. Do not label all score100 records safe to replay.

Any exact equal nonempty supplied password on a record whose **raw domain string differs** adds medium reused_password and−25 once, however many duplicates. No normalization or decryption occurs in auditor; two URL spellings can differ, encrypted representations can conceal reuse, and input data ownership matters. The active unlocked view supplies its loaded/decrypted login list.

Numeric positive timestamp older than180days adds low stale_login and−15. Timestamp is milliseconds directly with no seconds conversion. Missing/zero/nonnumber/NaN has no stale issue; a future positive timestamp also does not. Infinity is numeric/positive but produces negative age, not stale. Return max(0,score) and issues in expiry→reuse→stale order, with localized message keys. Maximum implemented deductions sum80, so ordinary valid inputs bottom at20 despite the defensive zero clamp.

Evidence: complete `src/features/login-info/login-auditor.ts`; SavedLoginsView health report map/summary and [diagnostics](../01-product/Settings-Diagnostics-and-Demo.md#login-health-001--saved-account-health). This is not an online breach check or inference that the remote account is active.

## Acceptance contracts

| Test ID          | Preconditions                                                                    | Steps                                                                                 | Expected result                                                                                                                                                        | Requirement       |
| ---------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| AC-LOGINHELP-001 | Synthetic successful/failed decrypt values                                       | Decrypt plaintext-like and binary-base64-like failures and inspect storage            | Sequential projections retain legacy-like text, withhold detected ciphertext/flag reentry, warn count; durable values unchanged                                        | LOGINHELP-001     |
| AC-LOGINHELP-002 | Legacy/absent/trailing-digit IDs, malformed entry fixtures                       | Load then separately exercise ID-based mutations                                      | Load filters object records and persists UUID repairs; mutations use lossy domain/email/username fallback and their own validation/catch boundary                      | LOGINHELP-002–003 |
| AC-LOGINHELP-003 | Latest list A/B/C/D and missing targets                                          | Move A before C by stable ID; delete missing/existing duplicate-fallback target       | Result B/A/C/D; missing delete changes UI only; first raw match removed; unrelated records remain                                                                      | LOGINHELP-003     |
| AC-LOGINHELP-004 | Live/dead/no-ID imports across parent/child/shared domains                       | Request child domain with optional address preference                                 | Only matching live metadata decrypted; imported no-ID entries eligible; no upward/sibling/public-suffix inheritance; address argument is preference, not strict filter | LOGINHELP-004     |
| AC-LOGINHELP-005 | Mixed password-bearing dead row and live passwordless row                        | Lock vault; compare empty eligible pool unlocked and remembered metadata              | Locked conjunction can involve two rows; hasSavedLogin differs by branch; dead profile ID removed without dropping profile email/identity                              | LOGINHELP-005     |
| AC-LOGINHELP-006 | Profile email, requested inbox, profile inbox and timestamp competitors          | Resolve with recent then listOrder; compare no-profile/exact-profile requests         | First nonempty priority pool wins; order preference only within pool; fromSiteProfile means remembered metadata presence, not winner provenance                        | LOGINHELP-005     |
| AC-LOGINHELP-007 | Authorized synthetic sender and selected replay                                  | Call both replay messages, request copy for different email, simulate leaf read error | Wrapper fields differ; copy rejects nonwinner email; caught lookup error can produce successful envelope with found=false                                              | LOGINHELP-005     |
| AC-LOGINHELP-008 | Concurrent review keys and a corrupt prior map                                   | Save booleans then reject one UI save                                                 | Sanitize nonbooleans, merge latest map including false; UI rolls back only failed pending key with feedback                                                            | LOGINHELP-006     |
| AC-LOGINHELP-009 | Missing/archived/expired addresses, reused supplied passwords and age boundaries | Compute local health on each case, including combined issues                          | Match first email; archived-only not expiry; raw differing domains/reused representations and >180day rule; ordinary minimum20                                         | LOGINHELP-007     |

Full existing saved-login-credentials, login-replay, policy-review and login-auditor test files were inspected; their precise scope and limitations are in [Testing Specification](../04-engineering/Testing-Specification.md). This does not certify fresh browser/vault/clipboard operation.
