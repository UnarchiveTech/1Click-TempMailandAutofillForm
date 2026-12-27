# Backup import and encryption assertion contracts

**IMPLEMENTED, source-reviewed:** complete `tests/unit/features/settings/backup-actions.test.ts` (1,932 lines, 72 bodies) and `tests/unit/features/settings/import-dialog-flow.test.ts` (676 lines, 6 bodies). All fixtures, helper substitutes and assertions were read, not just titles. No test, cryptographic function, import/restore or storage operation was executed during review. Runtime behavior remains owned by [backup and detection](../01-product/Backup-and-Detection.md), [backup dialogs](../02-interface/Backup-Dialogs.md), [vault lifecycle](../03-architecture/Vault-Key-and-Recovery-Lifecycle.md) and [record integrity](../03-architecture/Record-Integrity-and-Recovery.md).

## BACKUPASSERT-001 — Test environment and independent-evidence limits

The 72-body file provides in-memory browser local/session methods backed by the **same object**, sets a browser global, resets the real cached key once before all tests, mocks provider configuration (Guerrilla renewable, Burner nonrenewable), generates one file-local AES-GCM-256 key and substitutes selected crypto exports. The real backup module is dynamically imported after those mock registrations. Comments about a static backup import, PBKDF2 and bunfig-only isolation are stale descriptions, not the active setup.

Both files implement their own AES-GCM/base64/hex helpers, wrapping, ciphertext heuristic and selected secret-store inspection. They call hash-wasm Argon2id with domain-separated UTF-8 password bytes, the fixed profile and a hex salt. The wrapping helper's `_kdf` parameter is accepted but ignored: derivation uses its captured fixed profile. The six-body file duplicates the profile locally and defines supported-profile comparison as JSON.stringify equality. Such substitutes can exercise backup orchestration using real local crypto primitives while **not testing the production crypto helper implementation or arbitrary profile propagation**.

The inspection substitute covers loginInfo.password, identities.customPassword, address token/sidToken and passwordSettings.customPassword; it only considers values passing its own base64/nonprintable heuristic. It does not independently establish parity with every production ciphertext store or malformed case. Per-operation fake `makeExt` stores are shallow copies with immediate writes; the main file records set patches, while the six-body file lacks a remove method. Module mocks are restored at file end; browser globals and every local/session key/cache are not independently reset before every body. No actual browser transaction, structured clone, Svelte proxy, encryption-key lifetime or concurrent process is tested by these mocks.

## BACKUPASSERT-002 — Catalogue, normalization and basic export/import (30 bodies)

The first nine groups of the 72-body file total 30:

| Group                         | Bodies | Exact covered behavior                                                                                                                                   |
| ----------------------------- | -----: | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Category keys                 |      2 | Identities+filters include selected keys and exclude addresses; all categories contain selected settings/address/filter keys                             |
| Expiry/normalization          |      3 | Past/future expiry; mocked nonrenewable expired active becomes archived; mocked renewable expired stays active                                           |
| Expired-mode selection        |      4 | Legacy include flag maps to all; default skip; explicit renewableOnly; skip drops expired; renewableOnly partitions providers; all archives nonrenewable |
| Category inference/inspection |      2 | Present data keys imply categories; three addresses partition live/expired renewable/nonrenewable                                                        |
| Secret stripping              |      1 | Login/identity/address/settings selected fields absent after stripping; fixture supplies sidToken but does not separately assert its removal             |
| Basic payload export          |      2 | Selected categories only and exact customPassword retained; excludeSecrets flag removes token                                                            |
| Password envelope             |      3 | At least 12 characters; selected round-trip plus wrong password rejection; parser recognizes encrypted kind                                              |
| Preview                       |      1 | New/existing identity counts plus accepted/expired address counts                                                                                        |
| Import behavior               |     12 | Expiry exclusion/bags, proxy copy, metadata replacement, identity merge/replace, renewal count, active ID choice, multi-login and case normalization     |

The export test's customPassword fixture is literally the test string `secret`, not actual ciphertext; its expectation proves retention, not that normal export encrypts that field. Category tests inspect selected representative keys, not an independently enumerated exhaustive category schema.

The proxy case supplies a custom recursive Proxy with a Symbol marker, then checks the written bag is an array without that marker. It is not a real Svelte `$state` proxy or Chrome structured-clone experiment. Email replacement checks live metadata revision 2→3/counts1 and removes the dropped address metadata. Identity merge preserves the existing colliding record; replace leaves only the incoming ID. Active ID fixtures prefer a live inbox over an expired requested candidate and choose the imported ID from empty storage. Login merge permits two usernames on one domain plus a second domain; normalized email/domain collision leaves one; emailHistory casing leaves one. Case-varied email bags combine into stable order e1,e2,e3. These are finite fixtures, not every malformed record, collision or provider configuration.

The saved-login summary fixture expects 3 imported saved logins for the incoming list even with an existing duplicate, so summary counts must not be casually reinterpreted as “new rows added” across every category. Actual count semantics belong to the runtime owner.

## BACKUPASSERT-003 — Integrity, fingerprints and wrapping (17 bodies)

Nine integrity/fingerprint bodies check string hash/fingerprint presence, omitted fingerprint with excludeSecrets, successful plain parse retaining hash/data, modified data rejected for integrity, exact text size-cap boundary, oversized File rejected without calling text(), mismatch plus existing secret-bearing data rejected, mismatch into empty store allowed with a flag, and matching fingerprint avoids that flag. The at-cap input is ASCII garbage and must reach JSON-format rejection; it is **not a valid backup of that size**. One additional code unit hits the size gate. This does not establish every UTF-8 byte boundary or every envelope/version/schema mutation. Hash presence is not authentication or origin trust.

Eight wrapped-key bodies check key wrapping when secrets present; no wrapped key when absent or excluded; local key unwrap with correct password/wrong password null; five selected secret values migrated from a foreign AES key into local key, retaining token prefix and updating fingerprint; migrated payload avoids import key mixing with existing data; wrong unwrap returns the original object/false; and missing wrapper returns original object/false. The five migration values are login password, identity custom password, token, sidToken and settings custom password. “Every secret store” in the title is scoped to these fixtures, not a future-proof inventory. The test's wrap/unwrap substitutes ignore the supplied profile argument, so they cannot prove nondefault KDF argument handling.

## BACKUPASSERT-004 — Mailbag compatibility and Argon metadata (9 bodies)

Three compatibility bodies check: **some** captured storage patch contains both addresses and an ID-keyed mailbag; replacing addresses with `includeEmails:false` preserves the old address index and both old live/archived bags; and merge without emails preserves the existing bag/index. The first does not require exactly one total write or demonstrate cross-call atomicity. The second title says it prunes index/orphans, but its assertions and trailing comment explicitly require **preservation**. That contradictory title must not define the rebuilt behavior.

Two email-bag bodies check merge appends new IDs while deduplicating existing live/archived IDs and creates a new inbox bag; replace leaves only incoming e5. They assert ID ordering, but do not compare the content of the duplicate e2/e9 to establish which duplicate's fields won. No quota/write failure, cleanup rollback, overlapping import or independent reader is supplied.

Four Argon-profile bodies check exported metadata equals the supported profile and decrypts; missing/huge-memory metadata rejects; wrapped-key migration succeeds for recorded profile; and missing wrapper metadata yields false with original foreign ciphertext still decryptable under the foreign key. The “before derivation” rejection title has no derivation-call spy, so rejection **stage** is not proved. The final comment says secrets are dropped, but this helper's actual assertions preserve the ciphertext; dropping, when required, belongs to the later import policy. This task changes neither helper nor test.

## BACKUPASSERT-005 — Restore policies, rules and settings (16 bodies)

Three wipe/restore cases check foreign undecryptable selected secrets are dropped while rows remain and flags report it; a stale/different fingerprint whose value decrypts locally retains the password; and same-device token survives. Fingerprint mismatch alone therefore does not define “drop all secrets”; decryptability and destination policy matter.

Seven mailbox-rule cases check key/category mapping, export/count/inference, preview new versus existing under merge/replace, merge preserving old colliding rule while sanitizing new enabled/autoCopy/forwarding capability, replace whole list disabled, and a mismatched fingerprint not blocking rules-only import. The last asserts a complete normalized rule: legacy sender field becomes senderOrRecipient with matchingVersion2, disabled, no allowlists/label, null autoArchiveDays, false silence/autoCopy and test NOW timestamps. No actual rule execution, forwarding request or archive alarm is driven.

Four site-rule cases check full export/category/count; a single body loops merge and replace and expects incoming preferences retained but enabled false, lengths2/1; replacing site rules removes that family's schedule source while retaining a mailbox source as the top rule; and 40 existing rules plus a new merge rejects and leaves the rules array unchanged. The over-capacity title says “without writing”, but the assertions inspect only the rules value, not the recorded write list or every store.

Two settings-password cases check the field counts as a secret and causes key wrapping, then same-key restore remains decryptable. They do not exercise the settings UI's useCustom toggle workflow or a genuinely locked/restarted vault.

Group accounting: basic 30 + integrity/wrapper 17 + compatibility/bags/Argon 9 + wipe/rules/settings 16 = **72** body declarations. The site-rule merge/replace loop is inside one body, not two separate declared tests.

## BACKUPASSERT-006 — The six “dialog flow” assertions

The second file does **not mount ImportBackupDialog**. Its header claiming no component harness exists is stale: a shared harness exists elsewhere. It reconstructs the parse → resolve → inspect → preview → import pipeline in helper functions, defaults includeEmails=true/expiredMode=all/conflictPolicy=replace at fixed NOW, and manually builds selected success-message parts using asynchronous translations. That duplicated message builder does not import or verify the actual dialog renderer/branch ordering, and uses bare count translations rather than independently checking every current plural call site.

Its six bodies establish:

1. A foreign-key payload with two address credentials, login, identity and settings custom password imports structure on an empty destination, previews five droppable values, reports mismatch/drop and exact reauthentication address, maps mail to the stable ID/index, preserves nonsecret settings, removes all five values, and includes translated drop/mismatch warnings.
2. Expired-mode filtering removes the skipped inbox from the reauthentication list, leaving only actually imported live address.
3. Existing destination secret-bearing address makes foreign import blocked in preview and import throws.
4. Filters-only selection on a foreign-fingerprint backup neither blocks nor drops; mismatch flag remains and filter imports.
5. Foreign fingerprint with locally decryptable token neither blocks nor drops and token still decrypts.
6. Matching fingerprint preserves token, no mismatch/drop flag and no manually assembled drop warning.

These are substantial module-pipeline fixtures. They do not verify real file picker/paste/drop input, password prompt, dialog step buttons, Escape/focus/scroll, rendered summary/plural choices, category toggles, reauthentication walkthrough navigation, request cancellation or error feedback. No KDF/profile substitute here is an independent production crypto test.

## BACKUPASSERT-007 — Acceptance

| Test ID             | Requirement      | Preconditions and steps                                | Expected result and boundary                                                            |
| ------------------- | ---------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| AC-BACKUPASSERT-001 | BACKUPASSERT-001 | Read both complete environments                        | Same-object local/session and duplicate crypto inspectors/Argon helpers explicit        |
| AC-BACKUPASSERT-002 | BACKUPASSERT-001 | Supply alternate KDF argument to test wrapper          | Captured fixed profile is used; fixture cannot prove arbitrary profile propagation      |
| AC-BACKUPASSERT-003 | BACKUPASSERT-002 | Catalogue/expiry/export fixtures                       | Mock capability differs from independent real provider configuration proof              |
| AC-BACKUPASSERT-004 | BACKUPASSERT-002 | Retained customPassword export fixture                 | Exact test string retention, not proof normal export encrypts it                        |
| AC-BACKUPASSERT-005 | BACKUPASSERT-002 | Custom Proxy and mail metadata fixtures                | Marker-free arrays/revision/counts asserted; no native structured-clone result inferred |
| AC-BACKUPASSERT-006 | BACKUPASSERT-002 | Identity/login/history/bag collision cases             | Preserve finite policies and summary-count distinctions                                 |
| AC-BACKUPASSERT-007 | BACKUPASSERT-003 | Hash tamper and size-cap boundary                      | ASCII invalid JSON reaches parsing at cap; not valid cap-sized/Unicode backup proof     |
| AC-BACKUPASSERT-008 | BACKUPASSERT-003 | Foreign-to-local migration of five values              | Prefix/fingerprint and decryptability checked for those stores, not all future schemas  |
| AC-BACKUPASSERT-009 | BACKUPASSERT-003 | Wrong/missing wrapping key                             | Original payload/false result distinct from later secret-drop policy                    |
| AC-BACKUPASSERT-010 | BACKUPASSERT-004 | Address/mail co-patch assertion                        | At least one co-patch, not exactly one total write or transaction proof                 |
| AC-BACKUPASSERT-011 | BACKUPASSERT-004 | Replace addresses without email import                 | Index and live/archived bags preserved despite opposite test title                      |
| AC-BACKUPASSERT-012 | BACKUPASSERT-004 | Merge/replace email bags                               | ID sequence asserted; duplicate message-field winner not independently checked          |
| AC-BACKUPASSERT-013 | BACKUPASSERT-004 | Missing/unsupported Argon metadata                     | Rejection proved by assertion; pre-derivation stage has no spy                          |
| AC-BACKUPASSERT-014 | BACKUPASSERT-004 | Missing wrapper metadata                               | Ciphertext retained at this helper; comment claiming drop not authoritative             |
| AC-BACKUPASSERT-015 | BACKUPASSERT-005 | Foreign fingerprint/readable versus unreadable secrets | Decryptability and destination policy control drop/block, not fingerprint alone         |
| AC-BACKUPASSERT-016 | BACKUPASSERT-005 | Mailbox/site rules import                              | Disabled/normalized incoming rules, merge/replace and family schedule preservation      |
| AC-BACKUPASSERT-017 | BACKUPASSERT-005 | Over-capacity rules fixture                            | Existing rules value unchanged; no universal zero-write assertion                       |
| AC-BACKUPASSERT-018 | BACKUPASSERT-006 | Six parse/preview/import pipeline bodies               | Exact five-value warning/drop and narrowed reauthentication behavior                    |
| AC-BACKUPASSERT-019 | BACKUPASSERT-006 | Manually assembled success message                     | Translated text tested; actual dialog/plural DOM not mounted                            |
| AC-BACKUPASSERT-020 | BACKUPASSERT-007 | Evidence accounting                                    | Two full files/78 bodies read; no test/import/crypto/storage operation performed        |
