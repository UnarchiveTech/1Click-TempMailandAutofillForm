# Backup, synchronization and verification detection

Current detection follow-up: [Message code evidence](../03-architecture/Message-Code-Evidence.md) adds negative prose/date/time evidence, separates unknown-context manual OTP candidates from automatic verification, and defines coupon/reminder badges. Its classification/storage rules supersede earlier code-shaped-token assumptions below.

Status: **IMPLEMENTED**, subject to the explicit path limitations below. Evidence: `features/settings/backup-actions.ts`; `features/backup/webdav-sync.ts`; `utils/storage/storage-snapshot.ts`; `entrypoints/background/parsing/ai-detection.ts`; `features/address/verification-items.ts`; `utils/otp/verification-policy.ts`. No external service availability was tested here.

## FEAT-014 — Selective backup

Seven categories exist: settings, identities, savedLogins, addresses, filters, mailboxRules, siteRules. Payload builder/local inspection with an empty category list mean all seven; the export action and import action both reject an empty selection. Addresses optionally include stored and archived logical message maps, hydrated from ID-keyed storage using selected address records and the live index. That scope assumes consistent ID/address/index data; the helper is not a general independent authorization/filter for malformed inputs. Overflow-only addresses outside the selected address list are not automatically added. [Complete backup pipeline](../03-architecture/Backup-Pipeline-and-Commit-Boundaries.md) specifies all52 declarations, exact category asymmetry, parser/crypto/preview/merge/persistence/undo boundaries and finite assertion evidence.

Default export strips identity profile pictures, but keeps device-key-encrypted passwords and address tokens. Exclude secrets additionally removes login password/TOTP secret, identity custom password, address token/sidToken, settings custom password, WebDAV auth/backup passwords if present, and vault/key material. “Without secrets” does not mean without personal metadata or message bodies.

### FILE-001 — Plain backup envelope

```json
{
  "version": "3.0",
  "exportDate": "2026-10-17T00:00:00.000Z",
  "categories": ["addresses"],
  "data": { "addresses": [], "storedEmails": {}, "archivedEmails": {} },
  "secretsExcluded": true,
  "integrityHash": "<sha256-of-canonical-data>"
}
```

All categories selected use `categories:"all"`. `integrityHash` is SHA-256 of canonical JSON of data, verified before legacy normalization. It detects corruption; without a trusted signature it does not authenticate an author who can also change the hash. A `keyFingerprint` is SHA-256 of the exported local master JWK JSON and is included when available unless secrets were excluded. Hash and fingerprint creation are best effort. Full category-key/default declarations are in the [constant catalog](../03-architecture/Constant-Catalog.json); the backup settings allowlist is narrower than all application preferences. Do not promise a byte-exact clone of every setting from a normal backup.

### FILE-002 — Password-encrypted envelope

```json
{
  "version": "3.0",
  "encrypted": true,
  "salt": "<16-byte-hex>",
  "ciphertext": "<12-byte-IV-hex>:<AES-GCM-ciphertext-hex>",
  "kdf": {
    "algorithm": "argon2id",
    "formatVersion": 1,
    "version": 19,
    "memoryKiB": 19456,
    "iterations": 2,
    "parallelism": 1,
    "hashLength": 32
  },
  "exportDate": "<ISO-date>",
  "wrappedMasterKey": "<encrypted-JWK-payload>"
}
```

The KDF object is the exact supported profile; see [Security Specification](../03-architecture/Security-Specification.md). Export password minimum12characters. Use a fresh random salt and IV; encrypt JSON of the plain envelope with AES-GCM. Reject unsupported/missing profiles when decrypting, without a legacy KDF retry. If selected data contains device-bound ciphertext, attempt to wrap the device master key with the same password/salt/profile. Wrapping is best effort: encryption success alone does not guarantee portability to another device.

Cross-device restore unwraps the source key transiently, re-encrypts recognized secret stores with the local key, and changes the payload fingerprint only if every recognized ciphertext succeeded. Do not persist the foreign raw key. Orchestrators refuse a partially re-encrypted payload when `leftUntouched>0`. Failed unwrap returns the unchanged payload for the mismatch policy rather than pretending re-encryption succeeded.

## FEAT-015 — Import inspection, merge and replacement

Reject more than50MiB actual UTF-8 bytes before JSON parsing; file input checks declared file size before materializing text. Strip BOM/outer whitespace; support a JSON-string-wrapped file, standard envelope, nested backup/export/payload/content envelope, and recognized older raw storage dumps. A limited fallback removes block comments, whole-line comments and trailing commas. This is compatibility handling, not a general JSONC parser promise.

Inspect category presence and counts before confirmation. Preview reports new/skipped identities, logins, filters/rules, accepted/skipped/renewable/nonrenewable expired addresses, settings keys, replacement flag, and possible dropped or blocked secrets.

### RULE-011 — Conflict and expiry policy

| Data                               | Merge identity                                                                 | Existing record behavior                                                          | Replace behavior                                                                            |
| ---------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| identities/filters/rules/addresses | stable ID                                                                      | existing wins, append unseen IDs                                                  | deduplicate incoming IDs for identities/filters/rules; addresses use accepted incoming list |
| saved logins                       | lowercased trimmed domain + email (username only when email is null/undefined) | retain existing semantic account, append unseen account                           | use incoming login list                                                                     |
| generated email history            | case-insensitive email                                                         | existing wins                                                                     | incoming history                                                                            |
| message bags                       | canonical mailbox; message ID                                                  | existing message wins collision; concatenate unseen IDs; ID-less records retained | incoming filtered bags, merging aliases by message ID                                       |
| settings                           | explicit allowlist                                                             | imported present keys overwrite selected keys                                     | same selected-key assignment, not a full storage wipe                                       |

Expired mode defaults skip; renewableOnly accepts expired sessions only if the provider advertises renewal; all accepts every expired session. Expired nonrenewable active addresses become archived history. Positive future expiry or a no-expiry sentinel is live; invalid present expiry is not proof of liveness. Resolve imported active ID if live, else retain a valid existing selection on merge, else first live or first available address.

Imported mailbox and site rules are sanitized and **disabled for review**. Mailbox rules cannot import automatic OTP copying or outbound forwarding actions. Validate ID/pattern lengths, supported fields and allowlists; cap rule counts40 in each family. Re-read and merge rules under site→mailbox→archive-schedule locks to preserve concurrent rule edits, and reconcile dependent schedules. Do not infer that every other import category has the same concurrency protection.

For included message bags, rebuild the ID index from the resulting address list and corresponding metadata together with the import patch. Address aliases resolve case-insensitively, then by local part for multi-domain inboxes. Explicitly absent partial bags for retained IDs are preserved; supplied empty bags are meaningful. An overflow-only ID absent from that resulting list can leave the index and have its bags removed even on merge; do not infer full old-index preservation from the source comment. Remove orphan physical keys after the landed import on a best-effort retried sweep. Replace addresses **without emails** leaves existing message bags/index alone.

Foreign fingerprint plus existing secret-bearing data blocks selected secret import. With no existing secret-bearing data, test whether selected ciphertext decrypts locally; if not, drop unusable secret fields and report affected inboxes for reauthentication. Unknown/no fingerprint does not trigger that exact mismatch branch. A fingerprint is not equivalent to exhaustive schema validation.

Replace-address import attempts a pre-write undo snapshot of addresses, active selection, index, archived overflow, raw ID-keyed bags and metadata. Snapshot failure is logged but does not block import. Successful import advances mutation revision; undo must check that revision before offering restoration. Restore is single-shot, removes bags introduced by the import, restores raw captured bags and index (including overflow), restores/recomputes metadata, consumes the snapshot and marks a new mutation. This is broader than a generic delete snapshot.

## FEAT-016 — WebDAV backup

User configures directory URL, optional username and basic-auth password, optional backup-encryption password, feature enablement, scheduling flag and positive day interval (default1). Passwords are encrypted at rest. An explicitly supplied empty password clears it; undefined preserves an existing encrypted field. Disable preserves connection details and clears autoBackup. Legacy records with URL and no enabled field are enabled.

HTTPS required unless allowInsecureHttp is explicitly true. Reject URL-embedded credentials, private hosts/IPs and unsafe DNS/redirect results. Test/upload/download first perform static URL preflight, then DNS-aware checks immediately before the initial request and every redirect; saving settings itself does not run those validators. Built-in dns.google host permission supports the guard. Connection test sends PROPFIND with Depth:0;2xx/207/**405** are accepted as reachable,401/403 mean auth failure,404 missing directory. A405 is a reachability heuristic, not successful write permission.

Filename default `1click-mail-backup.json`; length1–255, starts alphanumeric, remaining ASCII alphanumeric/dot/underscore/hyphen, rejects `..` anywhere and dot/dotdot. Append its encoded filename through URL resolution. Basic Authorization is Base64 of UTF-8 `username:password`. PUT uploads JSON content type; GET applies50MiB input-byte checks. Thirty-second AbortController surrounds transport; download includes body reading, without a hard Promise deadline over uncooperative validation. In nonstreaming mode a missing length coerces to0 and can reach text() before post-read size rejection; do not claim allocation is always bounded before reading. [Complete WebDAV contract](../03-architecture/WebDAV-Transport-and-Settings.md) specifies all validation, transport, settings, secret, orchestration and exception boundaries. Localized structured errors preserve status slots.

Manual export can upload selected categories/exclude-secrets with optional file encryption. Automatic upload uses all categories, requires feature+schedule+URL, and **skips** if configured encryption password cannot decrypt (for example a locked vault); it never silently falls back to an unencrypted file. Record lastWebDAVSyncAt after successful orchestrated upload; raw transport helper does not. Download-and-restore decrypts/rekeys if needed, then merges all categories including all expired sessions and emails. This is snapshot upload/download, not bidirectional per-record synchronization or conflict-free replication.

## FEAT-017 — Local and optional AI verification extraction

Algorithm is default. AI mode requires configured base URL, API key and model. Append `/chat/completions` unless already present. POST JSON `{model,temperature:0,messages}` with Bearer key and15second timeout. Connection test sends `ping` with max_tokens5. Active AI selection with missing config or any detection request/parsing failure falls back to local extraction. A successful AI result, including no result, is authoritative; it is not automatically unioned with local detections.

Single mail input truncates subject500chars and plain/HTML each8000. Batch sends up to10mails/request, subject200 and each body2000, sequential chunks. Redact obvious email addresses, phone numbers and16digit card shapes; preserve code digits and URLs. Email content is fenced as untrusted data and system instructions demand extraction, but that prompt is not a cryptographic validation boundary.

Accept JSON object/array, optional code fences/prose/wrapper recovery. Batch results map valid index to its email, else position; duplicate index keeps the first and warns. Missing item becomes an empty result. Validate OTP as trimmed whitespace/hyphen-free alphanumeric of configured min/max length containing a digit. AI magic URL maximum2048chars; HTTPS except localhost HTTP; apply local blocked-host/path/age checks with strict tracking/unsubscribe exclusions. If sender parses, URL host must equal sender host or be its subdomain (not the reverse); an unparseable sender skips that allowlist check. Label maximum200; accepted AI link score10. These checks do not prove an AI code literally occurs in the mail.

Cache `aiDetectionCache`: configuration fingerprint over endpoint/key/model, entries keyed by FNV-1a(subject,NUL,HTML,NUL,plain,NUL,sender), max500 evict oldest writes. Raw API key is not stored in that signature. Hash collisions are possible; this is not an authorization primitive. Cache stores detected OTP/link metadata locally; stale magic links miss even with unchanged content. Clear-cache removes persisted cache best effort. Manual rescan may bypass cache and refresh it. A failed batch falls back locally for the full input set. Background session API keepalive is attempted between chunks.

## FEAT-018 — Verification history and grouping

Verification preferences: max age30minutes default, normalize rounded1–1440, grouping address default or website. Effective expiry is the earlier of detected expiry and received-time+user maximum. Missing/invalid/nonpositive receipt or receipt more than2minutes into future yields expiry0. Seconds/milliseconds normalize via shared time conversion.

Deduplicate by lowercased inbox, message ID, kind and value. Codes and links occupy separate lanes; lane is inbox+registrable website (fallback sender/message ID)+kind. Sort newest received first with stable ties. A newer message reserves its lane **even after expiry**, so an older long-lived code never reappears as current when the newer one expires. Fresh older messages and locally archived messages are earlier; expired remains expired. Locally deleted mail is omitted. Address grouping places current mailbox first and nests website sections; website grouping nests address sections. Each group retains every item, not only a representative code.

Helper precision: [Verification Records and Preferences](../03-architecture/Verification-Records-and-Preferences.md) defines exact sentinel/value identity, sender/link association, same-message lane behavior, expired/future candidate reservation, persisted preference acknowledgement and manual-history actions. The age limit governs this current-item projection and the mailbox-rule auto-copy predicate; host-page transport/cache freshness guards have separate contracts. Expired history items can still be copied/opened manually. The separate exact-URL magic-link collector is exported/tested but has no observed application caller.

## Acceptance cases

| ID            | Steps                                                                       | Expected                                                                             |
| ------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| AC-BK-001     | Select addresses only, export                                               | Only selected address surface hydrated; seven-category metadata accurate             |
| AC-BK-002     | Exclude secrets, inspect JSON                                               | Password/token/TOTP/key fields absent; metadata may remain                           |
| AC-BK-003     | Encrypted export12char password, different local key restore                | Supported Argon2id decrypt; all source secrets rekey or explicit failure/drop policy |
| AC-BK-004     | Plain integrityHash mismatch                                                | Import stops before writes                                                           |
| AC-BK-005     | Merge two logins same domain, distinct emails                               | Both accounts retained; same semantic account not duplicated                         |
| AC-BK-006     | Import automation with enabled/autoCopy/forward fields                      | Rules disabled, secret-copy/outbound action not activated                            |
| AC-BK-007     | Replace addresses without emails                                            | Physical message bags/index preserved                                                |
| AC-BK-008     | Replace with email bags, then current-generation Undo                       | Original overflow/index/raw bags restored; imported-only bags removed                |
| AC-BK-009     | WebDAV configured encryption password, locked vault, scheduled run          | Skip with error; no plaintext fallback upload                                        |
| AC-BK-010     | URL redirects to private IP                                                 | Request rejected before target fetch                                                 |
| AC-DETECT-001 | AI offline/malformed reply                                                  | Local algorithm fallback                                                             |
| AC-DETECT-002 | AI valid empty reply                                                        | Empty result remains authoritative                                                   |
| AC-DETECT-003 | Batch duplicate index and foreign-domain link                               | First index kept; rejected link omitted                                              |
| AC-DETECT-004 | A received12:00/detected1h; B received12:10/no expiry; limit30min; now12:41 | Neither old A nor expired B becomes current; no resurrection                         |
