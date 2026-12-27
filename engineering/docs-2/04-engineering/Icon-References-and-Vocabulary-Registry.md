# Icon references and the shared vocabulary registry

Status: **IMPLEMENTED from complete source review** of scripts/check-icon-references.ts (730 lines), shared-vocabularies.ts (351 lines), full check-icon-references.test.ts (29 bodies) and icon-reference baseline (header only). This chapter covers the icon gate and registry helpers; it does **not** certify semantic completion of the separate1,413line check-vocabulary-fields.ts or its937line test, whose review remains pending at this checkpoint. Native rendering and vendored geometry are separate evidence in [Component Harness and Interaction Evidence](Component-Harness-and-Interaction-Evidence.md) and supplied interface assets. No icon scanner, test, compiler, browser or baseline update executed.

## ICONCHECK-001 — Accepted names versus drawn paths

readCatalog unions names from icon-names.ts's exact export const KNOWN_ICON_NAMES=[...] as const regex and Icon.svelte's catalogNames. The former collects single-quoted alphanumeric/underscore strings from captured array, not parsed TypeScript declarations. The latter collects exact two-space union-member lines (without trailing semicolon in that pattern), exact two-space identifier:key lines and ICONS.left=ICONS.right aliases. It does not restrict keys to the actual ICONS object or validate that an alias target has geometry; no comment stripping inside these reader helpers. Names may therefore be accepted from advertised vocabulary even if no drawable entry exists. Unknown references mean absent from this **union**, not a proof all union names render. Existing geometry tests own drawing validation; no raster result is inferred here.

The component's open IconName type accepts extra string names at compile time. A missing runtime glyph can return empty markup. Gate acceptance, compiler acceptance, SVG syntax and rendered visibility are distinct. The test asserting every advertised name is in readCatalog is tautological because readCatalog already starts with that vocabulary; it is not an independent drawn-path check.

## ICONCHECK-002 — Direct, expression, metadata and binding references

Repository scan uses shared lister src .ts/.svelte, stripComments before scanText; no JS/TSX/tests/scripts/HTML scan. String bodies remain intact, so apparent <Icon or metadata in script strings can count. Pure scanText expects already stripped input but doesn't itself require code-position masks for tags/properties. Only literal capital Icon tag with word boundary, not imported aliases/IconGroup.

Tag reader balances braces outside single/double/backtick quote regions until >; no backslash-escape or template-interpolation parser. name attribute supports single/double restricted alphanumeric/underscore/hyphen names; empty omitted. name={...} regex takes lazy text to } followed whitespace/tag end, not full balanced nested expression. Each result line is tag-opening line, even multiline name attribute.

Expression literal reader accepts single/double restricted names, excludes only a literal immediately preceded by ===/!==/==/!=. It does not prove literal is a return arm: reversed comparisons, concatenations, function arguments or other operands can be mistaken for icon names. Direct name={prefix + 'Star'} **does** expose Star to this regex, despite header's broad computed-name limitation; only stricter same-file binding initializer handling skips concatenation. Backtick literal expression isn't in this literal pattern.

Identifier reader scans expression text including quoted contents, excludes a token immediately adjacent to dot and finite keywords true,false,null,undefined,this,as,typeof,in,instanceof,new,void. It doesn't distinguish condition identifiers from selected value identifiers, or ignore arbitrary string interiors. Same-file identifier can therefore contribute reference/type finding even if used as condition rather than glyph value. Member spacing/optional chaining/element access not generally resolved.

If any apparent <Icon exists in file, every literal icon:/iconName: property in file is also a reference, irrespective actual table/receiver/consumer; compound pageIcon etc are not this value rule. Files with no Icon text skip metadata, which intentionally avoids many unrelated ToastType maps but isn't actual cross-component value flow. No binding/property import graph resolution. References are not deduplicated across rules or repeated identifiers; report order is attribute pass, expression/binding pass, then metadata pass rather than global source order.

## ICONCHECK-003 — Local declarations and unchecked types

scanIconBindings uses shared analyzeSource plus inCode guard at declared name, regex const/let/var identifier, optional annotation and initializer each ending at newline/semicolon. No lexical block scope/reassignment/destructuring/implicit function return/import/actual inferred type evaluation. First declaration wins when resolving by name, even if later shadow applies at use. Declaration may appear after use. Generic nested >, multiline declarations and complex assertions not fully parsed.

literal initializer only exact single/double restricted name optionally as const; no backtick, concatenation, ternary, empty name or dynamic expression. Annotation does not hide a recognized literal: typed literal can yield both value reference and type finding. Type precedence explicit annotation else final as assertion (unless const) else leading $derived/$derived.by/$state generic argument; normalized whitespace/trailing punctuation. The source comment calls as const a widening, but that adjective is not the algorithm: it simply ignores const as a named declared type.

Unchecked test uses registry isUntypedType for icon: split judged text on |, accept any exact member string/any/IconName. Last textual ' as ' assertion is used unless entire type starts quote. It is not a complete generic/intersection/parenthesis/type-alias resolver: Readonly<string> and same-file alias types can escape this local-binding rule even though separate field scanner may handle related forms. KnownIconName, other named types, literal unions, string[] and inferred locals do not generate a type finding merely because this helper can't prove their source. No local finding baseline or exception table.

scanIconBindingFindings reads all name expressions, resolves every selected identifier to first declaration, and emits declaration/use lines if pinned type unchecked. It doesn't prove an inferred/local other type is actually closed or that runtime data was narrowed; that remains compiler/application responsibility. The repository version strips comments first; the exported function's name-expression pass on raw caller input is broader if caller didn't strip it.

## ICONCHECK-004 — Registry of closed string vocabularies

Shared registry has four entries:

| ID             | Type/module                                      | Member arrays                    | Carrier-name pattern intent                                | Runtime narrowing reference |
| -------------- | ------------------------------------------------ | -------------------------------- | ---------------------------------------------------------- | --------------------------- |
| icon           | KnownIconName; ui/components/icons/icon-names.ts | KNOWN_ICON_NAMES                 | icon/iconName and camel-case prefix + Icon/IconName        | KNOWN_ICON_NAMES            |
| view           | View; features/types/view-types.ts               | VIEW_LIST                        | view/viewId and camel-case prefix + View/ViewId            | isView                      |
| addressStatus  | AddressStatus; utils/types.ts                    | ADDRESS_STATUSES                 | accountStatus and camel-case prefix + AccountStatus        | isAddressStatus             |
| activityViewId | ActivityViewId; features/types/view-types.ts     | VIEW_LIST + ACTIVITY_DIALOG_KEYS | view/viewId/visitId and corresponding camel-case compounds | isActivityViewId            |

All module paths above relative src/. Field patterns anchored, prefix starts lowercase letter followed alphanumerics; patterns intentionally exclude plural names and style/geometry compounds (icons/iconClass/iconSize/iconColor), generic name/status/state/statusCode and callback property names whose parameter carries value. icon openTypes additionally IconName; every entry treats string/any as untyped. View and ActivityViewId patterns overlap; which type safely carries which token is the separate field gate's decision, not a four-way cast performed here. AddressStatus has3members below table evidence threshold6, so its table half cannot flag by that evidence rule. ThemeMode/ContrastLevel/AvatarTier deliberately not registered; no inference they are globally enforced by this gate.

Eight exact file/field/vocabulary exceptions, not wildcard paths or baseline debt:

| File (relative src/)                | Field    | Vocabulary/reason                                                        |
| ----------------------------------- | -------- | ------------------------------------------------------------------------ |
| utils/email/email-service.ts        | icon     | icon; unused provider ui.icon config permits uncatalogued envelope/flame |
| features/navigation/view-handoff.ts | openView | view; untrusted URL/storage/forced input narrowed by isView              |
| utils/types.ts                      | view     | view; navigateView wire payload narrowed at handoff                      |
| utils/types.ts                      | openView | view; same untrusted handoff field                                       |
| ui/blocks/layout/AppLayout.svelte   | view     | view; message cast before handoff narrowing                              |
| ui/blocks/layout/AppLayout.svelte   | openView | view; message cast before handoff narrowing                              |
| ui/views/ActivityView.svelte        | viewId   | activityViewId; historical unknown IDs render unknown label              |
| utils/i18n/view-display-names.ts    | viewId   | activityViewId; historical lookup can resolve null                       |

Registry functions: vocabularyById firstmatchingID; vocabulariesForField all regexmatches in registry order; vocabularyExceptionFor first exact file/field/vocabulary. normalizeType removes trailing commas/semicolons/whitespace then collapses whitespace. isUntypedType text rule above, no semantic compiler. vocabularyMembers regex finds optional export const named array then firstclosing], collects single-quoted values, unions named arrays; no require as const or type correlation, dynamic entries/spreads not evaluated, comments/string decoys not independently stripped. These helpers don't validate imported type aliases or actual runtime validators merely because their names appear in metadata. No dedicated registry test file is claimed; separate vocabulary gate tests provide much of its fixture coverage and still await full review.

## ICONCHECK-005 — Baseline, CLI and29 existing tests

Baseline tab file/name/optionalreason, comments/blank skipped, malformed missing columns ignored, duplicates retained; reason not identity. Format sorts localeCompare fileTABname, optional # reason, trailingLF. Exact file+name set difference: new/stale fail; one row excuses all occurrences of name in file, no per-site growth count. Current header only; its old field-exception symbol description is stale after extraction to shared registry (source baseline is not edited here).

CLI computes rejected reference findings and unchecked bindings in separate full source passes. --list prints **rejected** references with NEW/BASELINED plus unchecked bindings, then returns0 without ratchet failure; header's “every reference” description is broader. --update preserves old reasons but writes all current rejected reference rows, including additions and duplicates, **then** exits1if unchecked bindings remain. Thus it doesn't refuse all writes before type failures, despite policy phrasing elsewhere; type finding still not excused. Normal mode fails new/stale/type findings, otherwise summary; no actual SVG/raster/DOM/render proof. Missing baseline empty, read errors propagate, import guarded.

29test bodies: catalog3 (fixtureunion/path/alias, vocabularyarray, live union/current names/stale exclusions/alias); reference10 (single/double attribute, selection literals, comparison exclusion, multiline, IconGroup exclusion, metadata conditional, comments, line, boundliteral, strict wholeliteral); binding6 (annotation/casts/generics/literals, declaration-only, firstshadow, open versus inferred types, actual handoff, annotatedliteral); livebinding2; baseline4; livetree4. Nested loops expand individual expectations but are not extra body declarations. Livebinding test additionally demands no kind=binding in current tree, not nonempty coverage of that branch; literal fixture covers it independently. Shared dismiss regression test now checks catalog close/current direct destinations, not a rendered IconButton close contract. Baseline reason/file assertions loop over empty current baseline and are vacuous except baseline-file existence. Tests don't prove union/path equivalence, comparison/concat identifier provenance, alias/intersection type handling, every imported metadata field, --update side-effect order or native drawing. None executed here.

## ICONCHECK-006 — Acceptance

| Test ID          | Requirement   | Preconditions/steps                                 | Expected result/edge                                                                                   |
| ---------------- | ------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| AC-ICONCHECK-001 | ICONCHECK-001 | Vocabulary name without drawn path/alias target     | Accepted union can contain it; geometry proof remains separate                                         |
| AC-ICONCHECK-002 | ICONCHECK-001 | Catalog fixture map/union/alias and unknown name    | Finite readers/union determine verdict, not SVG validity                                               |
| AC-ICONCHECK-003 | ICONCHECK-002 | Attributes, expression literals, comparisons/concat | Exact finite literal predicate; computed direct literal can still be counted                           |
| AC-ICONCHECK-004 | ICONCHECK-002 | Metadata with/without apparent Icon render          | Same-file presence switches all icon/iconName literals, no actual consumer tracing                     |
| AC-ICONCHECK-005 | ICONCHECK-002 | Member/condition/quoted identifier names            | Textual identifier scan limits, duplicate/false binding candidates possible                            |
| AC-ICONCHECK-006 | ICONCHECK-003 | Typed/inferred/literal/generic/cast locals          | Annotation precedence, wholeliteral and first-declaration resolution retained                          |
| AC-ICONCHECK-007 | ICONCHECK-003 | string/any/IconName versus aliases/generics         | Exact split-member rule only; no local full type resolver                                              |
| AC-ICONCHECK-008 | ICONCHECK-003 | Annotated stale literal handed to name              | Both rejected-value and unchecked-type outcomes can exist                                              |
| AC-ICONCHECK-009 | ICONCHECK-004 | Read all four registries/eight exceptions           | Exact metadata/case/file/field scope, not generic status/provider/theme rule                           |
| AC-ICONCHECK-010 | ICONCHECK-004 | Resolve member arrays/field overlaps/type text      | Finite regex arrays and exact metadata helpers; no runtime validation automatically performed          |
| AC-ICONCHECK-011 | ICONCHECK-005 | Baseline multiple same-file/name occurrences        | One identity excuses all, new/stale membership fails normal gate                                       |
| AC-ICONCHECK-012 | ICONCHECK-005 | --list with errors                                  | Prints rejected refs/bindings and returns0; not green enforcement verdict                              |
| AC-ICONCHECK-013 | ICONCHECK-005 | --update with unchecked bindings                    | Reference ledger can be written before type failure exit1                                              |
| AC-ICONCHECK-014 | ICONCHECK-005 | Empty baseline reason test/live accepted union      | Vacuous/per-definition membership assertions not drawn-path proof                                      |
| AC-ICONCHECK-015 | ICONCHECK-005 | Shared close regression test                        | Catalog/current refs tested; no mounted shared-close visibility assertion here                         |
| AC-ICONCHECK-016 | ICONCHECK-006 | Reconcile29full bodies and selected loops           | Literal fixtures, finite live population and narrower inference claims explicit                        |
| AC-ICONCHECK-017 | ICONCHECK-006 | Distinguish separate field gate review              | Shared registry is owned here; complete field/table review is now owned by the linked vocabulary audit |
| AC-ICONCHECK-018 | ICONCHECK-006 | Report evidence                                     | No gate/typecheck/test/native rendering/baseline update executed                                       |

The previously pending declaration scanner and its tests are now fully reviewed in [Shared Vocabulary Carrier and Table Audit](Vocabulary-Carrier-and-Table-Audit.md). Earlier checkpoint wording about pending review is historical; the two gates still have separate behavioral contracts.

Evidence: complete scripts/check-icon-references.ts, scripts/shared-vocabularies.ts, tests/unit/scripts/check-icon-references.test.ts, scripts/baselines/icon-reference.txt. Actual icon SVG assets and catalog component have existing interface/component owners; this source gate does not replace their reconstruction contracts.
