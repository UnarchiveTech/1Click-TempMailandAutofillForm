# Organize: mailbox tags, message labels and saved filters

Scope SCR-010–012, **IMPLEMENTED** from complete `src/ui/views/OrganizeView.svelte`. These three concepts have separate schemas and effects. Shared ModalDialog/Checkbox/ColorPicker/TagPill contracts and exact classes are supplied in [component inventory](../05-traceability/Component-Inventory.md), [control catalog](../05-traceability/UI-Control-Catalog.md) and [design tokens](Design-Tokens.json). No fresh visual sign-off is claimed.

## ORGANIZE-001 — Navigation, search and cards

Header: three pill tabs with counts/icons, contextual FloatingAction, tab hint and shared search. Parent initialTab or changed tabSignal can select a tab; report tab changes back to parent/sidebar/FAB. Preserve one query per tab. Tags search canonical/variant spelling and assigned addresses; labels search label name; filters search name, rendered summary and stored string/array values. Clear search refocuses input. Cards use auto-fill columns with minimum min(100%,280px), gap12px. Each tab owns vertical scroll and safe-bottom+16px spacer. Empty collection and no-query-match are separate states.

Tag tab count counts assigned distinct lowercase names; unused catalog-only tags can create cards without increasing that badge. Label badge counts distinct assigned strings; unused catalog-only definitions likewise are absent from its badge. Filter count is supplied saved-filter length. Do not interpret tab badge as every catalog card count.

## ORGANIZE-002 — Tag projection and cleanup

Merge address tags and mailboxTagCatalog into one lowercase-keyed group per concept. Address records retain legacy tag/tagColor mirror of tags[0]. Group canonical spelling is shared caseVariantTags winner; color is shared buildTagColors winner (most-used, first-seen ties), catalog fallback for unassigned tag. Sort by display tag localeCompare. Card has editable TagPill without embedded usage count, separate usage action, edit/delete, creation time when known. Usage action opens matching address list. Storage spelling variants offer one confirm-driven Merge spellings; otherwise color split offers Unify colors. Never show both because spelling merge also writes shared color.

Merge rewrites all matching address spellings/colors and collapses matching catalog entries to one canonical spelling, preserving first catalog position/time. Unify normally retains list-entry spellings and updates catalog color; the shared transform's legacy-only append can use the caller spelling, and resetting a divergent mirror does not preserve every unrelated legacy-only name. [TAGHELP-003](../03-architecture/Tag-Identity-and-Persistence.md) defines these exceptions and derived-list identity checks. Both reload and toast; errors log/toast. Address rewrite and catalog mutation are sequential, not atomic. Catalog updates use same-context serialized RMW; address read→set in this view is not enclosed by a shared address lock. Do not claim concurrent edits cannot be overwritten by these whole-address-list transforms.

## ORGANIZE-003 — Create/edit one mailbox tag

Editor draft old/new name, color, isNew, selected address IDs. Start create blank name, #6750a4, no assignment. Edit seeds current canonical name/color/assigned IDs. Track dirty signature of name, lowercase color and sorted assignment IDs. Close/Cancel while saving does nothing; changed draft asks discard; Reset changes restores exact initial draft. Modal maxWidth=sm, compact, wrapped title, custom disabled-while-saving close icon. Main body ordered persistent name label/input, color label/touch color-picker+hex, address-assignment fieldset with56px-min rows and touch Checkbox. Whole modal body scrolls; do not insert an extra nested scroll list in this initial editor.

Single-name semantics: trim, require nonempty, reject comma, reject case-insensitive clash with other groups. Prevent comma key and comma-containing paste with localized error, and revalidate save for nonkeyboard input. This is distinct from Set tags' comma-separated multi-tag field. Save disables editor controls and shows progress. Footer actual order Save then Reset changes (dirty) or Cancel (pristine), with responsive S-tier fitting; do not silently restyle to an assumed universal footer order.

Create persists catalog first. If selected IDs, apply to those addresses, reload and close; if none, close initial editor and open optional Assign-after-create modal. Skip retains unassigned catalog tag. Post-create assignment has scroll max224px, selected address checkboxes, Assign/Skip; blank assignment simply closes. Edit removes old tag case-insensitively from all addresses, adds/updates new name/color only for checked IDs, preserving their other tags, then updates/inserts catalog and reloads. Unchecking a previously assigned record removes the tag. Save errors log and remain as localized inline error; earlier successful write is not automatically rolled back.

Delete confirms, removes tag from every address case-insensitively and matching catalog string, reloads; no automatic delete-mail or delete-address operation. Delete/post-assignment use finally to clear busy but lack the main edit catch/inline failure handling in this owner. Distinguish that path rather than promising identical errors/undo.

## ORGANIZE-004 — Label catalog, usage and edit

Load labels/catalog/all logical maps concurrently with generation token. Build usage from actual scoped messages; include unused catalog labels with0. Sort count descending then name. Local email-label/catalog/bag/index changes reload; stale result cannot publish after newer request/unmount. Loading skeleton count=max(1,ceil(height/68px)); failure displays Retry plus error toast, not empty successful list. Label card: colored badge, counted usage action, Rename and Delete.

Create label modal maxWidth=sm contains color input then name; Enter saves and Escape cancels. Blank Save closes; case-insensitive duplicates toast. Rename seeds name/color. Saving unchanged name AND color closes without writes. A color-only edit persists the catalog without rewriting assignments; a name change maps exact old assignment strings to the new name and deduplicates before persisting catalog name/color. The local catalog updates only after its write succeeds. Assignment/catalog writes for actual renames remain sequential, with logged/toasted partial failures rather than a full transaction.

Delete uses destructive ConfirmDialog. Clear exact label from all assignment lists, omit emptied entries, then remove exact catalog definition and reload. Confirmation target clears before storage work; failed mutation does not retain an open confirm state. Raw map read before try and all subsequent helper errors do not share identical handling. Label usage opens corresponding message via parent and closes; tag usage awaits opening address with busy guard, closes only on success. Usage modal maxWidth=lg; tag rows show address/status, message rows subject/from/inbox; missing usage uses empty state.

## ORGANIZE-005 — Saved-filter cards and editor

Card shows name, summary, locale creation date and Apply affordance. Apply is globally busy-guarded until parent completes; failure log/toast. Controls: full edit, rename, delete-confirm. Summary covers query/OTP/unread/attachment/senderEmail/recipient/subject/negative clauses/selected senders/domain/date limits; joins with middle dot. It does not guarantee every persisted criterion is editable in this form.

Rename requires nonblank trimmed name and uses canonical rename helper. Full edit draft contains name, raw query, hasOTP, senderDomain, dateFrom/dateTo, sortBy; current UI renders the first six fields plus OTP checkbox but no sort control. Save spreads original record, replaces only draft fields, preserves other criteria (senderEmail, unread, attachment, exclusions, senders). Thus preserved hidden conditions still apply after editing. Full edit writes a mapped snapshot of supplied savedSearchFilters rather than an independently locked latest-storage merge. Busy/finishing state uses finally; these helpers do not all catch/toast their own rejection. Delete confirms then canonical delete helper and parent reload.

Contextual FloatingAction reports createFilter kind on Filters, but this view's onclick handles only tags and labels; it does not open a new-filter modal there. Main shell may supply a different FAB flow elsewhere. Do not infer a working local filter-create action from its kind alone.

## Acceptance

| ID         | Scenario / expected                                 |
| ---------- | --------------------------------------------------- |
| AC-ORG-001 | Catalog-only unused tag/label                       | Card exists, assigned-only tab count can differ                              |
| AC-ORG-002 | Create single tag with comma via paste or key       | Prevent/reject; Set tags remains separate multi-name mode                    |
| AC-ORG-003 | Changed tag then Escape; Reset then Cancel          | Discard confirmation only while dirty; Reset restores assignments/color/name |
| AC-ORG-004 | Create without assignments then Skip                | Catalog persists, no address changes                                         |
| AC-ORG-005 | Case and color split coexist                        | One Merge offer; after merge no redundant Unify                              |
| AC-ORG-006 | Change label color without changing name            | Current path closes with no color commit; recorded limitation                |
| AC-ORG-007 | Filter edit with hidden senderEmail/unread criteria | Preserve fields despite editor lacking controls                              |
| AC-ORG-008 | Two label loads complete out of order               | Only newest publishes; failure/retry distinct from empty                     |
| AC-ORG-009 | Filters contextual local create action              | No local editor transition in this onclick; do not fabricate one             |

These are reconstruction checks, not executed results.
