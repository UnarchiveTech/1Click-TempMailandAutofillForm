# Provider, vault and WebDAV integration assertions

This chapter maps three complete existing files and **75 bodies**: `tests/integration/provider-lifecycle.test.ts` (24), `tests/integration/vault-state-machine.test.ts` (21), and `tests/unit/features/backup/webdav-sync.test.ts` (30). **Source review only:** no tests, cryptographic operation, browser storage, DNS, HTTP request or provider account creation was executed. Product/runtime contracts remain in [provider lifecycle](../01-product/Provider-and-Address-Lifecycle.md), [scheduling](../03-architecture/Polling-and-Expiry-Scheduling.md), [vault lifecycle](../03-architecture/Vault-Key-and-Recovery-Lifecycle.md), [backup](../01-product/Backup-and-Detection.md) and [WebDAV dialog](../02-interface/Library-and-WebDAV-Dialogs.md).

## INTEGRATIONASSERT-001 — Provider lifecycle is a helper composition test

The file fixes `NOW` at module import, uses one-hour offsets, constructs address objects and calls real status/timing helpers. It does **not** run the address manager, archive storage writers, scheduler, provider network API or a real lifecycle transition. “active → expired → archived → renew-or-error” describes compared fixtures and action decisions, not a persisted sequence performed by this file.

Its 24 cases are:

| Group              | Bodies | Assertions                                                                                                                                                                                                            |
| ------------------ | -----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status predicates  |      6 | Future active/live, past expired/not archived, archived dominance, deleted dominance, zero-expiry active, null→deleted                                                                                                |
| Renewal capability |      5 | Guerrilla result is merely boolean; unknown/null provider false; deleted and archived fixtures cannot auto-renew                                                                                                      |
| Drag decision      |      6 | Live→inactive archive; archived→inactive no-op; expired Guerrilla→live accepts either error_no_renew **or renew**; live→live no-op; future archived→live unarchive; deleted no-op both targets                        |
| Timing             |      5 | Seconds creation yields millisecond-range value and later expiry; absent fields use exact fallback+duration; absolute expiry greater than one hour; relative TTL within one second; past pair retains creation<expiry |
| Composition        |      2 | Derived past expiry classified expired; duration-derived future classified active                                                                                                                                     |

The Guerrilla capability body has contradictory historical comments but only checks `typeof result === 'boolean'`. The drag body intentionally accepts two opposite capability outcomes; neither proves the current configuration's renewal choice. The absolute-expiry body lacks an actual competing TTL field despite its priority title. The seconds-created case checks a broad numeric range, not exact timestamp equality. The archived renewal fixture leaves autoExtend false; its negative result does not establish behavior for an archived inbox explicitly enabled for renewal. Native scheduling, failure retries, archive provenance, successful unarchive policy, time-boundary races and future DSL combinations remain separate requirements.

## INTEGRATIONASSERT-002 — Vault integration is cryptographic composition

The filename's “state machine” does **not** mean `setupMasterPassword`, `lockVault`, unlock orchestration or persistent protected/unprotected transitions are exercised. The file generates extractable AES-GCM-256 keys with Web Crypto; exports/imports JWK JSON; generates random 16-byte hex salts; and invokes low-level wrapping/encryption helpers. It does not supply extension storage mocks or drive vault UI.

Eight password-wrap bodies check correct-password/salt round-trip; wrong password and salt return null; two encryptions differ and both unwrap; ciphertext differs from/does not contain selected JWK plaintext marker; empty password round-trip; Unicode password round-trip; and reimported key type/algorithm. Empty password acceptance belongs to this **low-level helper**, not the UI password validation policy.

Six low-level encryption bodies check manual decryption of returned base64 bytes using first **12 bytes as IV** and remainder ciphertext; same-payload ciphertext differences; different-key differences; JSON-export/import key still decrypts; empty input produces nonempty output; and Unicode input manually decrypts. Random inequality fixtures do not independently establish entropy, authentication security, mutation rejection or algorithm compliance for every malformed input. The empty-input body does not decrypt its result.

Five VaultLockedError cases check Error/class identity, name, default developer message, custom message and throwing/catch matching. They never call getOrCreateMasterKey to prove it throws in a locked context. Two final composition bodies wrap/unwrap identical key material then use the restored key for manual payload decryption; and show changed password fails. Assertions concern the same local helpers, not an independent cryptographic oracle, persisted recovery, KDF parameter/version compatibility, biometric paths, rekey rollback or multi-context locks. Those have separate contracts/evidence.

## INTEGRATIONASSERT-003 — WebDAV fake environment and settings

The WebDAV unit file registers local/session storage mocks, writes a fake browser global, dynamically imports actual WebDAV/backup/error helpers and replaces global fetch. DNS-over-HTTPS URLs receive fixed successful public A/AAAA responses; ordinary URLs consume a queued Response, defaulting to 404. `beforeEach` clears local storage and response/call arrays, **not session storage or all imported module caches**. Module mocks are restored after all bodies; global fetch/browser assignments are not separately restored in this file. The last fetch-exception case replaces fetch permanently for its remaining file lifetime. File isolation is therefore a separate runner requirement.

Seven settings bodies check encrypted password fields exist without selected plaintext substrings and decrypt; explicit empty fields remove both secrets; config builder decrypts auth; missing settings safe defaults (empty URL, secure HTTP flag false, auto backup false, one day); interval/auto flag round-trip; explicit master off/on and legacy URL-enabled fallback; and disabling clears enabled/auto while retaining details/interval. These do not inspect every storage area for plaintext, prove at-rest key protection, omitted-versus-empty concurrency, failed-save rollback or settings UI retention.

Two connection bodies check successful 207 uses PROPFIND/manual redirects and makes exactly two **stubbed DNS** calls; 401 carries `errors.webdavAuthFailed`. That is no evidence of actual host permissions, DoH reachability, server CORS, DNS rebinding or redirect handling. DNS failure/private/mixed responses are not supplied by this stub.

## INTEGRATIONASSERT-004 — Upload, restore, automation and errors

Three full-backup upload bodies assert one PUT to the canonical backup filename with version 3.0 and one address; encrypted envelope flag/string ciphertext for a supplied password; and insecure URL rejection with no ordinary HTTP call. The last assertion counts only the non-DNS call array. Three export bodies check settings-only category exclusion, selected plaintext secret removal plus secretsExcluded, and empty category list falling back to all. A positive sync timestamp is asserted on the category-subset success.

Four restore bodies check plain one-address import and refresh callback; actual encrypted backup creation followed by successful decrypt/import; missing password rejects with no imported addresses; and HTTP500 carries a key plus status slot. The plain “merge” fixture begins without a colliding local address, so it does not establish merge conflict preservation. The HTTP500 body's “without writing” title is stronger than its result assertions: it does not snapshot every store or assert no writes. Missing-password checks only addresses, not all possible bookkeeping writes. Refresh failure, corrupt envelope, wrong password, partial restore, size limits and replace policy are not covered here.

Six automatic-backup bodies check disabled auto, disabled master with a URL, absent URL, successful encrypted upload and timestamp, corrupt stored backup-password ciphertext causes fail-closed/no upload, and failed upload leaves no sync timestamp. The success body asserts Authorization **contains Basic**, not the decoded username/password, and encrypted=true rather than independently decrypting that upload. Interval days is persisted in its setup but no elapsed/due scheduling is asserted. The corrupt ciphertext fixture represents inability to decrypt, not a complete real locked-vault transition.

Five formatting bodies map selected fetch/network/DNS text, timeout text and SSL text to stable localized keys; keep an unrecognized diagnostic out of the returned fallback and render it through a fake translator; and make connection testing return unreachable when all fetches reject. The final exception can occur during stubbed DNS as well as DAV access, so it does not isolate the exact failing network stage. No native notification, HTTP server, storage contention, backup alarm or real credential use occurs in these assertions.

## INTEGRATIONASSERT-005 — Acceptance

| Test ID                  | Requirement           | Preconditions and steps                                  | Expected result and boundary                                                         |
| ------------------------ | --------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| AC-INTEGRATIONASSERT-001 | INTEGRATIONASSERT-001 | Reconcile 24 lifecycle bodies                            | Helper fixtures/action decisions, no persisted lifecycle or provider request         |
| AC-INTEGRATIONASSERT-002 | INTEGRATIONASSERT-001 | Guerrilla boolean and two-outcome drag tests             | Do not infer exact renewable configuration from permissive assertions                |
| AC-INTEGRATIONASSERT-003 | INTEGRATIONASSERT-001 | Timing priority/range/TTL cases                          | Broad comparisons and absent competing TTL distinguished from exact precedence proof |
| AC-INTEGRATIONASSERT-004 | INTEGRATIONASSERT-001 | Archived fixture without auto flag                       | Negative default does not forbid explicit archived renewal policy                    |
| AC-INTEGRATIONASSERT-005 | INTEGRATIONASSERT-002 | Reconcile 21 vault bodies                                | Low-level composition, not orchestration/storage state machine                       |
| AC-INTEGRATIONASSERT-006 | INTEGRATIONASSERT-002 | Empty/Unicode/wrong password and salt                    | Helper acceptance/rejection separated from UI password rules                         |
| AC-INTEGRATIONASSERT-007 | INTEGRATIONASSERT-002 | Manual payload decrypt and random ciphertext differences | 12-byte IV structure asserted; no independent entropy/compliance proof               |
| AC-INTEGRATIONASSERT-008 | INTEGRATIONASSERT-002 | VaultLockedError shape                                   | Constructed exception tests do not prove locked key getter behavior                  |
| AC-INTEGRATIONASSERT-009 | INTEGRATIONASSERT-003 | Fixed DNS and queued HTTP responses                      | Fake public answers/Response ordering do not verify server/permissions/CORS          |
| AC-INTEGRATIONASSERT-010 | INTEGRATIONASSERT-003 | Test cleanup and cache state                             | Local arrays reset; session/module/global cleanup limits explicit                    |
| AC-INTEGRATIONASSERT-011 | INTEGRATIONASSERT-003 | Settings secret/enabled/default cases                    | Exact fake-store assertions, not all-area at-rest security certification             |
| AC-INTEGRATIONASSERT-012 | INTEGRATIONASSERT-004 | Plain/encrypted/subset/secret-excluded uploads           | Body/URL/method flags with finite payloads; Basic substring not exact credentials    |
| AC-INTEGRATIONASSERT-013 | INTEGRATIONASSERT-004 | Merge restore into empty fixture                         | One import/refresh, not collision policy proof                                       |
| AC-INTEGRATIONASSERT-014 | INTEGRATIONASSERT-004 | Restore failure and missing password                     | Key/slot/address assertions; no universal no-write guarantee                         |
| AC-INTEGRATIONASSERT-015 | INTEGRATIONASSERT-004 | Auto backup interval and decrypt failure                 | No due-time test; corrupt ciphertext is not whole locked-vault transition            |
| AC-INTEGRATIONASSERT-016 | INTEGRATIONASSERT-004 | Fetch exception and error translator                     | Finite localized mapping, failing stage not independently isolated                   |
| AC-INTEGRATIONASSERT-017 | INTEGRATIONASSERT-005 | Count sources/bodies                                     | Three complete files, 24+21+30=75 bodies, no invented executions                     |
| AC-INTEGRATIONASSERT-018 | INTEGRATIONASSERT-005 | Report task side effects                                 | Documentation only; no crypto/storage/network/test operation performed               |
