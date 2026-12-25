# Account workspace, local message facts and explicit workflows

Current implementation addition, 2026-10-22. This contract supersedes the earlier snapshot only for the behavior described here. Historical source hashes and inventories remain historical. No new commercial service, telemetry destination or required browser permission was added.

## Requirements and entry points

| Requirement | Implemented behavior               | Entry point and acceptance                                                                                                                                                                                                                                                                                         |
| ----------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| REQ-AW-001  | Account health review              | Autofill → Sites → expand a domain → Account workspace. Review locally known mailbox expiry/deletion, archived status, recorded fetch failure, missing linked inbox, pending email confirmation, password reuse and credential age. Open the site or an available inbox.                                           |
| REQ-AW-002  | Guided email change                | In that workspace select an exact saved login and a live replacement inbox. Prepare a task without modifying the login; change and verify the email on the website yourself; tick the explicit attestation and confirm the second dialog. Only then update that login locally.                                     |
| REQ-AW-003  | Address dependency report          | Address details opens a report. Single and bulk deletion confirmations include the report and disable the destructive confirmation until it loads. Cancel leaves records intact.                                                                                                                                   |
| REQ-AW-004  | Signup recovery                    | Workspace lists saved logins whose signup outcome is not verified, or whose email confirmation remains pending. Resume a still-valid original signup tab when available and scoped to the site; otherwise open the saved site URL or its HTTPS root. Related messages remain accessible.                           |
| REQ-AW-005  | Local message facts                | Message details displays detected receipt totals, order/invoice numbers, delivery dates, events/appointments and renewal/billing dates. Each shows source text and permits corrections or reset. Ordinary message search still searches the message content; there is no separate structured-fact search operator. |
| REQ-AW-006  | Portable encrypted account archive | Workspace exports one site's saved logins, linked base identities, related locally stored messages, attachment metadata/raw MIME when already available, and private notes. It can open an archive and display its index, notes, messages and credential-copy controls.                                            |
| REQ-AW-007  | Explicit account workflows         | Automation → Account workflows creates named step sequences. The command palette lists the workflow manager and finds named workflows by their name/domain. Selecting one opens its run review; no step executes until the user activates its button.                                                              |

All entrypoints use shared components: popup, side panel and full app do not maintain separate feature implementations. These additions introduce dialogs and sections, not a new top-level navigation destination.

The Sites header also offers **Open account archive** even when there are no site rows. This opens the same component in reader-only mode: no live-account health/change/notes/export controls. It allows reading a portable archive after normal extension setup without recreating the original saved account records. The browser acceptance clears live logins, identities, site memory and notes before reopening the exported file through this entry point.

## UI and component ownership

| Component                          | Contract and consumers                                                                                                                                                                                                                                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CMP-AW-01 `AccountWorkspaceDialog` | Domain, current login/address lists, close callback and open-inbox callback. Shared modal with health, email changes, recovery, notes and archive sections. Vault-locked mode hides its account contents. Failed loads offer retry; action failures log and show a localized toast. Unsaved notes require discard confirmation. |
| CMP-AW-02 `AddressDependencies`    | Address-ID array and optional readiness callback. Loads active/overflow addresses, login/identity/site/rule metadata and stored/archived mail. Loading disables deletion; failure leaves retry/cancel available. It never deletes or changes a dependency.                                                                      |
| CMP-AW-03 `MessageFacts`           | Message and fallback inbox. Adds no empty card when no fact/correction exists. Editor uses labeled inputs, Cancel/Reset/Save and the standard modal footer. Maximum corrected value length is 200 characters.                                                                                                                   |
| CMP-AW-04 `AccountWorkflows`       | Optional initial workflow ID from the palette. Lists Run/Edit/Delete actions, an editor and a separate run modal. Each next-step button invokes exactly one step. Delete requires confirmation. Closing ends the current in-memory run.                                                                                         |
| CMP-AW-05 Shared integration       | `ConfirmDialog` lazy-loads the dependency report; Sites lazy-loads the workspace; Automation lazy-loads its workflow manager. The existing command palette and related-message dialog retain their shared behavior.                                                                                                             |

Use existing modal, dropdown, checkbox, button, button-group, badge, field and typography primitives. Dropdowns inside these dialogs use `PORTAL_Z.dialogMenu`; they must not open behind their modal. Layout uses `dialog-form`/`dialog-section`/`dialog-field`, standard body scrolling and responsive button fitting. Archive records initially render 20 per collection and Show more increases that limit by 20.

The exact added copy in all eight languages is supplied in [the locale overlay](../02-interface/copy/account-workspace-locales.json). Merge each language's `accountWorkspace` section into that language's earlier dictionary. Existing labels are reused from their original namespaces. Copy is routed through translations, including accessibility labels.

## Email-change state machine and persistence

| Current state       | Action                    | Preconditions                                                                                                                                  | Result                                                                                                                                                          |
| ------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| None                | Prepare                   | Vault unlocked; exact saved login ID exists; replacement address is live and differs from current email; no other prepared task for this login | Append `prepared` task. Login/password remain unchanged.                                                                                                        |
| Prepared            | Cancel                    | Task still prepared; vault unlocked                                                                                                            | Mark task `cancelled`; do not modify login.                                                                                                                     |
| Prepared            | Confirm after attestation | Reread exact login/domain/old email and replacement ID/email; replacement still live; vault unlocked                                           | Atomically write updated `loginInfo` and confirmed task in one multi-key storage write. Preserve raw encrypted password and all unrelated login fields/records. |
| Confirmed/cancelled | Confirm again             | Fails state validation                                                                                                                         | Reject visibly; no second change.                                                                                                                               |

Successful confirmation updates `email`, `addressId`, `previousEmails`, `emailVerificationStatus='confirmed'` and `emailVerifiedAt`. Confirmation is a **user attestation**, not independent evidence from a website API. It does not set signup-created evidence or modify a website account. `previousEmails` is deduplicated and retains the newest 20 values so historical related mail remains discoverable. A site's shared memory is not globally rewritten because several different accounts may use that site.

`accountWorkspace_v1` contains `{version:1, changes:[], workflows:[], notes:{}}`. Changes retain task ID, login ID, normalized domain, old/new email, target address ID, status and update time. Limits: 100 changes, 25 workflows, 100 domain notes. At the change limit, creation may remove a completed task but never evicts a pending one. Normalization rejects invalid shapes, bounds strings, removes duplicate IDs and discards unknown properties. Oversized externally supplied collections are bounded when normalized; normal runtime creation rejects capacity overflow.

Metadata mutation acquires `vault_rekey_lock` then `account_workspace_lock`. Note encryption happens inside that boundary. Confirmation acquires vault → login-info → workspace locks and rereads storage before the atomic write. Notes are `_enc_:`-marked device-key ciphertext, with a 2,000-character plaintext limit. Saving checks the opening ciphertext so another editor's changes are not silently overwritten. A clean note editor reloads after its ciphertext changes; a dirty editor must resolve the conflict.

## Dependency semantics

Dependencies include current/historical login emails, matching address IDs, identities that prefer the address, matching site-memory entries, prepared email changes and pending signup/confirmation records. Mailbox rules are included when globally applicable or their recipient allowlist names the inbox/domain. Site rules are matched to the recorded site set using existing domain-scope rules. A listed rule is potentially applicable, not proof it has matched a particular message.

The report combines active and archived mail, excluding local deletion tombstones and deduplicating within the inbox by message ID. It counts messages, starred messages and known attachment entries, and names recorded account/site/identity/rule dependencies. Storage changes refresh the report. Mailbox aliases used outside the extension, server-only mail never fetched and website accounts never recorded cannot be discovered.

## Health and signup evidence

Health reuses `auditLoginHealth`: expired/deleted mailbox costs 40 score points, cross-domain password reuse 25, and age over 180 days 15; the score floor is zero. The workspace displays issue messages rather than advertising a security certification. Its shared clock refreshes expiry/age and replacement eligibility while open. Archived, fetch-failed, missing-inbox and confirmation-pending indicators are additional local observations. “No known issues” is scoped to available local records.

Recovery preserves existing `pending_submit`, `submitted`, `verified`, `undetected`, `failed` and separate email-verification states. A filled form or saved password is never relabeled as a created account. Original tab reuse requires an unexpired attempt for the exact credential ID and a current URL within the domain scope. Missing/closed/unrelated tabs fall back to opening the site. Specific past CAPTCHA/username-rejection reasons are not stored by this recovery section; it does not claim to reconstruct them. Existing on-page challenge/rejection handling still applies after resuming.

## Local message intelligence

`extractMessageFacts` examines at most the first 100,000 text characters, line by line, and keeps the first explicit match per field. Label patterns cover English and examples in the seven other supported languages. Amounts retain decimal/grouping/currency text; order IDs retain letters/digits and `._/-`; delivery/event/renewal dates remain sender wording, without timezone inference, scheduling or currency conversion. This is heuristic detection, not guaranteed classification.

`localMessageText` prefers plain text. Otherwise it sanitizes HTML with images/style blocks disabled before parsing text, preserves block boundaries and never injects raw email HTML into the feature's UI. Facts and archive previews render inert text. No AI endpoint or external extraction service is contacted.

Corrections use `messageFacts_v1`, keyed by JSON `[normalized inbox, message ID]`; identical provider IDs in different inboxes cannot collide. Each entry has `values` and `updatedAt`; fields are total/order/delivery/event/renewal. An empty corrected value hides that field; Reset removes only this message's correction. Keep at most 200 newest correction records. Writes serialize under `message_facts_lock` and compare the opening correction snapshot to reject stale edits.

Corrections do not rewrite the original email, OTP, coupon, reminder, unsubscribe or link classification. Source evidence remains visible beside a corrected value. Original message-body search continues to work; correction-only text is not separately indexed.

## Portable archive format and boundaries

Envelope: `format='1click-account-archive'`, `version=1`, `encrypted=true`, current bounded Argon2id profile, fresh 16-byte hexadecimal salt and AES-GCM ciphertext. Password length is 12–65,536 characters for export. Reuse the existing versioned Argon2id derivation and AES-GCM implementation; do not invent a second KDF profile. The archive never wraps or contains the installation's master key.

Exact cryptographic representation: Argon2id format version 1, Argon2 version 19, memory 19,456 KiB, two iterations, parallelism one and 32-byte derived key imported as AES-GCM-256. Encode UTF-8 JSON, generate a fresh 12-byte IV and retain Web Crypto's default 128-bit authentication tag. `ciphertext` is base64 of the IV followed by the encrypted bytes including that tag; it is not the generic backup format's `ivHex:dataHex` string.

Payload: same format/version, normalized domain, ISO export time, `logins`, `identities`, `messages`, `note` and a count index. Build only exact-domain logins. Decrypt their saved password and available TOTP secret, include linked base identity fields, and associate mail by the existing sender/sign-in-link site rule within current/historical inboxes. A subject mentioning a site is insufficient. Unknown login/identity/message fields and attachment download URLs are excluded by explicit projection. Provider tokens, AI/WebDAV credentials and global vault material are excluded.

Base identity projection includes ID/name/first/last/username, password preference/custom password, phone/PIN, preferred email, gender, date of birth, country/city/state/street, default flag and creation time. It does not export profile pictures, other-site domain overrides or edit history. Attachment names/types/part numbers are retained; bytes are included only when already retained in raw MIME. It does not read the Downloads folder or fetch remote files. The payload retains full saved message bodies/raw source; the viewer displays safe text.

Reject plaintext payloads over 20 MiB and input files over 60 MiB before decryption. Validate envelope/profile and decrypted collection shapes, reject mismatched login domains and invalid required fields, discard unknown properties, and recompute index counts instead of trusting the imported index. Wrong passwords/unsupported profiles/malformed files fail visibly. The viewer is read-only and never imports archived credentials into the live vault. It rechecks vault state before displaying decrypted data; locking clears the opened archive/password fields.

The export success notice means download started. Browser save completion/disk durability is not inferred from that notice.

## Workflow protocol

Workflow record: ID, name (80 characters maximum), domain/HTTPS URL, identity ID, provider ID, ordered unique steps, update time. Canonical order: `open_site` → `select_identity` → `prepare_inbox` → `review_autofill`. Users may omit steps; reviewing requires opening a site, and selecting an identity requires an ID. Only these four named operations exist; there is no arbitrary script, HTTP request, loop or automatic timer execution.

1. Open a validated HTTPS site in a background tab, preserving a real toolbar popup for subsequent preparation. Reject credentials embedded in URLs, wildcard hosts and unrelated domain scopes. If the workflow includes form review, request optional access to this HTTPS hostname directly from the step's user gesture, before storage awaits. Denial stops the step without opening/injecting/filling. An open-only workflow does not request access.
2. Select a currently existing identity through the existing identity lock/storage key.
3. Create an inbox through the existing background `createAddress` protocol, using the selected/current provider and existing site routing. Retry reuses this run's live inbox instead of creating another; unavailable/expired run inboxes fail.
4. Request the same optional host access again if needed (for example after revocation), revalidate the remembered tab's current HTTPS domain, and ping the top-frame content runtime. If missing, inject the existing bundled `content-runtime.js` through `scripting.executeScript` after the permission/scope checks. Shared output filenames live in `content-script-files.ts`. Dispatch `reviewSignup` **before** activating the website, because activation can destroy a real toolbar popup. Target the top document (`frameId:0`). The page always opens the autofill review even if ordinary preview preference is disabled. Cancel/unavailable preview fills nothing; confirmation applies the reviewed mailbox. Signup tracking observes subsequent user actions, but this workflow does not auto-submit, start automatic continuation/OTP watchers or silently replace the reviewed mailbox after a conflict.

The content receiver requires the same extension ID, the `reviewSignup` allowlist member, requested-domain scope, enabled form scanning, blocklist/challenge checks and a detected form. Existing normal autofill/iframe mechanisms remain in place. This new workflow review is explicitly top-document scoped; embedded-only signup forms use the existing on-page controls. Redirecting to an unrelated identity provider fails the workflow review rather than transferring credentials silently.

Run state (step index/tab ID/new inbox) is in memory. Closing the run or closing/reloading its extension context ends that run. A dispatched page review may remain available after a toolbar popup closes; a full app/side-panel run can await its response. No step completion is proof of signup or email confirmation.

The host-access request is needed for URL inspection and runtime injection on newly opened sites; opening a tab alone does not grant those privileges. See [Chrome tabs permissions](https://developer.chrome.com/docs/extensions/reference/api/tabs), [Mozilla permissions.request](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/permissions/request), and [Safari extension permissions](https://developer.apple.com/documentation/safariservices/managing-safari-web-extension-permissions). The workflow requests one chosen HTTPS hostname using existing optional host permissions. Platform-owned interactive grant prompts were not independently exercised on every native browser; unit tests verify synchronous gesture dispatch, exact scope, denial and missing-runtime injection, while preview adapters model grants.

## Backup and key lifecycle

The Saved Logins backup category includes `accountWorkspace_v1`; Addresses includes `messageFacts_v1`. Notes participate in secret detection, exclude-secrets removal, foreign-key inspection/re-encryption, key-fingerprint blocking and every master-key rotation/rollback store read. Note-only backups require the existing wrapped-key mechanism. The portable site archive remains a separate format and never reuses this installation-wide wrapped key.

Cancelling a pending vault re-key now takes `vault_rekey_lock` before reading the rollback stash and migrating stores. It cannot race the new note writer's encryption/write critical section.

Import normalizes incoming metadata, preserves local workspace records on merge and rejects capacity overflow rather than evicting a local workflow/pending task. Commit rereads current workspace/facts inside their locks. Existing import rule/schedule locks remain nested for rules; the new metadata commit additionally serializes with vault rotation. Existing replace-import undo retains its established address/mail scope; it does not become a general undo of every imported metadata category.

## Evidence, tests and remaining limits

Source owners: `src/features/accounts/{account-workspace,account-workflow-runner,account-archive,message-facts}.ts`, `src/features/accounts/workflow-launch.ts`, `src/ui/blocks/accounts/*.svelte`, Sites/Address/Mail/Automation views, shared ConfirmDialog/CommandPalette/AppShell, content runtime/autofill/message guard, crypto/vault storage and backup-actions. The exact `reviewSignup` message is declared in `src/utils/types.ts` and registered in the message-type audit's content receiver map.

Unit acceptance resides in `tests/unit/features/accounts/*.test.ts`, augmented related-message and ciphertext-rotation tests. It covers bounds, invalid shapes, stale edits, atomic email confirmation, immutable passwords, locked vaults, scoped URLs, historical-mail identity, correction/reset semantics, real Argon2id/AES-GCM round trips, wrong passwords, excluded fields, note-only backup and different-device-key re-encryption.

Browser acceptance: `tests/e2e/account-workspace.e2e.ts` and the `account workflow review` case in `autofill.e2e.ts`. They exercise user confirmation, dependency review/cancel, corrected source evidence/reset, keyboard workflow creation/run/palette discovery, real archive download/reopen, and mandatory content review/cancel/fill without submission. Each scenario is shared by the native Chromium lane and the three production-build engine previews. Preview adapters simulate extension APIs; they do not prove installed Firefox/Safari behavior or real provider uptime. Test-only Chromium profiles use short UUID paths to avoid Windows LevelDB/MAX_PATH failures; they remain isolated from personal profiles and are removed after browser close.

The native fixture opens the extension HTML documents in browser tabs at popup/side-panel dimensions. Real toolbar-popup teardown and native side-panel containers are not certified by that fixture. The source sends page review before activating a tab specifically to preserve the handoff when a real toolbar popup closes.

The new HTML-facts browser case captures attempted requests to controlled image, CSS `image-set` and legacy `background` URLs with images disabled. Its assertion covers those fixture payloads, not every conceivable tracking mechanism. It also verifies that HTML block boundaries keep receipt labels separate.

Shared focus correction: `focusTrap.ts` retains requested delayed initial focus for untouched dialogs, but records focus already claimed inside the dialog and does not take it back. A parent whose control launched a nested modal cannot later steal that modal's focus through its older timer. Cleanup removes the listener and cancels the timer. Four unit assertions cover untouched, already-focused, nested and cleaned-up cases. Automation's page-level rule shortcuts also yield while any modal is open, including these workflow dialogs.

External account changes, CAPTCHA solving, real provider delivery, embedded-only workflow forms, crash-resumable workflow state, correction-aware structured search, arbitrary receipt languages/layouts and retrieval of remote attachment bytes are not claimed as implemented. No blind reconstruction was run for this addition.

## Verification receipt — 2026-10-22

These results apply to the implementation addition described above, including the final optional-host-access request, missing-runtime injection and busy-input guards. They are execution results, not a claim that every possible website or native browser container has been certified.

| Check                              | Observed result                                                                                                                                                                                                   |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck                          | Svelte: zero errors and zero warnings; TypeScript-only check passed.                                                                                                                                              |
| Formatting and static check        | Scoped source formatting required no further fixes; the retained coverage JSON was formatted after copying. Final repository Biome check passed across 1,136 files.                                               |
| Complete isolated test suite       | 3,613 passed, zero failed, 19,884 assertions across 331 files.                                                                                                                                                    |
| Audit                              | 28/28 gates passed. Remote branch-protection verification was explicitly skipped because no repository remote was configured; it was not remotely verified. Existing ratchet baselines remain baselines.          |
| Production builds                  | Chrome MV3, Firefox MV3 and Safari MV3 succeeded; all three outputs passed the source-freshness check. Each output reports approximately 3.98 MB. The existing chunk-size warning above 500 kB remains visible.   |
| Loaded Chromium extension          | All six targeted scenarios passed with isolated demo storage and a temporary profile.                                                                                                                             |
| Production-build engine previews   | The identical six scenarios passed in each of Chromium, Firefox and WebKit: 18/18. Extension APIs are simulated in this lane.                                                                                     |
| Locale documentation               | All 44 added keys and their values match the implementation in all eight locale overlays.                                                                                                                         |
| Documentation and change integrity | Added document file targets resolve; Git whitespace check passed. No staging, commit, branch change or destructive restore was performed. Package manifest, dependency lock and WXT configuration were unchanged. |

### Acceptance scenarios

| Acceptance ID | Requirement                        | Executed behavior                                                                                                                                                                                                  |
| ------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-AW-001     | REQ-AW-001, REQ-AW-002, REQ-AW-004 | Show account health/pending confirmation/recovery; preparing an email change preserves the original; explicit attestation and confirmation update only the selected login and retain historical email association. |
| AC-AW-002     | REQ-AW-005                         | Read receipt facts from safe HTML-derived text, preserve line boundaries, intercept the controlled tracking URLs, edit by keyboard, retain the correction and reset to original source evidence.                   |
| AC-AW-003     | REQ-AW-007                         | Create a workflow by keyboard, run only its explicitly selected identity step and find/reopen it through the command palette.                                                                                      |
| AC-AW-004     | REQ-AW-006                         | Save encrypted notes; download a real password-encrypted archive; remove the original live account records from isolated test storage; reopen the file through the standalone reader and inspect its contents.     |
| AC-AW-005     | REQ-AW-003                         | Open address dependencies in details and deletion confirmation; cancel without deleting either seeded inbox.                                                                                                       |
| AC-AW-006     | REQ-AW-007                         | Require the page autofill review even when ordinary preview is disabled; cancellation leaves the form untouched; approval fills fields without submitting the form.                                                |

Each acceptance row ran in the loaded Chromium extension and all three engine previews. Unit tests separately verify exact-host permission scope, synchronous request dispatch from the step gesture, denial without opening a tab, and injection when the runtime is missing. The native interactive host-permission prompt itself remains outside the browser assertions.

### Retained visual evidence

The current workflow dialog has one title and an Add action, and the standalone archive reader has one title. In the account workspace, the notes section has one visible heading and a separate screen-reader label for its text field. The older screenshots below predate this heading cleanup.

Screenshots below were captured from the final loaded-extension run and visually inspected. They use isolated demo data, the current light theme and the stated fixture viewports; they do not certify every theme, RTL layout, real toolbar popup or native side-panel container.

| Surface                                 | Screenshot                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------- |
| Account email-change review             | [360 × 640](../05-traceability/evidence/account-workspace/account-email-change.png)       |
| Address deletion dependency review      | [360 × 640](../05-traceability/evidence/account-workspace/address-dependencies.png)       |
| Corrected receipt facts and source text | [360 × 640](../05-traceability/evidence/account-workspace/message-facts.png)              |
| Standalone encrypted archive reader     | [420 × 820](../05-traceability/evidence/account-workspace/account-archive.png)            |
| Explicit workflow-step review           | [420 × 820](../05-traceability/evidence/account-workspace/account-workflow.png)           |
| Mandatory host-page autofill preview    | [1280 × 1000](../05-traceability/evidence/account-workspace/workflow-autofill-review.png) |

The [machine-readable engine-preview coverage receipt](../05-traceability/evidence/account-workspace/engine-preview-coverage.json) records the three preview projects and their individual outcomes, with `nativeExtensionCoverage: false` to prevent confusing engine previews with installed Firefox or Safari verification.
