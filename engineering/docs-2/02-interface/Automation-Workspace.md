# Automation rule editors, preview and keyboard behavior

Scope SCR-013/014. **IMPLEMENTED** from complete `src/ui/views/AutomationView.svelte` and rule-validation helpers; runtime action/matching/scheduling contracts remain in [Mail Rules and Libraries](../01-product/Mail-Rules-and-Libraries.md). Exact visible copy, component properties and layout values are supplied in [locale tree](copy/en.json), [component inventory](../05-traceability/Component-Inventory.md) and [design declarations](Design-Tokens.json). Fresh UI execution remains unverified.

## AUTOMATION-UI-001 — Page state and list

Pill tabs Inbox rules/Site rules with full counts, one shared search and keyboard hint, scrolling ordered rules, contextual Add FAB. Store active tab/session, search/session(debounce250ms/flush on teardown), and independent collapsed flags/session. No durable cloud synchronization is established by these keys. Load errors for rules/auxiliary identities/providers are generally caught without a visible load-error state in this owner. Subscribe local mailbox rules/stats, site rules/identities/instances and label catalog to refresh relevant projections.

Search: mailbox match text, label, forward destination and sender/recipient allowlists; site domain, linked identity name, provider label. Case-insensitive substring. Rule rows show enabled Checkbox, Up/Down priority arrows using full-list boundary index, match/action summary, Edit/Duplicate/Delete. Mailbox rows additionally show matched count/last-match time, failed-action count and last succeeded action names. Focused row uses shared active fill. Collapse hides list, retains count/Clear all. Slide duration180ms cubicOut,0for reduced motion. Empty versus no matches are different states. Bottom96px reserved for FAB.

## AUTOMATION-UI-002 — Editor defaults and validation

Add Inbox resets sender field, blank contains/allowlists/label/forward, archive0, silence/copy false, default label color#6750a4. Contextual initialSender always repopulates contains. initialRecipient is granted once per browser session through mailboxRulesRecipientPrefilled; that visit's form resets retain the granted recipient. A later visit with marker does not prefill anew. If session storage fails, local fallback can prefill again on remount. This is not a permanent per-site recipient rule.

Inbox editor maxWidth=lg: field Dropdown, match text, recipient allowlist; sender allowlist, forward email; optional label color, label, archive days, silence and autocopy checkboxes; inline error; Preview; full-width Save/Add. Site maxWidth=sm: domain, Include subdomains(defaulttrue), optional identity/provider, archive days, error, preview website, Preview, Save/Add. Labels persist independently of placeholders. Close simply hides/clears editing target; no dirty-discard guard or blanket close-disabled-during-save rule is added by this owner.

Validation rules:

| Input        | Current contract                                                                                                                                                                                                                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Match        | Nonblank trimmed, original supplied length≤200; recognized field sender/senderOrRecipient/recipient/subject/body/anywhere                                                                                                                                                                                                                                   |
| Archive days | absent/null or integer0–365;0means no archive action                                                                                                                                                                                                                                                                                                        |
| Forward      | Shared email validator plus reject CR/LF/comma/semicolon                                                                                                                                                                                                                                                                                                    |
| Inbox action | At least one nonblank label, positive archive, silence, copy or forwarding                                                                                                                                                                                                                                                                                  |
| Site pattern | Trim/lowercase; optional leading *.; no whitespace/slash/@/colon/other wildcard/query/fragment/backslash; normalize URL hostname/trailing dot; dotted nonpublic-suffix with valid alphanumeric/hyphen labels                                                                                                                                                |
| Site action  | Existing identity/provider reference or positive archive; references must be in loaded choices                                                                                                                                                                                                                                                              |
| Allowlists   | Raw whitespace after @ or the specific single-space-before-@pattern rejected; multiple spaces before @ can evade that raw regex. Split comma/whitespace; reject URL/mailto prefix, multiple@, missing domain or missing dot. Dotted malformed domains/paths can pass; this structural check is not full RFC syntax validation. Exact layers in AUTOHELP-001 |

Save busy-guards duplicate invocation. New rules enabled; editing preserves existing enabled state(or false if record disappeared). Upsert helper validates/caps40. On success advance shared mutation revision, reset/reload/close and keyed toast. Known rule errors map domain/days/match/forward/limit; unrecognized errors use generic rule-save message. Inbox label catalog is registered/recolored after successful rule save; color write failure is nonfatal and does not revert rule. Duplicate opens copied draft with no ID; saving creates a new enabled rule rather than cloning original disabled state.

## AUTOMATION-UI-003 — Preview without mutation

Save helpers are not equivalent to editor validation: [Automation Rules and Deadlines](../03-architecture/Automation-Rules-and-Deadlines.md#autohelp-001--validation-belongs-to-different-layers) separates action/reference/allowlist UI checks from leaf upsert and raw repository save. A rejected post-save schedule callback can follow a committed rule list; later execution checks current owners, rather than providing multi-store rollback.

Preview signature includes current draft/targets/edit IDs/dialog mode. Any change clears result; an asynchronous result publishes only if signature still matches. Preview button disables while testing/saving. It reports possibilities, never executes label/copy/archive/forward.

Site preview validates concrete test host(no wildcard), substitutes edited draft at same priority or prepends new, then reports first enabled matching domain pattern. If another rule wins, show conflict. Inbox preview validates match shape, reads indexed active/archive bags(or legacy maps when index absent), matches draft against each message with its original/owning recipient, counts all matches and keeps at most5subject samples. For each sample determine first enabled winner including existing priority; show conflicting rule if draft would not win. It does not require every save-time action/allowlist rule to be valid before matching. Raw bags can contain overlapping copies, so this owner does not promise unique global message count. Errors log and populate keyed inline error. Preview output aria-live polite.

## AUTOMATION-UI-004 — Toggle, move, delete and undo

Enable first verifies action and site references. Reject restores checkbox checked state and toasts. Otherwise optimistic row flag, upsert→revision→reload; failure conditionally restores previous flag/logs/toasts. No per-rule pending lock is added here; underlying helper serialization differs from a UI disabled guard. Move calls canonical helper, marks revision/reloads; errors log/toast.

Single Delete and Clear all require destructive ConfirmDialog; obsolete target/empty collection dismisses pending confirmation reactively. Single delete loads/reloads then captures revision; Undo if current reinserts captured rule at original index clamped to latest length through save helper. Clear all snapshots collection, empties rules and(inbox only) clears match stats, reloads/marks revision and offers current-generation Undo. Undo restores rules, not cleared historical match statistics. Writes/schedule reconciliation remain helper-owned; partial failure logs/toasts and is not one transaction across every state key. Undo rejection checks superseded work before writing.

## AUTOMATION-UI-005 — Keyboard scope and actual limitation

Capture window keydown, ignore inputs/textarea/select/contenteditable, open rule/delete dialogs, Ctrl/Meta/Alt. Up/Down clamps among current filtered rows; E edit, D duplicate, Delete confirms only when a valid focused rule exists. Enter/Space on row focuses/marks active; it does not itself edit or toggle. Search typing is preserved.

Slash prevents default/stops propagation then queries [data-rule-search]. The current source has no rendered assignment of that attribute anywhere in src, so the view's slash path can do nothing while swallowing the global fallback. This is **PARTIALLY IMPLEMENTED shortcut behavior**, not a verified working focus action. Teardown removes capture listener/subscriptions and flushes pending search write.

## Acceptance

| ID             | Scenario / expected                               |
| -------------- | ------------------------------------------------- |
| AC-AUTO-UI-001 | First contextual recipient visit vs later remount | Session marker prevents a new recipient prefill when readable             |
| AC-AUTO-UI-002 | Disabled rule Duplicate then Save                 | New rule enabled, old unchanged                                           |
| AC-AUTO-UI-003 | Preview while typing further                      | Old result discarded; no rule action executed                             |
| AC-AUTO-UI-004 | Higher-priority enabled match                     | Preview names conflict rather than claiming draft winner                  |
| AC-AUTO-UI-005 | Enable invalid/missing-reference rule             | Checkbox restored, localized failure                                      |
| AC-AUTO-UI-006 | Clear inbox rules then current Undo               | Rules return; cleared match statistics do not                             |
| AC-AUTO-UI-007 | Rule deletion then another mutation then Undo     | Superseded, no stale restoration                                          |
| AC-AUTO-UI-008 | Slash outside typing                              | Current selector has no target; document limitation, not successful focus |

These are reconstruction cases, not executed test results.
