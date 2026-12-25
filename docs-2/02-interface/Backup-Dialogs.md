# Backup dialog state and interaction contracts

FEAT-014–016. Source-confirmed UI behavior, supplementing [backup formats/import algorithms](../01-product/Backup-and-Detection.md). Evidence: complete `src/ui/blocks/dialogs/ImportBackupDialog.svelte` and `ExportBackupDialog.svelte`. Layout defaults belong to [Design System](Design-System.md) and [component inventory](../05-traceability/Component-Inventory.md). A preview is not authorization or a persisted import.

## IMPORT-UI-001 — Open, ingest and unlock

Small ModalDialog, activity dialog:import, subtitle, bodyScroll=false. Three-segment File→Choose→Confirm indicator above an independently scrolling body; shell owns footer inset. Reopen resets step1, all seven categories selected, includeEmails=true, expiredMode=all, conflictPolicy=replace, no payload/errors/recovery queue, processing/done false, file-input empty. Reset **omits clipboard fallback open/text state**.

Step1 offers focusable drop target (click/Enter/Space opens picker), Choose file, Open full page, Paste clipboard. Accept includes JSON/JSONC/TXT/plain/wildcard. First file only; file.size over MAX_BACKUP_IMPORT_BYTES rejected before reading. Try File.text then FileReader; log reader errors and render keyed message. Empty input reports empty backup. Drop fallback is files[0]→first file-kind item→text/plain/text. Oversized text rejected by character count before parser's byte validation. Reset selected file-input value to allow reselection.

loadFromText clears prior payload/inspection/preview/password request and records filename. Plain inspection selects exactly present categories; none returns step1 error, otherwise automatically step2+preview. Encrypted remains step1 with password/unlock. Resolve envelope; if exporting wrapped master key exists, reencrypt secrets under local key, recording result/undecryptable count before inspection. Wrong password/corruption shows localized decryption error. Unlock handler has no processing guard/busy disable.

Clipboard read denial opens another small ModalDialog with textarea, Cancel/Continue and same activity key. Cancel clears text; Continue trims/parses or reports empty. Full-page action writes openImportBackup/openImportAt to session then local fallback, opens app.html via tabs.create then window.open fallback, and closes current dialog. Both state-write failures are ignored; window.open result not verified.

## IMPORT-UI-002 — Choose and confirm

Choose shows version/export date in app locale/bytes/secrets-excluded; address/expiry summary; Select all/Clear; present-category checkbox cards/counts; merge/replace radios (default replace). Selected addresses reveal include-mail and expiry skip/renewableOnly/all (default all), with warnings. Changes request dry run; failure logs and can retain prior preview. No generation token rejects stale preview completions.

Preview includes identity/address additions/skips, policy, blocked/dropped secrets. canImport requires payload, selected present category, !processing and !parseError; it does **not** require dryRun or !secretsImportBlocked. Final engine decides rejection. Continue enters step3 then refreshes asynchronously. Confirmation renders only if dryRun exists, with category/policy/address/identity summary and replace/secrets warnings. Back preserves current file/options.

Footer: step1 Cancel/Continue (Continue disabled without payload or needing password); step2 Back/Continue; step3 Back/Import. Commit disables main actions; title close and dismissal refuse while processing. Indeterminate progress only processing&&!done. Footer action tier S,40px, authored8px gap before fit. Not every auxiliary option/radio binds the same disable predicate: reproduce catalogued individual states.

## IMPORT-UI-003 — Commit and reauthentication

Commit clears error, sets processing, calls importBackup with categories, includeEmails only if addresses selected, expiry mode and policy. Success sets done, calls onSuccess(summary,result). Summary includes imported addresses/skipped expiry/identities/logins, fingerprint mismatch, dropped secrets, reencrypted and undecryptable notes. If dropped-secret addresses exist retain a recovery queue; otherwise call onClose after1800ms. Failure clears processing, logs, renders role=alert and calls onError. Success leaves processing=true.

Recovery queue fields id/address/provider/status(pending/working/done/failed)/error. Pending per-row action sends reauthenticateAddress; success marks done and reloads, failure marks failed with translated tooltip. Failed row has no individual retry; Reauthenticate all selects pending+failed IDs and sends reauthenticateAddresses, maps outcomes by ID, reloads once. Missing outcome leaves prior state. Batch has no working/busy flag before await, allowing repeat activation. All done shows completion. Explicit recovery Close calls onClose directly despite processing=true. Successful reauthentication is not proof of received mail. Close timer is not retained/cancelled by owner and may fire after close/reopen.

## EXPORT-UI-001 — Selection, secrets and destination

Hand-rolled body-portaled role=dialog with focus/scroll lifecycle, activity dialog:export, small max width and90vh max height. Bottom-sheet preference changes alignment/full-width/top corners/region borders; desktop uses dialog-layout/block-padding. Icon/title/subtitle/idle close, scrolling body, sticky Cancel/Export. Backdrop/Escape/close dismiss only idle. Opening resets all categories selected, excludeSecrets/usePassword false, blank passwords/error, destination download, processing/done false. Load lock/local counts/WebDAV asynchronously; missing URL forces download. Cleanup removes key/lifecycle and guards initial async assignments.

Order: choose title, Select all/Clear, seven category cards/counts, preview, Exclude secrets, device-key warning, locked warning, password checkbox, destination radios if configured URL, password+confirmation/error if enabled. Preview errors log/retain previous; concurrent requests have no generation guard. Warning predicate !excludeSecrets&&(identities||savedLogins) is distinct from all provider secrets. Locked identity/login export with included secrets is blocked at UI; final core validation still applies.

canExport=nonempty selection&&!processing. On action validate password minimum MIN_BACKUP_PASSWORD_LENGTH and exact confirmation, without trimming. Invalid stays open. Checkboxes disable while processing; not every auxiliary radio/action has that binding.

## EXPORT-UI-002 — Outcome

Download calls exportBackup(categories,excludeSecrets,optional password). WebDAV builds config then uploadExportToWebDAV; full selection uses WEBDAV_BACKUP_FILENAME, partial `1click-partial-<local-date>.json`. Success sets done/calls destination-specific onSuccess. Plain download shows password-protection note; WebDAV does not. Schedule close1600ms; done body replaces controls/footer and hides close; processing remains true until reopen. This does not prove final disk completion or server encryption-at-rest.

Failure logs, clears processing and calls onError(localized); no general persistent error region is owned here, so parent feedback matters. Success close timer is not cancelled by this owner. Note is informational, not an automatic second encrypted export.

## EXPORT-WIZARD-001 — Mail format chooser and progress

ExportWizardDialog is a distinct small ModalDialog, activity dialog:export. Subtitle uses supplied account address or generic export wording. On open reset format=json, processing/done/error/cancelled false, progress0. Exposed choice cards are JSON, EML, MBOX; the type also admits bitwarden-csv/identities-csv but this markup offers neither. Card uses border-selected contract and check mark. Idle footer Cancel/Export; error Close/Retry; done Done. Processing keeps close available and an internal Cancel.

Start calls onExecuteExport(format), while **synthetic** progress begins10and adds15each100ms when prior value<90. Actual sequence can reach100(85+15) before promise resolves, contrary to the90%-cap comment. Fulfillment sets100then waits200ms before done; failure resets, logs/toasts and shows error. Cancel stops interval/processing and sets a shared cancelled flag; it does not abort underlying download/work. Close during processing first cancels then closes. Destroy/closed effect clears interval, but not fulfillment's200ms timer. Starting a new export clears the shared cancelled flag, so old work settling after a retry is not separated by a generation ID. Preserve these current limitations rather than label the bar measured file progress.

## MAIL-EXPORT-001 — Dispatch and file contracts

Evidence: `src/features/address/inbox-export.ts`; `AppLayout.svelte`: exportAddressEmails/handleExecuteExport. Selecting addresses requests checkEmailsBulk once, gathers messages from successful outcomes in returned order, and opens wizard using the **first selected address** as account metadata for all collected messages. If results nonempty and all failed, show error; empty results do not trigger that check and can open an empty export. Partial failures are not individually surfaced here. This can make synthesized To/Delivered-To metadata reflect the first inbox in multi-inbox exports; raw_source path retains its own headers.

Base download name: address local part or emails, non-ASCII-alphanumeric/nonspace replaced by underscore, whitespace collapsed/trimmed, then `-emails`. JSON is pretty two-space `{address,provider,messages,attachments}`; messages are supplied full records. Attachment manifest flattens messageId/subject/from/receivedAt/filename/mimeType/partNumber?/downloadUrl(null fallback). This is not the versioned full-app backup envelope. EML zero messages emits an English technical note; one emits RFC822; multiple uses ZIP. MBOX MIME application/mbox; JSON application/json; single EML message/rfc822. Blob anchor download; URL revoked after60seconds, not immediate. Unknown format falls through with empty plain-text content/base filename; UI only offers known formats.

EML prefers raw_source verbatim, adding terminal LF if absent. Otherwise synthesize Return-Path, Delivered-To, From, To, Subject, UTC Date, Message-ID, MIME-Version. Header values strip CR/LF/quotes/backslash to underscores. Sender from→from_name→unknown@example.com; subject defaults No Subject; body_plain→body→No content. If body_html truthy prefer HTML, declare text/html, otherwise text/plain, UTF-8/8bit. With attachments use multipart/mixed and generated boundary, body first, then metadata-only parts naming filename/MIME type with an explanatory text payload. Attachment file bytes are **not** retrieved or embedded by synthesis.

MBOX wraps each EML with `From <sender> <UTC date>` line, replaces exact line-leading `From ` with `>From `, joins blocks with one LF. It does not additionally escape lines already beginning `>From `. ZIP dynamically loads fflate; `zipSync({files})` creates files directory containing numbered `001_<sanitized full address>_<sanitized subject max50>.eml`. Download ends `_emails.zip`. ZIP failure logs and emits `_emails.txt` with archive header and ===FILE/END=== delimiters; it is a text fallback, not a valid replacement ZIP. Raw MIME may contain remote resources; exported content is not the sanitized reader DOM.

## Acceptance

| ID                 | Setup/action                                                   | Expected                                                                           |
| ------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| AC-BK-UI-001       | Oversized file vs text                                         | Reject before read/parser as specified; no import                                  |
| AC-BK-UI-002       | Deny clipboard; manual paste                                   | Nested textarea uses same parser                                                   |
| AC-BK-UI-003       | Plain backup with two categories                               | Exactly present choices; replace/all/include-mail defaults                         |
| AC-BK-UI-004       | Cross-device encrypted backup                                  | Unlock/reencrypt before choices; preserve warning counts                           |
| AC-BK-UI-005       | Import with dropped session secrets                            | Queue stays; failed items batch-retry; Close reachable                             |
| AC-BK-UI-006       | Locked identity/login secret export                            | Block until unlock/exclusion                                                       |
| AC-BK-UI-007       | Partial WebDAV export                                          | Date-stamped partial filename                                                      |
| AC-BK-UI-008       | Plain download succeeds                                        | Note,1600ms close; no disk-save proof                                              |
| AC-BK-UI-009       | Preview/commit fails                                           | Preview log vs import alert/export parent feedback; no invented rollback           |
| AC-BK-UI-010       | Never-settling wizard export                                   | Cancel remains reachable; visual progress is synthetic and can reach100            |
| AC-MAIL-EXPORT-001 | Single raw_source vs synthesized HTML with attachment metadata | Original source retained / correct content type and metadata-only multipart        |
| AC-MAIL-EXPORT-002 | Multiple EMLs and forced ZIP failure                           | files directory ZIP / explicit text fallback,60second URL lifetime                 |
| AC-MAIL-EXPORT-003 | Mixed-inbox bulk export                                        | Successful messages gathered; first selected account supplies synthesized metadata |

These checks have not been executed by this documentation task.
