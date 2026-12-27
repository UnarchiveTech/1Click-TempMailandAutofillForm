# Protocol and test hygiene audits

**IMPLEMENTED, source-reviewed:** complete `scripts/check-message-types.ts` (615 lines), `scripts/check-mock-restore.ts`, `scripts/check-nav-flags.ts` and `scripts/check-providers.ts`; complete isolation A/B test bodies and their shared probe. Named navbar validation code was corroborated. No audit, module import, test, provider request or runtime message was executed. These tooling contracts supplement the [API specification](../03-architecture/API-Specification.md), [navigation](../02-interface/Navigation-and-Layout.md), [provider validation](../03-architecture/Provider-and-Shell-Support.md) and [test harness](Component-Harness-and-Interaction-Evidence.md).

## PROTOCOLGATE-001 — Message catalogue and source scope

The gate reads `.ts`, `.tsx`, `.js`, `.jsx` and `.svelte` below `src/`, plus `.js`, `.mjs` and `.cjs` below `public/`, through the shared ignore-aware lister. It reads the two named `BackgroundMessage` and `ContentMessage` type spans from `src/utils/types.ts`. A span starts at exact text `export type <name> =` and extends to the next `export type ` or end of file. It is not parsed as a TypeScript declaration ending at its own semicolon.

Object members are found by a brace scan. Matching brackets ignores non-code bytes using the shared lexer, but the initial opening brace is always counted. A discriminant is the first regex match for `type:` or `action:` followed by a nonempty single/double-quoted literal in comment-stripped object text. This is not restricted to a top-level property or independently checked against string bytes; a nested property or declaration-like string can be selected. Repeated discriminants overwrite earlier catalogue members, including across the two unions. Zero parsed members is fatal. There is no compiler evaluation of intersections, imported member aliases, conditional types or duplicate variants.

Delimiter splitting tracks parentheses, braces and brackets while ignoring non-code bytes; angle-bracket generic nesting is not tracked. Quoted object keys are recognized by finite regexes. A member's required/optional fields are split on outer semicolons; an index-signature pattern allows unknown payload fields. Comma-delimited or otherwise unsupported type members are not fully modeled.

## PROTOCOLGATE-002 — Send-site and payload checks

The gate finds any `sendMessage(` spelling and a simple optionally generic `sendMessageViaBg<...>(` spelling, checking the call's opening parenthesis is code. It does not require the receiver to be the extension API, so unrelated methods/functions can enter scope; generic `sendMessage<T>` and nested `>` bridge types are not fully recognized.

A preceding `tabs.` within a 32-character prefix selects argument index one; every other call uses its **last** argument. This accommodates common message-only calls, but is not an implementation of every runtime overload: a trailing options/callback argument can be mistaken for the message. Unbalanced calls are counted but skipped without a problem. Splitting empty parentheses yields an empty message argument; the explicit no-arguments branch is not reached by that splitter's ordinary return shape.

A message can be a leading object literal or a bare identifier resolving to the first same-file exact `const name = { ... }`. The resolver does not model scope, annotated declarations, reassignment, object aliases or imported objects; its regex is not independently code-position guarded. Dynamic expressions, unresolved names and no readable literal discriminant fail. A readable discriminant absent from the catalogue fails.

The helper's own recognized `function sendMessageViaBg` range is exempt, using a short preceding-text match, balanced parameters and the first following brace as the body. This is a syntactic exemption, not proof of a harmless forwarding implementation. Complex return annotations with braces can affect that boundary.

For a recognized member, payload keys are split at outer commas. Literal and shorthand identifiers and quoted leading keys are collected; computed properties are not evaluated. Presence of a spread skips **missing-required-field checks only**. Explicit unknown fields are still rejected unless the member has an index signature. This is narrower than the source header's claim that spread payloads skip both checks. `type` and `action` are exempt from extra/required checks, and a required field whose name equals the discriminant's value is also exempt. Value types, undefined values, duplicate properties, later spread overrides and actual discriminant consistency are not evaluated.

## PROTOCOLGATE-003 — Reverse handler and listener checks

Background handler names come from the first textual `const handlers` and first following brace. Outer comma segments recognize bare, quoted or bracketed keys followed by a colon. Quotation marks/brackets are stripped to form a key; computed expressions are not evaluated. Declaration-like strings/comments are not independently excluded from the initial declaration search. Handler method shorthand and spread-imported handlers are not reconstructed.

Fourteen exact allowlist entries identify receivers:

| Receiver  | Members                                                                                                                                              |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content   | fillOTP, checkFormDetected, startSignup, ping, rescanForms, autofillBlocklistChanged, sitePrivacySettingsChanged, refillSavedLogin, collectPerfMarks |
| UI        | navigateView, otpCopied, otpAutoCopied, vaultLocked                                                                                                  |
| Offscreen | playNotificationSound                                                                                                                                |
| Broadcast | No current entry                                                                                                                                     |

Every catalogue key must have a background handler or an allowlist entry. A background-only key absent from both catalogue and allowlist produces a **warning**, not failure. UI/offscreen entries are assertions of ownership; this gate does not inspect their receiver bodies or flag stale allowlist entries generally.

Content entries additionally require a textual consumed type somewhere in an `onMessage.addListener(...)` region under `src/entrypoints/content/`. Inside the balanced call arguments, matches are single-quoted `identifier.type ===/== 'value'` (with the pattern's optional question mark after `type`) or any single-quoted `case 'value':`. Match starts must be code. The switch need not concern the message, comparisons need not use the callback parameter, and the listener discovery spelling itself is not independently code-position guarded. Double quotes, different destructuring/comparison spellings, external callback bodies and additional content entrypoint directories are not generalized. A recognized literal does not prove authorization, dispatch execution or reply completion.

Normal top-level execution prints counts and receiver categories, fails forward/payload/orphan/content-missing problems, and otherwise prints success. The script is not import-guarded and has no list/update baseline. File/parser failures can throw. No dedicated message-checker test file was found by filename and source-reference search; shared lexer/lister wiring assertions are separate evidence, not fixtures for these protocol predicates.

## PROTOCOLGATE-004 — Mock restoration and actual isolation probe

The mock gate reads ignore-aware TypeScript files anywhere in `tests/`, excluding exactly `tests/e2e/` and `tests/e2e-webkit/`. This is not restricted to `.test.ts` or `tests/unit/`, and other browser-suite directories are not automatically excluded. On the shared syntax-only view, literal `mock.module(` requires at least one literal `mock.restore(` somewhere in the file. Comments, string contents and regex contents do not satisfy it.

The gate does not resolve imports/aliases, require an `afterAll`, establish execution order/reachability, count individual registrations/restorations, or prove cleanup after failure. A dead restore spelling can satisfy it. It runs at module top level, fails with offender paths, otherwise reports the number of mocking files. No dedicated mock-gate test file was found by scoped search.

Isolation is a different mechanism. Package runners explicitly pass `--isolate`, or `--parallel` for the parallel runner; the two complete isolation tests each import the same probe, read it **before** marking it, and expect `{moduleState: 0, globalState: undefined}`. `markProbe` increments a module counter and writes a string at `globalThis.__isolationProbeMark`. With a shared registry/global and both tests executed, the later file sees a mark, regardless of order. The probe only reports a global value if it is a string. The two assertions do not certify cleanup of all resources, processes or native APIs. They were read, not run; Bun-version claims in comments are historical evidence rather than freshly reproduced runtime facts.

## PROTOCOLGATE-005 — Navbar and provider wrapper gates

The navbar wrapper dynamically imports `nav-layout`, whose module already calls its validator, then calls it again. The validator rejects duplicate keys/views/orders, noninteger or nonpositive orders, and views in the explicit subpage set; orders must cover exactly 1 through the number of flags. Empty input passes these loops. It does not itself validate arbitrary malformed object fields, unknown View strings, label/icon existence or unregistered co-located flag files.

The wrapper gathers unique flag label keys plus `nav.more`. It discovers only flat locale JSON files through the shared lister; recursively flattens string leaves, including object-like array children; and checks key presence, not nonempty/translated text. A missing or ignored locale file is not compared against a fixed expected language list by this wrapper. Successful zero-file discovery can therefore yield a vacuous label check. Parse/read/import/validation failures are caught and exit one; success exits zero. Source comments describing automatic execution by every build must be reconciled with actual commands: `build:all` explicitly calls it; ordinary `build` delegates to the Chrome build and stale check, not this wrapper directly.

The provider wrapper reads one named `src/config/providers.jsonc`, parses it with `jsonc-parser` without collecting parse diagnostics, casts the result, and delegates to `validateAllProviderConfigs`. Structural rules are owned by the provider contract. Success counts the parsed value only if it is an array; failure prints Error.message or string conversion and exits one. This does not test provider availability, endpoints, DNS, mail creation or refresh. It is a named-input reader, not a directory scanner. No wrapper was imported or executed here.

## PROTOCOLGATE-006 — Acceptance

| Test ID             | Requirement      | Preconditions and steps                                    | Expected result and boundary                                                                      |
| ------------------- | ---------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| AC-PROTOCOLGATE-001 | PROTOCOLGATE-001 | Read both union spans and repeated discriminants           | Exact marker/span rules; later member wins; zero catalogue fails                                  |
| AC-PROTOCOLGATE-002 | PROTOCOLGATE-001 | Nested/string discriminant or unsupported type declaration | Finite literal scan is not top-level/compiler proof                                               |
| AC-PROTOCOLGATE-003 | PROTOCOLGATE-002 | Runtime/tabs/helper calls and trailing options             | Tabs uses second argument; other calls use last argument                                          |
| AC-PROTOCOLGATE-004 | PROTOCOLGATE-002 | Missing or unbalanced call and generic syntax              | Preserve skip/count and finite recognition behavior                                               |
| AC-PROTOCOLGATE-005 | PROTOCOLGATE-002 | Same-file literal const versus annotation/alias/import     | Only exact finite const resolution is promised                                                    |
| AC-PROTOCOLGATE-006 | PROTOCOLGATE-002 | Spread plus unknown explicit/missing required field        | Spread suppresses missing checks, not explicit extra checks                                       |
| AC-PROTOCOLGATE-007 | PROTOCOLGATE-002 | Discriminant-named required field and value mismatch       | Textual exemption/value-type limits remain explicit                                               |
| AC-PROTOCOLGATE-008 | PROTOCOLGATE-003 | Orphan, background-only and allowlisted message            | Orphan fails; background-only warns; exact allowlist applies                                      |
| AC-PROTOCOLGATE-009 | PROTOCOLGATE-003 | Content comparison/case and UI/offscreen entry             | Finite content literal evidence only; other categories not receiver-verified                      |
| AC-PROTOCOLGATE-010 | PROTOCOLGATE-003 | Report gate evidence                                       | Shared infrastructure tests are not dedicated protocol fixtures                                   |
| AC-PROTOCOLGATE-011 | PROTOCOLGATE-004 | Mock file with live/dead/commented/aliased restore         | Syntax spelling only, no cleanup reachability proof                                               |
| AC-PROTOCOLGATE-012 | PROTOCOLGATE-004 | Nonunit TS and excluded browser directories                | Exact two path exclusions; no blanket browser-suite exclusion                                     |
| AC-PROTOCOLGATE-013 | PROTOCOLGATE-004 | Execute isolation A/B in either shared-state order         | Later mark is detected when both run; actual execution unverified here                            |
| AC-PROTOCOLGATE-014 | PROTOCOLGATE-004 | Nonstring global mark                                      | Probe reports undefined for that channel; module counter separate                                 |
| AC-PROTOCOLGATE-015 | PROTOCOLGATE-005 | Duplicate/gapped/subpage/empty navbar registry             | Named validator rules; empty registry not rejected by loops                                       |
| AC-PROTOCOLGATE-016 | PROTOCOLGATE-005 | Missing/empty/ignored locale and label value               | Discovered string-key presence only; no fixed-language or translation-quality proof               |
| AC-PROTOCOLGATE-017 | PROTOCOLGATE-005 | Ordinary versus all-target build scripts                   | Do not infer wrapper execution from stale comments                                                |
| AC-PROTOCOLGATE-018 | PROTOCOLGATE-005 | Malformed JSONC and unavailable provider                   | Parser/delegated structure gate is separate from network/runtime verification                     |
| AC-PROTOCOLGATE-019 | PROTOCOLGATE-006 | Reconcile reviewed sources and assertion ownership         | Four complete gates, two complete probe tests and probe helper; no dedicated gate bodies invented |
| AC-PROTOCOLGATE-020 | PROTOCOLGATE-006 | Report validation                                          | Documentation checks do not claim an audit/test/provider/message run                              |
