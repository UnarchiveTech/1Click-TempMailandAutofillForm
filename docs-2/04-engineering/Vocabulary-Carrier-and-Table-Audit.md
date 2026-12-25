# Shared vocabulary carrier and table audit

**IMPLEMENTED, source-reviewed:** the declaration gate in `scripts/check-vocabulary-fields.ts` (1,413 lines), its 39 test bodies in `tests/unit/scripts/check-vocabulary-fields.test.ts` (937 lines), and the previously reviewed [shared vocabulary registry](Icon-References-and-Vocabulary-Registry.md#iconcheck-004--registry-of-closed-string-vocabularies). No scanner, application test or compiler was executed for this review. The specification describes the actual finite text analysis; a passing gate is not proof of all TypeScript types or runtime narrowing.

## VOCABHELP-001 — Discovery and carrier declarations

The gate reads ignore-aware `.ts` and `.svelte` files under `src/` using the shared source lister. It analyzes the whole file, rather than extracting Svelte script blocks. Comments are blanked while strings remain. Candidate field names must start in a byte classified as code. Carrier names and open type tokens come from the four-entry registry, including its overlapping View and ActivityViewId patterns and eight exact exceptions.

The candidate pattern recognizes an identifier after a start/whitespace/object/parameter separator, an optional question mark, a colon, and the beginning of a type expression. It does not build a TypeScript syntax tree. The expression reader preserves quoted strings and escapes; balances parentheses, brackets and braces, with a heuristic for generic angle brackets; and continues newlines inside a group, after an incomplete expression, or before a union/intersection continuation. Generic `<` recognition depends on adjacent characters, so whitespace and operators can affect it. In ordinary carrier mode, statement/assignment/closing delimiters stop the expression; nested commas are retained. Alias-body mode principally terminates at an outer semicolon.

For each candidate the result retains its field name, written type, same-file alias expansion, optional derived member type/path, and line. Callback-like types containing `(` are rescanned for their own parameter declarations when shorter than the enclosing expression. The callback property can also match a carrier pattern; overlapping candidates are not deduplicated, and nested parameter lines can refer to the enclosing declaration.

`scanTypeAliases` records local `type` declarations, allowing a simple generic-parameter header but performing no parameter substitution. Later same-name aliases win. `resolveAliases` splits text on `|`, expands bare local alias names, and shares a seen set across branches to avoid cycles. It does not resolve imported names, arbitrary expressions, generic instantiations, or every union nested inside a type. Alias and interface discovery operate on comment-stripped text without independently checking that each declaration-like match starts in code; declaration-looking string contents can therefore affect those maps.

For a claimed vocabulary, a carrier is unchecked if **any** available written/resolved/derived reading contains an open token recognized by the registry's `isUntypedType`. The gate reports it only if **every** vocabulary claiming that field is unchecked. An exact file/field/vocabulary exception can excuse that result. A stale exception is one that no longer has a corresponding unchecked carrier for its vocabulary; the check does not verify the exception's claimed runtime validation path.

This is a negative check for recognized erasure, not a positive requirement to use the right union: another named type, a numeric type or an imported unresolved type can pass without proving it represents the vocabulary. The intended “must name its union” policy is stronger than this algorithm.

## VOCABHELP-002 — Derived member lookup

`scanTypeBodies` starts with local aliases and records interface bodies by balanced braces. A later interface with the same name replaces the prior body; interface extension, declaration merging and generic substitution are not modeled.

The transparent wrappers are `Readonly`, `Required`, `Partial`, `NonNullable` and `Awaited`. The type helpers strip whole outer parentheses, split top-level unions **and intersections**, parse named generic applications, and recognize a trailing indexed access. They preserve many quoted/nested forms but are not a complete type grammar. In particular, generic argument splitting tracks angle nesting rather than every object/callback delimiter, and the backward indexed-access reader does not provide complete escaped-quote handling.

Literal lookup keys can be single- or double-quoted names or aliases of such key expressions. A static backtick key is matched by a separate regular-expression capture but the reader accesses the other capture, so it is not successfully recovered. An imported/dynamic/unreadable key returns no derived reading. Literal-key alias recursion has no cycle guard, unlike ordinary alias expansion.

The derived reader unwraps transparent wrappers; supports `Pick`/`Omit` when the selected keys are locally readable; follows local type bodies with a seen set; and collects requested member declarations into a unique textual union. Its member search is a declaration regex over a body, not a top-level property AST, so nested declarations may match. A union or intersection returns the **first resolving part**, not a union of every possible arm's result. Member types are returned as written, without a full second alias expansion. Consequently a member declared with an otherwise opaque alias can remain unchecked by the derived-type branch. The path is diagnostic evidence, not runtime value-flow analysis.

## VOCABHELP-003 — Recognizing vocabulary-keyed tables

Two exact evidence thresholds apply: at least **6 matching keys**, and at least **50% of recognized keys** belonging to a registry vocabulary. The reader collects membership tokens from the registry's configured literal arrays. A vocabulary with fewer than six members cannot trigger this table rule by itself.

The declaration scan recognizes `const`, `let` and `var` names in code. An initializer search skips quoted content and tracks several grouping depths, avoiding some comparison/arrow `=` characters. It then uses a declaration region extending through the first balanced object body and the remainder of its closing line, to include same-line `satisfies`. An earlier raw semicolon can terminate the region. A later scan uses the first textual `=` in that region; this is not identical to reusing the initializer parser. The first following brace is treated as the object body even if it belongs to a call or function initializer. Unbalanced braces return a fallback boundary rather than a syntax error.

The object-key reader tracks brace depth and quoted content. It recognizes bare and quoted keys followed by a colon at depth one. Computed keys, shorthand properties, methods and spread-derived keys are not evaluated. Key counts are not deduplicated. Array/call nesting does not receive independent depth tracking, and escaped quoted property names are not completely parsed. Those limits can change both the numerator and denominator of the evidence ratio.

Each vocabulary is scored by matching-key count. Only a qualifying vocabulary with the largest count is selected; ties keep registry order. This does not guarantee choosing the logically widest vocabulary. The returned record contains the name, declared type or an inferred marker, observed keys, chosen vocabulary, and a `checked` verdict. The default repository report excludes checked tables; `includeChecked` retains them. Diagnostic excerpt lookup prefers textual `const <name>` and can fall back to the first line for `let`/`var`, or select an earlier same-name declaration.

## VOCABHELP-004 — What makes a table's key type checked

Either an annotation **or** a recognized `satisfies` type can establish `checked`. The annotation is taken from the declaration header; the `satisfies` reader examines the retained post-object line. A standalone type cast is not treated as an annotation. A newline beyond that captured region can hide a later `satisfies`.

The broad key tokens explicitly rejected are `string`, `number` and `symbol`. `any` and `unknown` are not in that set. The finite recursion handles local aliases, `keyof`, top-level unions/intersections, transparent wrappers, `Record` key arguments, `Pick`'s selected keys, `Omit`'s base keys, mapped-type domains and index-signature keys. Thus `Record<string, View>` remains broad, while `Pick<Record<string, T>, 'a' | 'b'>` has a finite key expression. A mapped `as` clause is removed before judging the domain; its actual remapped keys are not evaluated.

Unknown imported names, unsupported generic forms and otherwise unrecognized expressions generally pass. In one key-expression branch, union members are checked as text rather than recursively expanding each member alias. Local key aliases and table-type aliases lack a recursion seen set and can overflow on cycles. These limitations differ from the cycle-safe ordinary carrier alias reader. An accepted key expression does not prove it is the **selected vocabulary**, that all members exist, that values are correct, or that runtime keys are constrained. Exhaustiveness remains a compiler/application concern.

## VOCABHELP-005 — CLI, assertions and evidence limits

There is no baseline ledger and no implemented update mode. Normal mode fails for unchecked carriers, unchecked tables, or stale exceptions. `--list` prints all read carriers/tables and returns success before those enforcement failures. Imports are guarded from running the CLI. File/read/parser failures are not converted into per-file findings; a scanner crash is distinct from a clean verdict. Repeated repository readers are separate passes, without a shared immutable source snapshot.

The 39 existing test bodies comprise:

| Group      | Bodies | Actual assertion coverage                                                                                                                                                            |
| ---------- | -----: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Registry   |      7 | Metadata presence/length, field patterns/exclusions, open-token normalization and finite member-array reading; validator names are not validator execution                           |
| Carriers   |     15 | Icon/view/status fields, callback parameters, multiline/cast/alias/cycle fixtures, derived members, Pick/Omit, missing lookup sources, spacing, overlap and comment/string exclusion |
| Exceptions |      3 | Exact boundary matching and stale entries                                                                                                                                            |
| Tables     |      9 | Evidence floor, annotations/satisfies, key versus value types, nested declarations, key derivation and chosen vocabulary                                                             |
| Live tree  |      5 | More than 200 carriers, readable reported types, no unchecked findings/stale exceptions, live exception metadata/files, and nonempty checked tables                                  |

The “best vocabulary” fixture has six View keys and two icon keys. Only View clears both thresholds; despite its comment, it does **not** prove competition between two qualifying vocabularies, tie-breaking or preference for a superset. The live checks prove a finite nonempty population, not complete parsing of every declaration. There are no assertions here for recursive key cycles, backtick lookup failure, duplicate-key inflation, mapped remap semantics, arbitrary accepted types, all nonliteral initializer forms or CLI exit ordering. None of these tests was run during documentation review.

## VOCABHELP-006 — Acceptance specification

| Test ID          | Requirement   | Preconditions and steps                                    | Expected result and boundary                                                           |
| ---------------- | ------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| AC-VOCABHELP-001 | VOCABHELP-001 | Discover ignored and active TS/Svelte files                | Shared lister filters files; whole Svelte source is read                               |
| AC-VOCABHELP-002 | VOCABHELP-001 | Read multiline types, nested commas and generic spacing    | Preserve the finite delimiter/newline rules; do not assume an AST                      |
| AC-VOCABHELP-003 | VOCABHELP-001 | Compare written, aliased and derived open types            | Any recognized open reading makes that vocabulary unchecked                            |
| AC-VOCABHELP-004 | VOCABHELP-001 | Overlapping View/ActivityViewId claims                     | Report only when every claimant is unchecked                                           |
| AC-VOCABHELP-005 | VOCABHELP-001 | Nested callback carrier and parameter                      | Recursive shorter-expression scan can report both, with outer line attribution         |
| AC-VOCABHELP-006 | VOCABHELP-001 | Local alias cycle and imported alias                       | Ordinary expansion terminates; imported type is not resolved                           |
| AC-VOCABHELP-007 | VOCABHELP-001 | Wrong but non-open named/numeric type                      | Gate can accept it; correct-vocabulary proof is separate                               |
| AC-VOCABHELP-008 | VOCABHELP-001 | Exception present, removed or now typed                    | Exact identity excuses findings; stale exception fails normal mode                     |
| AC-VOCABHELP-009 | VOCABHELP-002 | Interface, wrapper, Pick/Omit and literal lookup           | Preserve same-file member/path resolution and missing-source behavior                  |
| AC-VOCABHELP-010 | VOCABHELP-002 | Multiple resolving union/intersection arms                 | First resolving arm wins; no claim of complete resulting union                         |
| AC-VOCABHELP-011 | VOCABHELP-002 | Backtick/dynamic/cyclic lookup keys                        | Record finite-key limitations; ordinary alias cycle test does not cover this recursion |
| AC-VOCABHELP-012 | VOCABHELP-002 | Nested member or member type alias                         | Textual member matching and written-type result remain explicit                        |
| AC-VOCABHELP-013 | VOCABHELP-003 | Five versus six matching keys and 50% ratio                | Both evidence thresholds are required                                                  |
| AC-VOCABHELP-014 | VOCABHELP-003 | Two qualifying vocabularies or tie                         | Largest matching count wins; registry order breaks ties                                |
| AC-VOCABHELP-015 | VOCABHELP-003 | Duplicate/computed/spread/array-nested keys                | Finite key reader, no deduplication or runtime key evaluation                          |
| AC-VOCABHELP-016 | VOCABHELP-003 | Function initializer, early semicolon and unbalanced brace | Preserve actual region boundaries; do not claim syntax validation                      |
| AC-VOCABHELP-017 | VOCABHELP-004 | Annotation, same-line satisfies and standalone cast        | Only recognized annotation/satisfies establish checked key type                        |
| AC-VOCABHELP-018 | VOCABHELP-004 | Record key/value, Pick and Omit fixtures                   | Key argument/domain matters; value type does not narrow keys                           |
| AC-VOCABHELP-019 | VOCABHELP-004 | Mapped remap, any/unknown and unsupported types            | Negative finite check can accept them without vocabulary proof                         |
| AC-VOCABHELP-020 | VOCABHELP-004 | Key/type alias cycle                                       | No guard is promised by these recursive helpers                                        |
| AC-VOCABHELP-021 | VOCABHELP-005 | List mode with unchecked entries                           | Diagnostic listing returns success, unlike normal enforcement                          |
| AC-VOCABHELP-022 | VOCABHELP-005 | Normal findings/stale exception/read failure               | Findings fail; read/parser exceptions are not clean verdicts                           |
| AC-VOCABHELP-023 | VOCABHELP-005 | Reconcile 39 bodies and live population                    | Finite fixtures/nonempty checks and misleading competition comment distinguished       |
| AC-VOCABHELP-024 | VOCABHELP-006 | Report documentation evidence                              | No scanner/test/compiler/update or application mutation performed                      |

Related owners: [source discovery and classification](Source-Discovery-and-Classification.md), [icon references and registry](Icon-References-and-Vocabulary-Registry.md), [development standards](Development-Standards.md). Type names and source paths above are evidence labels; the behavior is specified here without requiring the original repository.
