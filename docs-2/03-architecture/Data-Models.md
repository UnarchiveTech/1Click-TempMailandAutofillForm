# Data models

The declarative [type-contract catalog](../05-traceability/evidence/type-contracts.json) contains interfaces/type aliases with fields, optionality and source positions. It is included inside docs-2 so reconstruction does not require the original files. Types state compile-time expectations; runtime validators below are narrower or more tolerant at specific boundaries. TypeScript casts are not validation.

## MODEL-001 — Address

Stable `id:string` identifies a provider session and physical email bags. `address:string` is its display/recipient address and can change alias without changing ID. `provider:string` refers to the configured DSL ID. Authentication token and sidToken are optional strings, encrypted with `_enc_:` at rest. `instanceUrl` retains the owner endpoint for multi-instance mailboxes. `lastSequence` tracks incremental provider fetch state.

Creation/expiry timestamps are numeric epoch milliseconds. `expiresAt<=0` is the liveness helper's no-expiry convention. Persisted `accountStatus` admits active/archived/deleted, optional for older data; derived `status` is removed on write. Archive reason/time/disposition distinguish manual from automated changes. Renewal fields: enabled flag `autoExtend`, in-progress start, count, latency, last success, failure count/time, next retry. Separate warning/expired notice flags prevent one warning consuming the expiry notice.

Tag schema is `tags:[{name,color}]` plus legacy first-tag mirrors `tag/tagColor`. Refresh failure stores kind network/provider/unknown, failedAt and keyed error. UI convenience fields such as computed expiry/received/last-used are not independent lifecycle truth.

Runtime persisted-address validator requires nonblank string ID/provider, email-like no-whitespace local@domain, finite numeric createdAt/expiresAt, string-or-absent auth fields, and known-or-absent accountStatus. It does not fully validate every optional field. Writer deduplicates exact stable IDs only, preserving different IDs with case-equivalent addresses. Reader returns decrypted tokens when available; on lock/failure, removes usable token values while preserving private encrypted backups for safe writeback.

Evidence: `src/utils/types.ts`: Address; `storage/storage-keys.ts`: `isPersistedAddress`, `getRawAddresses`, `getAddresses`, `setAddresses`.

## MODEL-002 — Email and attachments

Email identity is **mailbox owner plus message ID**, not message ID globally. Core fields: id,subject,from,optional from_name,received_at,body/body_html/body_plain,optional raw_source MIME. Raw provider timestamps can be seconds or milliseconds; shared normalizers convert at comparison/display boundaries. Do not multiply every timestamp unconditionally.

Verification fields: supported `otp` string/null, optional manual-only `otpCandidate` string/null, otp expiry, magicLinks list of URL/label/score/host/expiry, hasMagicLink. Optional `couponCode:string|null` is independent of OTP; optional `isReminder:boolean` and `isDeal:boolean` are passive categories. [Message code evidence](Message-Code-Evidence.md) and its [duration/telephone continuation](Duration-Phone-Deals-and-Unsubscribe.md) define classification, legacy display normalization and rescan behavior; these additions supersede the frozen type catalog's older Email snapshot. Unsubscribe is derived from existing message HTML/raw-source fields rather than a new persisted URL field. Attachment metadata: filename,MIME,optional part number/download URL; attachment presence can also be a provider flag without a full manifest. Message-level server retention is distinct from inbox expiry.

Local saved state includes original_inbox, local_only, first-local timestamp, stored_at, local soft-archive/delete timestamps and flags. Provider-side archive/delete and local saved/offline classification are different axes. Mail body content is untrusted even when stored locally. Attachment metadata is not file content or OS download history.

Physical bag parsing currently accepts array entries that are objects with an id property; it does not prove all body/date fields are valid. Render normalization and provider mapping must account for malformed input separately.

Evidence: types Email/EmailAttachment; `utils/dsl/email-fetcher.ts`; `utils/email/email-mapper.ts`; `storage-keys.ts`: `asEmailBag`.

## MODEL-003 — Identity

Identity is reusable profile data, separate from address and website login. Required persisted fields: id,name,firstNames,lastNames strings; useRandomPassword/isDefault booleans; finite createdAt. Other fields include username, custom password, phone/PIN, domain hints, preferredEmail (`__random_active__`, explicit address or selected-inbox fallback), gender/DOB/country/city/state/street, profile picture, timestamps/history, user agent, and per-domain field overrides. Names are stored as string fields; actual list parsing/generation behavior is part of autofill rules, not inferred from the plural property name.

Default identity and selected identity are distinct facts. A custom password is encrypted and must not leak through metadata bridge reads. Profile picture data/size/type and identity edit validation require their feature-specific rules; the generic persisted validator alone does not enforce them.

Evidence: types Identity; `storage-keys.ts`: `isPersistedIdentity`; identity action/controller paths.

## MODEL-004 — Saved website credential

`CredentialsHistoryItem` represents a saved login grouped by website/domain, independent of mailbox. It can retain email,username,name,phone,password,TOTP seed,addressId,identityId,filled field kinds, policy URLs and timestamps. Password and TOTP material are credentials, not harmless metadata. IDs link edits and signup progress to the exact record rather than “latest login.”

Signup fields distinguish pending_submit/submitted/verified/undetected/failed and separate email verification unknown/pending/confirmed. AttemptId, submittedAt, emailVerifiedAt and notification timestamp provide provenance/deduplication. Saving/replaying a login does not itself establish account creation or email confirmation.

Evidence: types CredentialsHistoryItem/SessionCredentials; intelligence signup-attempt modules; session-credential handlers. Full normalization, ID/delete/reorder/replay and session-merge behavior are specified in [Saved Login Support](Saved-Login-Support.md) and [Runtime Handler Contracts](Runtime-Handler-Contracts.md), with their actual runtime guards rather than type declarations treated as validation.

## MODEL-005 — Search, organization and rules

SavedSearchFilter stores name/id plus search query, OTP/attachment/unread flags, sender domain/email/multiple sender terms, date bounds/sort, recipient/subject, and negated sender/recipient/subject criteria. A saved filter must round-trip those fields; senderEmail is not a transient-only field.

Address tags identify inboxes; labels identify individual mailbox-scoped messages. Label maps are string arrays keyed by a scoped message key. Saved filters are named predicates, not automatic mailbox rules. Mailbox rules apply actions on mail; Site rules select site-context behavior. Rule interfaces and validation are in the type catalog; exact first-match/capacity/schedule behavior is specified in their dedicated feature analysis.

Read state map is `Record<string,boolean>` with canonical lowercased owner + underscore + case-sensitive message ID. Legacy casing variants are recognized; bare ID flags do not authorize read. Star/label helpers have their own mailbox-scope encodings; do not assume they equal read-state keys merely because all are strings.

Evidence: types SavedSearchFilter/EmailFilters; `utils/storage/storage-keys.ts`: `setEmailReadState`, `isEmailRead`, `createEmailReadChecker`, `getEmailLabelsMap`; email-label-key/email-star-key helpers.

<a id="model-006--email-storage-schema1"></a>

## MODEL-006 — Email storage schema2 (mixed-format migration)

| Key                                   | Value / ownership                                              |
| ------------------------------------- | -------------------------------------------------------------- |
| `emailStorageSchemaVersion`           | 2; legacy arrays remain readable and can coexist               |
| `emailStorageAddressIndex`            | addressID → email address, including retained overflow history |
| `storedEmailsByAddress_<encodedID>`   | Current legacy array, empty tombstone or ordered v2 manifest   |
| `archivedEmailsByAddress_<encodedID>` | Saved/history array, tombstone or ordered v2 manifest          |
| `emailRecord_v2_<encodedRoot>_<hash>` | One immutable complete message, scoped to its owning root      |
| `emailStorageMetadata`                | addressID → compact independent live/saved statistics          |
| `seenEmailIds`                        | Case-insensitive address → durable processed-ID list           |
| `readEmails`                          | Scoped flags                                                   |
| `starredEmails`                       | Scoped star keys with legacy cleanup handling                  |
| `emailLabels`                         | Scoped message → label names                                   |
| `lastMessageTimestamps`               | addressID → timestamp                                          |

Metadata live side: messageCount,unreadCount,latestReceivedAt,latestOtpAt,hasMagicLink,readStateVersion1. Saved side: archivedMessageCount,archivedUnreadCount,archivedLatestReceivedAt. Revision increases on recomputation. Null side argument means preserve that side; empty array means recompute zero. Normalize received timestamps to milliseconds before maxima. Empty both sides removes metadata; retained index entry may remain.

Logical global maps are computed from current indexed bags. For duplicate case-equivalent addresses, retain first spelling and merge unique message IDs rather than overwrite one bag. Missing physical bag reads empty. Current readers do not load obsolete flat `storedEmails`/`archivedEmails` as live schema. Global writer removes old flat keys after commit; do not seed tests with them.

Writers stage immutable records before committing manifests+index+metadata+coupled markers together. Per-bag and global writers publish empty tombstones before removing unused roots; cleanup failure cannot revive prior contents. Orphan cleanup retains reachable records and removes abandoned staging under the email lock. [Incremental mailbox persistence](Per-Message-Mailbox-Migration.md) defines the current format, proof reuse, quota/interruption paths, portable backup arrays and self-contained undo; [physical storage helpers](Physical-Mail-Storage.md) retains the other auth/address/merge contracts.

Evidence: `src/utils/storage/storage-keys.ts`, current schema helpers.

## MODEL-007 — Intelligence and activity

SiteProfile: domain,last identity/address/email, success/failure times and counts, field kinds seen, replay/generate/auto preference, policyURLs, likelihood and updatedAt; no password. ProviderHealth: attempts/successes for create/fetch, bounded latency arrays, last outcome/error. AddressLifecycleStats: addressId/address,sitesUsed,OTP/magic/autofill counts,last activity,observed flag,valueScore0–100. Current caps:80site profiles,12latency samples,40sites/address,40provider entries.

Activity detailed events contain ID/time/type and contextual data such as address,emailID,sender/subject,website,provider,outcome/error. Aggregate daily history stores counts, not extra mail details. Analytics stores totals, page/dialog visits, bounded performance samples, storage trend; derived performanceSummary is not persisted. Activity coverage/retention/reset behavior requires its dedicated specification.

Evidence: `features/intelligence/types.ts`; types Analytics/ActivityEvent; activity/history modules.

## MODEL-008 — Preferences and secret envelopes

Dynamic preference families: customInstances_<provider>, selectedInstance_<provider>, disabledInstances_<provider>, defaultDomain_<provider>. Sidebar default is right; density normalizes expanded/minimised (older comfortable/compact become expanded). Auto-refresh default30s, allowed0manual or10s–1h. Retention default30days, nonpositive means never, positive rounds/clamps1–365. Archived address cap default50,zero unlimited. Notification defaults enabled/sound enabled/one-hour warning.

Core settings initial state: autoCopyfalse,autoRenewtrue,scopeask,lead1minute,custom accentempty,address-color-themefalse,globalZoomfalse,developer/loggingfalse,faviconCachinglocal,email previewtooltip. Smart autofill defaults: human-like fill/timingtrue,40–180ms timing,dry-runtrue,smartOTPattachtrue,locale-awaretrue,block suggestion after3,undo depth5,auto-submitfalse. Timing min clamps10–500; max at leastmin+10 and at most2000. These defaults do not imply every settings value is runtime-shape validated identically.

Vault/key/backup envelopes are detailed in [Security](Security-Specification.md) and the backup feature specification. Do not include real JWK/token values in fixtures; generate fresh keys for tests. Use the declarative type catalog for complete field names, and feature contracts for invariant/transition meaning.

## MODEL-009 — Shared declarations versus executable validation

Complete utils/types.ts is mostly compile-time declarations. Its executable vocabulary is ADDRESS_STATUSES=['active','archived','deleted'], isAddressStatus requiring a string exactly included in that array, and DEFAULT_KEYBINDINGS. No address/email/identity/backup/message deep validator is generated merely by importing these interfaces. The optional/required fields and complete request unions are supplied in the type/message catalogs; receiver-specific authorization, normalization and shape tolerance take precedence over comments or a cast at a send site. For example received_at's Unix-seconds comment is not a universal units guarantee; actual readers have their separately documented conversion thresholds. The nextRetryAt comment about never archiving while enabled does not override the implemented configurable first-failure archive policy.

Default bindings are refresh/create/copy-email/copy-OTP on r/n/c/o with both ctrlKey/metaKey flags, Escape for close, and Alt+Shift+a/i/l/m/f for addresses/identities/saved-logins/account-selector/search. Actual modifier matching is defined by the keyboard dispatcher, not by assuming both modifiers must physically be held. These are mutable JavaScript objects, not frozen configuration records. Factory/normalization ownership is described separately.

view-types.ts declares22 View tokens,13 explicit activity-dialog tokens and their three string-membership predicates. ACTIVITY_PAGE_KEYS is the same VIEW_LIST array, while KNOWN_VIEWS is a separate Set. TypeScript readonly/ReadonlySet annotations do not freeze either object at runtime. Predicates are exact and case-sensitive with no trim/legacy alias mapping. The _VIEW_EXHAUSTIVE object is created through Object.fromEntries and asserted as Record<View,true>; that assertion does not independently check a missing member in the list. The satisfies annotation checks listed members, not by itself that every union member is listed. Current list and union match; this is a future-maintenance boundary, not an observed missing current route or a freshly executed compiler test.

intelligence/types.ts declares field-score/site-profile/provider-health/lifecycle/notification/route/plan shapes and exports mutable notification defaults plus compile-time-as-const caps:80 site profiles,12 latency samples,40 sites per address,40 provider entries. Runtime repositories enforce their documented subset rather than automatically validating every declared property. tour-types.ts declares step placement/data shape and exports productTourCompleted/pendingProductTour/productTourVersion keys and version3; it starts no tour. Lightweight content-constants.ts exports password8–42, username1–64, phone ranges200–999/100–999/1000–9999, button opacity.92/1 and default toast3,000ms, with no loader or side effects beyond declarations. Actual generated values and control consumers remain their feature owners.

Evidence: complete src/utils/types.ts, features/types/view-types.ts, features/intelligence/types.ts, features/product-tour/tour-types.ts and utils/content/content-constants.ts; [navigation](../02-interface/Navigation-and-Layout.md), [field planning](Autofill-Field-Planning.md), [signup](Signup-State-and-Routing.md) and [tour](../02-interface/Verification-Panel-and-Tour.md) supply executable consumers. Type extraction is not universal runtime validation.

| ID           | Preconditions / action                                                                                           | Expected current behavior                                                                                                             |
| ------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| AC-MODEL-001 | Pass whitespace/case variant/unknown type to a View/activity/address-status predicate.                           | Exact string membership only; interfaces do not normalize/validate an entire imported record.                                         |
| AC-MODEL-002 | Inspect current route list, asserted exhaustiveness record, readonly-annotated collections or exported defaults. | Current22/13 tokens match; assertions/readonly do not supply missing-member proof or runtime freezing.                                |
| AC-MODEL-003 | Compare declared timestamp/retry comments, type-only profile/tour data and actual consuming helper.              | Implemented reader/policy owns units/transition/validation; declarations/constants alone neither start behavior nor enforce all caps. |
