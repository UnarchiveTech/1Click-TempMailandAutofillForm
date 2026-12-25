# Shared record, filter and clipboard controls

Status: **IMPLEMENTED** from complete component owners and the helpers/callers named below. Browser pixels, assistive-technology announcements and OS clipboard results have not been freshly verified. These contracts supplement [shared form controls](Shared-Control-Behavior.md), [search](Search-Controls.md), [favicon/avatar](Favicon-and-Avatar-Behavior.md), [mail libraries](../01-product/Mail-Rules-and-Libraries.md) and [clipboard policy](../01-product/Profiles-Activity-and-Clipboard.md).

## RECORD-CONTROL-001 — Active filter chips

CMP-B0BECD4D ActiveFilterChips takes required filters (ordered id/label pairs), onRemove, onClear and optional onEmpty. Render nothing when filters is empty. Otherwise wrap chips at an 8 px gap. Each is a button with 32 px minimum height, 8 px horizontal padding, 6 px internal gap, 12 px radius, outline border, shared applied-control surface, truncated label and 16 px close icon. Accessible name is localized Remove filter with that label; title retains the full label. A ghost small Clear filters button follows all chips.

Removing calls onRemove(id), waits one Svelte tick, then focuses the remaining chip at the same index, clamped to the last index. If no chip remains, call onEmpty. Clearing calls onClear, waits a tick and calls onEmpty even if the parent has not actually emptied the list. Callbacks are synchronous contracts: no persistence await or local failure/rollback is supplied. Chip membership is parent-owned; this component does not parse or independently mutate filter criteria.

## RECORD-CONTROL-002 — Search filter header

CMP-7847DFFF SearchFilterHeader binds value and forwards scope, placeholder, ariaLabel, settings/slash/voice flags, animated examples, shortcuts, keyboard/change callbacks and input reference to SearchBar. Defaults: empty value, default scope, settingsStyle true, slash false, voice true, no filter button, inactive filter, bottom border true, padding 0 inline / 12 px top / 8 px bottom. Omitted ariaLabel is forwarded as undefined; SearchBar owns its translated fallback. There is no hardcoded Search default in this wrapper.

Header uses chrome layer, surface/95 and backdrop blur. First row is flex with an 8 px gap. Prefix/trailing snippets enter SearchBar; extraActions render outside it in a separate 6 px gap group. A caller-supplied filterControl snippet overrides the built-in filter button. Otherwise show a 32 px circular filter button only when showFilterButton, use shared controlSurface(filterActive), 16 px icon, localized Filter title/name and delegate onFilterClick. Wrapper does not add aria-expanded or aria-pressed to this button.

Only when both counts are numbers and trimmed value is nonempty, show the 12 px Showing n of m line with Clear search. That control assigns bound value to empty and focuses the captured input. It does not explicitly call onChange; do not assume an input DOM event is emitted by the assignment. The wrapper's filterActive controls visual state, not filtering logic.

## RECORD-CONTROL-003 — Tag pill variants

CMP-185EE600 TagPill defaults tag/color/usage to null, showIcon and showUsageCount true, empty moreTags, removable/addable/preview false and a no-op click callback. Base capsule: 24 px fixed/minimum height, 1 px outline, fully round shape, 8.8 px side padding, 4 px gap, label-medium font/weight/line tokens, inherited family, single-line ellipsis and maximum width 100%. Tag name immediately follows the decorative # with no added gap. Empty tag shows localized Add tags with no #. A usage count has a currentColor/18 rounded wash, 4.8 px side padding, label-small tokens and tabular numbers. It is aria-hidden. moreTags adds a separate +N, also decorative.

Normal custom-color pill sets inline background and tag ink; border is a 70% color-mix toward black. getTagInkColor accepts only trimmed 3/6-digit hex. YIQ sum r×299+g×587+b×114 greater than 128000 chooses on-surface; otherwise on-primary. Invalid color chooses on-primary. These are theme tokens, not a guarantee of fixed black/white ink in every palette.

Removable and addable controls have at least 40 px height, auto height and 12 px side padding. Removable adds a 16 px close icon; click removes through parent callback. Addable remains neutral surface-container and shows an 8 px custom-color dot instead of using that color as full background. Both can show usage count. A preview is an inert span with the base pill appearance and preview data marker: no focus stop, click handler, action accessible name or interactive hover. Preview markup does not add removable/addable sizing classes even if those props are supplied.

Interactive button always stops propagation then calls onClick. Accessible-name precedence: remove-selected → add-existing → set-tags-including visible and hidden names → edit-tag → add-tags. Title precedence follows these modes, with usage.label preferred for existing/addable tags. Hidden-name title can combine usage plus all tag names. showUsageCount=false hides only numeric usage, not its tooltip. Ordinary chips have data-tag-chip; removable chips use data-tag-chip-preview despite being interactive, and addable chips use neither marker. Do not infer interactivity from those probe attributes alone.

[TAGHELP-007](../03-architecture/Tag-Identity-and-Persistence.md) specifies the complete measured mailbox-row consumer: hidden replicas, root/locale/font resize triggers, final-visible +N replacement width, minimum-one behavior, legacy fallback versus utility union and asynchronous measurement limits. Pure fit tests do not establish rendered pixels or native keyboard access.

## RECORD-CONTROL-004 — Provider pill

CMP-A9B404E0 ProviderPill defaults empty provider/instance and pill variant. Name resolves provider displayName, then provider ID; unknown configuration falls back to ID. Instance suffix is omitted for no instance and for a host matching configured website or multiDomain domains. Otherwise prefer configured instance displayName (exact API URL match, then case-insensitive hostname match), falling back to instance hostname/raw malformed URL. This is configuration-driven, with no per-provider hardcoded list.

Favicon domain prefers parsed instance hostname, then provider websiteUrl (add https when missing scheme), then raw website string on parse failure, finally provider ID. Guarded FaviconImage owns fetch/cache/failure; the component does not render a remote image directly. Its fallback letter uses first code unit uppercased, not avatarInitial; unusual astral first characters remain a source limitation.

Both variants use a 16 px circular favicon disc, 4 px gap, 12 px medium text, truncated name and title containing the full optional parenthesized suffix. Pill adds 10 px horizontal / 4 px vertical padding, fully round surface-variant background and nonshrinking subdued suffix. Inline uses tight line height and a truncatable suffix. This metadata span is not a button.

### PROVIDERHELP-001 — Instance-label lookup precision

The complete provider-instance helper separates display metadata from URL safety. instanceHostOf returns empty for a falsey value, otherwise parsed URL.hostname when nonempty, falling back to the **original raw string** on parse failure or empty hostname. It does not trim, validate protocol or approve network access.

instanceLabelFor first resolves this host; empty returns empty without loading config. Config lookup failure returns host. Owned-host set uses successfully parsed websiteUrl plus truthy multiDomain domain strings lowercased, without independent trimming/root-dot removal. This websiteUrl parse does not add a missing scheme, unlike the pill's favicon-domain branch. Exact case-insensitive owned host suppresses the suffix before searching third-party instances.

Configured instance match prefers the first exact apiUrl string, then the first parseable API URL with equal lowercase hostname. Host fallback ignores scheme, port, path and query; it does not match suffixes/subdomains. No enabled-pool filter applies. Use the match's truthy displayName or host. Thus a changed endpoint path/port can retain a display name, but that name is not proof it is the same service or a safe endpoint.

ProviderPill renders this suffix and SidebarAddressPicker includes it in its lowercased search corpus. No active source claims instanceHostOf is a request guard. The complete provider-instance test uses actual bundled configs and six example cases; native/provider reachability is not exercised.

| ID                  | Preconditions / action                                                                                    | Expected current behavior                                                                                                                                                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-PROVIDERHELP-001 | Empty instance, configured website/domain owner and third-party instance.                                 | Empty/owned host omits suffix; third-party displays configured truthy name.                                                                                                                                                                           |
| AC-PROVIDERHELP-002 | Same hostname with changed URL details, unknown provider, malformed raw value and missing-scheme website. | Host-only matching can reuse name; lookup/parse failure returns raw host/value; ownership parse does not add scheme.                                                                                                                                  |
| AC-PROVIDERHELP-003 | Derive timing with custom/alias fields, TTL, stale renewal creation and unvalidated fallback/duration.    | Preserve exact [SCHEDULE-008](../03-architecture/Polling-and-Expiry-Scheduling.md#schedule-008--provider-timing-and-adaptive-lead-arithmetic) precedence/unit/fallback rules; renewalBaseNow forces base but valid future absolute expiry still wins. |
| AC-PROVIDERHELP-004 | Own/sibling NaN or Infinity latency, tied renewal timestamps, user floor below provider floor.            | Own NaN not admitted; sibling NaN can win selection but does not widen compute floor; positive Infinity can widen infinitely; first equal-time sibling wins; positive user floor replaces provider floor.                                             |

Provider timing is a corroborating reread of the complete provider-expiry helper and full test, not a new scheduling implementation. These four cases and the verification helpers' cases are mapped in [Testing Specification](../04-engineering/Testing-Specification.md#reviewed-existing-assertions--verification-records-and-provider-metadata).

## RECORD-CONTROL-005 — Generic badge

CMP-7C77467F Badge defaults neutral/md, no label/icon/custom color/removal. Outer span is inline-flex, medium weight, fully rounded, bordered, select-none. sm uses 6 px horizontal / 2 px vertical padding, label-small type and 4 px gap; md uses 10 / 4 px, 12 px type and 6 px gap. Primary/success/warning/error use semantic-role/15 background, role ink and role/20 border. Neutral is surface-variant/40 with on-surface/75 and outline-variant/20 border; outline is transparent with outline/40 and on-surface/80; tag uses high-container surface.

Nonempty customColor replaces variant class selection with inline background and literal getContrastColor ink: #1a1c16 above the same YIQ threshold, #ffffff otherwise/invalid. Unlike TagPill, this is literal ink rather than theme-role mapping. Optional icon precedes label except for tag variant; 12 px small / 14 px medium glyph. Label wins over children; children render only when label is empty. A tag label gets adjacent decorative #. Optional remove button follows, stops propagation, delegates onRemove and uses localized Remove with close glyph. The parent span itself has no status/live or selectable-button semantics.

## RECORD-CONTROL-006 — Library message-source preview

CMP-B1BFE1ED MessageSourcePreview receives required Email, inbox, plain body and onBack. It is the in-dialog source detail used by AttachmentLibraryDialog and RelatedMessagesDialog. Order: ghost Back to results control, subject (localized no-subject fallback), sender name → sender email → unknown sender, inbox and localized full receipt timestamp, then plain body or missing-body text.

Text renders through ordinary Svelte text interpolation, with whitespace-preserving wrapping for body. It does not render email HTML or offer a full reader toolbar. Sender/inbox are bidirectional-isolated. Root is a labeled region with tabindex −1, focused without scrolling on mount. Escape on that region prevents default and stops propagation, calling onBack rather than closing the outer library. Listener is removed on destroy. This component itself does not restore focus to a former result; its parent backToResults owns that transition.

## RECORD-CONTROL-007 — Clipboard countdown strip

CMP-B12CBB4C ClipboardCountdown reads clipboardPurgeQueue and subscribes to local storage changes. Accept only array entries with a truthy object, string hash and finite purgeAt; malformed entries disappear from this UI, without the component rewriting their storage. Initial read cannot overwrite a newer change event or run after disposal.

Choose latest record by descending copiedAt, falling back to purgeAt. waiting is true when deadline has passed OR attempts>0. No queue means no strip. Pending strip uses 12 px text, high-container background, 12 px inline / 8 px block padding and bottom outline border. Pending countdown is ceil((deadline−now)/1000), formatted as compact duration, role=timer and aria-live=off. Waiting is localized verification-pending text with role=status; it is not a success or proof of erasure.

Tick once per second only while a latest nonwaiting record exists; stop timer on waiting/empty. Call focused-document verification on mount, window focus, document visibilitychange and transition into waiting. Helper checks focus/clipboard availability; the strip does not itself bypass permissions or clear blindly. Catch/log helper errors. Teardown removes storage/focus/visibility listeners. Mount/focus verification and due effect can overlap; serialization belongs to the shared clipboard lock. One latest-record strip does not enumerate every pending copy.

## Acceptance cases

Source-derived cases, not tests executed here.

| ID            | Preconditions and actions                                                        | Expected current behavior                                                                                                                          |
| ------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-RECORD-001 | Remove middle/last/only filter chip; Clear without synchronous parent update.    | Focus same-index survivor or last; empty calls onEmpty; Clear always calls onEmpty after tick.                                                     |
| AC-RECORD-002 | Header with missing counts, blank query, custom filter snippet and Clear search. | Count line only for both numeric counts and nonblank query; snippet overrides default; clear binds empty/refocuses without explicit onChange call. |
| AC-RECORD-003 | Normal, addable, removable and preview tag with usage/hidden tags.               | Correct geometry/color/count/name precedence; preview inert; showUsageCount affects number only; no # before Add tags.                             |
| AC-RECORD-004 | Upper/lower spelling colors, custom hex and malformed color.                     | Caller usage/color maps remain authoritative; shared YIQ-to-token rule; invalid ink fallback; no independent chip color winner.                    |
| AC-RECORD-005 | Own/configured/custom/unknown provider instance; favicon fetch fails.            | Suffix and favicon precedence as above; guarded fallback remains; metadata is not actionable.                                                      |
| AC-RECORD-006 | Badge label and children together; tag/icon/customColor/remove.                  | Label wins; tag suppresses icon/adds adjacent #; custom color uses literal contrast ink; remove stops propagation.                                 |
| AC-RECORD-007 | Open library source with HTML-like body, then Escape.                            | Body stays plain text; focus source region; Escape returns to results, not outer dismissal.                                                        |
| AC-RECORD-008 | Cold queue read races a storage change; latest record becomes due/unreadable.    | Newer event wins; latest-only countdown changes to waiting, retries through focused helper and never claims verified erasure.                      |

Evidence: complete ActiveFilterChips, SearchFilterHeader, TagPill, ProviderPill, Badge, MessageSourcePreview and ClipboardCountdown; provider-instance.ts and relevant color-utils functions; existing library and AppShell call sites. provider-pill.test.ts was read in full: assertions inspect guarded favicon requests and failed-fetch fallback, not a remote img. No fresh test run or screenshot was performed.
