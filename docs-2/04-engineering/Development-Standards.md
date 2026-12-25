# Development standards

These standards are explicitly documented and/or enforced in the inspected repository. They are reconstruction engineering constraints, not evidence that every existing call site perfectly follows them.

## STD-001 — Shared behavior and data

Use one shared application layout across popup, sidepanel, app. Keep provider behavior declarative. Maintain explicit module imports and Svelte5 state/derived/effect/props conventions. Avoid pass-through DOM wrappers that contribute no layout/accessibility/event/state purpose. A refactor must preserve all callers and error/edge paths; an extracted utility is incomplete until consumers use it.

Route vocabulary belongs to the View union; navbar membership belongs to registered co-located nav flags. Orders must be unique contiguous1..N. Repair stored navigation order by removing unknown/duplicate keys and appending missing canonical items. Persisted address lifecycle uses accountStatus; display status is derived. Avoid untyped strings for icons/views/status carriers and vocabulary-keyed maps.

## STD-002 — Localization

English UI dictionary is the source key structure; all eight locales mirror it and interpolation variables. All visible, audible and assistive text is localized, including content UI, notifications, placeholders and accessible names. Diagnostic logs/machine codes/provider brands/page-matching corpora remain technical English. WebMCP payload prose is agent-facing English by explicit exception.

Counted paired strings select base for exactly one and Plural otherwise through `pluralMessage`, with literal key pairs. ICU-bearing messages follow their formatter contract. Byte sizes use the shared formatBytes helper; dates use in-app locale. A key and slot values travel together as LocalizedMessage. Translate errors at the rendering boundary; do not prefer raw provider/error prose over translated fallback.

Full UI dictionaries must stay out of background/content bundles. Generate minimal dictionaries from literal translation calls and generate browser `_locales`/store metadata from the shared sources. Browser surfaces follow browser UI language; application surfaces follow in-app language. An HTML title is not automatically substituted by manifest localization.

## STD-003 — UI contracts

Reuse SettingCard, SearchFilterHeader, Badge, EmptyState, Skeleton, TagPill, Btn/IconButton/ButtonGroup and shared modal shells. Row fills and ink derive from rowSurface; applied controls from controlSurface. Selected-row hover cannot replace its state. State cues may not rely on outward clipped rings. Avatars/favicons use shared tiers; list-row leading avatars use36px.

Responsive action rows preserve full labels, one mounted tier, coupled side/icon spacing, and proportionate inter-button gaps. No distributed alignment may inflate gaps. Shared page/dialog insets own outer edges; nested controls must not add a second page gutter. Overlay z-order is centralized; high-layer flyouts portal to body. Entry animation must not retain an identity transform that traps later overlays.

Typography roles, actual token values, and established non-MD3 tab choices are detailed in [Design System](../02-interface/Design-System.md). This project's Material-inspired styling includes deliberate departures; do not redesign tabs solely to match a generic component guideline.

## STD-004 — Failure, persistence and undo

No silent user-path failure: report via keyed UI feedback and diagnostics as appropriate. Browser confirm/alert is replaced by shared confirmation/toast UI. Bulk operations apply all selected IDs and account for vanished/partial failures. Retry writes through the shared wrapper; serialize whole-key RMW. Cross-context locks are distinct from same-context promise chains. Snapshot undo must check a shared mutation generation before restoring.

Every module-level mutable cache needs an explicit bound, TTL, invalidation, or weak ownership. Every module mock is restored; every unit file runs isolated. Sensitive copy goes through purge scheduling and feedback. Declared runtime messages must agree with senders and receivers. Same-extension identity is only the outer authorization boundary.

## STD-005 — Enforcement and limitations

`scripts/audit.ts` is the 28-gate membership oracle; the runner executes every gate and reports all failures rather than stopping at the first. Scanner file discovery uses `scripts/source-files.ts`, with Git ignored files invisible; code classification uses `scripts/source-lexer.ts`. Baselines for existing debt may shrink, not grow merely to hide new findings. Suppression directives are ratcheted; do not add inline lint/type suppressions as a routine fix.

[Audit, Version and Type Coverage](Audit-Version-and-Type-Coverage.md) qualifies that guarantee: returned nonzero/null statuses continue; a thrown executor/sink or hung child can stop progress. Parsed typecheck file membership is not semantic type validity, and source text extraction/substrings are not a general workflow parser.

[Source Discovery and Classification](Source-Discovery-and-Classification.md) specifies the actual lister/lexer and their tests: process-cached lists/ignore results, partial Git failure/mode reporting, second-channel batch asymmetry and degraded-walk exceptions; finite UTF16 same-line/previous-character classification rather than a full JS/Svelte parser. Required shared reuse does not mean every gate/reference/grammar/failure shape is independently verified.

Precommit runs audit, safe Biome write/fix+restage on staged supported files, mirror-locales check, version parity, tsconfig coverage, typecheck, isolated tests. Audit is shared with PR validation; the three named checks also run separately locally and are not all members of audit. Hooks can modify/stage files by design; this documentation task has not invoked them.

Working tree is shared. Never restore/discard others' uncommitted work. Inspect status/diff before edits, layer changes surgically, do not change branches or stage/commit without authorization. This is collaboration policy, not a product runtime feature.

Evidence: `AGENTS.md`; `lefthook.yml`; `scripts/audit.ts`; the referenced shared helper modules. Where prose and active code conflict, the active code is documented as behavior and the mismatch recorded as a gap.

## DEV-REPO-001 — GitHub maintenance and language-request metadata

Complete .github/dependabot.yml declares version2 and one github-actions ecosystem update at directory /, weekly Sunday, all matching patterns grouped as github-actions, label ci. It does not declare an npm/Bun dependency update schedule, auto-merge, a chosen hour/time zone or a CI success exemption. Remote Dependabot execution/PR contents are unverified; the file's comment about keeping action tags current is intent, not a current remote-version check.

Complete .github/ISSUE_TEMPLATE/language_request.yml defines the GitHub issue form Language Request, description Request a new UI language for the extension, title template “[Language Request] Add support for …”, labels enhancement/i18n. Required input language asks English language name, placeholder Portuguese (Brazil). Optional locale input asks BCP-47/ISO code, placeholder pt-BR. Optional notes textarea requests regional variant/RTL/translation volunteering. These fields collect a request; they neither add a locale dictionary nor automatically translate/build/release language support. Repository issue-form English is a separate developer/support surface, not a missing in-app locale key.

| ID             | Preconditions / action                            | Expected configured behavior                                                                                     |
| -------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| AC-DEVREPO-001 | Inspect dependency-maintenance schedule.          | GitHub Actions only, grouped weekly Sunday/ci; no package-update or automatic-merge policy inferred.             |
| AC-DEVREPO-002 | Open language-request form.                       | Exact required language and optional locale/notes fields/title/labels; no automatic product-language activation. |
| AC-DEVREPO-003 | Compare these files with current GitHub services. | Local source configuration only; remote execution/permissions/current update availability not verified.          |
