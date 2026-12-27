# Master password and rotation dialog

FEAT-033; source **IMPLEMENTED**, limitations explicitly retained. Evidence: complete `src/ui/blocks/dialogs/MasterPasswordModal.svelte`, SettingsView handlers, [vault/security implementation](../03-architecture/Security-Specification.md). This is a hand-rolled modal, not ModalDialog.

## VAULT-UI-001 — Shell and modes

Body portal at dialog layer; scrim/blur, centered desktop or bottom-aligned sheet according to presentation preference, small desktop/full sheet width,90dvh maximum, independently scrollable surface. dialog-padding/content-stack, shield40px disc/24px icon, title/description and close icon. role=dialog, aria-modal=true, labeled/described by title/description, activity dialog:masterPassword. beginDialogLifecycle uses lockBodyScroll=false, attaches after tick and cleans up listener/focus lifecycle on close. Escape/backdrop/Cancel/close invoke onClose.

Modes: setup new password/confirmation; change current+new+confirmation; switch biometric→password new+confirmation; rotate current only for password vault, no typed field for biometric vault. Preflight panel in rotate reports migratable count with checked/locked distinction and undecryptable warning. Phase form initially; verify phase shows password field except biometric rotate, whose verify invokes platform prompt. Titles/descriptions/buttons vary with mode/phase and exact locale keys.

## VAULT-UI-002 — Submit and confirmation

No native form submit is installed; footer primary button invokes handleSubmit. Current required for change/password rotation. Nonrotation requires password length≥12 and exact confirmation; no trimming. The shared protection-password minimum is enforced by vault setup/rekey too; existing shorter-password vaults can still unlock and rotate without changing the password. Error stays inline. onSave payload has currentPassword only for change/password rotation; newPassword passed otherwise (empty for rotation). False change/switch/rotate shows failure and stays form; true moves verify and clears current/new/confirmation. Setup clears new/confirmation and closes **even if onSave returned false**, leaving parent feedback responsible.

Verify passes typed password or empty string for biometric rotation. Result wrong/locked-out keeps verify with localized inline error; ok clears verifyPassword and closes. Parent Settings verifies fresh-lock unlock before final success and rolls back prepared nonsetup changes on unverified close. API details are in Security, not inferred from UI success alone.

## VAULT-UI-003 — Lifecycle limitations

Component state phase/passwords/error is initialized once; **there is no open-transition reset effect**. SettingsView keeps the component mounted and changes isOpen. Reopening after verification can therefore retain verify phase; cancellation can retain typed fields/error. Mode change does not independently reset phase. This is PARTIALLY IMPLEMENTED lifecycle behavior, not a clean-new-session promise.

No busy flag disables primary/close during awaited save/verify, and no local catch handles a thrown callback. Multiple activation or closing while work runs is possible. Lock/rollback helpers provide their own serialization; they do not establish UI sequencing without separate evidence. Input reveal controls exist on current/new/verify but not confirmation. Labels still use explicitly authored12px style despite shared dialog heading/density.

## Acceptance

| ID              | Preconditions / steps                           | Expected current implementation                           |
| --------------- | ----------------------------------------------- | --------------------------------------------------------- |
| AC-VAULT-UI-001 | Change missing current / new<12 / mismatch      | Local field error; onSave not called                      |
| AC-VAULT-UI-002 | Change succeeds then verify wrong/locked-out/ok | Verify retained with error / final close only ok          |
| AC-VAULT-UI-003 | Setup onSave=false                              | Still closes; parent feedback required                    |
| AC-VAULT-UI-004 | Close/reopen same mounted instance              | No automatic state reset; preserve documented limitation  |
| AC-VAULT-UI-005 | Biometric rotation                              | No typed password; onVerify('') drives platform assertion |

Source-derived checks only; no biometric/platform or visual execution performed here.
