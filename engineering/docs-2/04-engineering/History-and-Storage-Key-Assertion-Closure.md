# History cleanup and storage-key usage assertions

Status: **IMPLEMENTED source contracts; tests read, not executed**. Two complete files are covered: `tests/unit/entrypoints/content/lifecycle.test.ts` (two bodies) and `tests/unit/utils/storage-keys.test.ts` (three bodies). This closes their explicit assertion ownership; it does not imply native teardown or durable storage execution. See [content discovery](../03-architecture/Content-Bridge-and-DOM-Discovery.md), [data models](../03-architecture/Data-Models.md) and [testing](Testing-Specification.md).

## HISTKEY-001 — History restoration

The public content entrypoint re-exports restoreHistoryMethods from content-frame-gate. That helper receives a history-like object and captured original pushState/replaceState functions. For each property independently, compare reference identity; assign the original only when different. No wrapper ownership check, descriptor restoration, exception handling or return acknowledgement exists. A third-party patch installed after capture can therefore be replaced at teardown. Read-only/accessor properties that reject assignment can throw.

The runtime teardown calls it after observer, injected UI and navigation-listener cleanup, before pagehide/visibility/focus listener removal and the final inactive flag. This is a named call-site inspection, not a new full runtime reread. A restoration throw would prevent those following statements. The two tests pass plain objects and compare resulting function identity, once with replacements and once already original. Neither uses assignment-counting setters, so the second proves final identity rather than independently proving zero assignments. No real browser history, third-party wrapper, partial setter failure, repeated page lifecycle or native SPA navigation is exercised.

## HISTKEY-002 — Union/member extraction

The storage-key test parses the actual storage-keys source with TypeScript's compiler API. It reads only top-level type aliases named StorageKey and ProviderStorageKey, traversing their immediate union members (or direct type). String-literal types become exact keys. Template-literal types retain full source text as identity but match evidence using only their static head; nonempty substitution spans mark patterns. Referenced aliases, arbitrary computed type expressions and substitution/suffix semantics are not recursively resolved. Duplicate member code texts are suppressed.

Both named alias declarations are excluded from the subsequent scan of that file. Top-level identifier variable declarations initialized by a string or substitution-free template become a name→value lookup. This lookup is applied to identifiers in every scanned file without import, symbol, lexical-scope or shadowing resolution. An unrelated identifier with the same spelling can count as usage. Constant declarations themselves are not excluded: a key's own string initializer can count. Thus “read or written” in test names means syntactic occurrence under these rules, not executable storage I/O or reachable consumer ownership.

## HISTKEY-003 — Evidence and discovery

The file enumerates sorted `**/*.{ts,tsx,js,jsx,svelte}` with Bun.Glob directly under src. This test does not use the repository's ignore-aware shared source lister. Its discovery scope is distinct from the documentation inventory and audit-gate discovery rule; no result from running it is claimed here.

Ordinary files are parsed with TS/TSX/JS/JSX kind chosen by extension. Evidence includes string literals, substitution-free templates, every template expression's head and trailing chunks, template-type heads, exact shorthand/property names and the constant-reference lookup. Pattern evidence requires a nonempty head and startsWith; it does not prove a complete generated key or required suffix. Exact property/shorthand names cannot satisfy patterns. Empty values never count. Type annotations can count even though erased at runtime.

Svelte script blocks are extracted by a simple case-sensitive script-tag regex and parsed separately. Remaining raw markup is tested for a word-bounded exact-key spelling; it can include text, attributes, comments or styles, not only live handler code. Patterns do not receive this markup fallback. This is a source-presence ratchet, not a Svelte compiler or storage-access analyzer. By-file sets retain evidence kinds; they do not count calls or prove reads versus writes.

The three bodies require member count >120 and discovery of the key source, then zero exact members without evidence, then zero pattern members without evidence. The count threshold guards an empty/truncated parse but is not a complete expected union schema. A fully missing/unrecognized member is absent from the tested denominator. Error reporting lists dead literals; its sample-evidence branch normally has nothing to print for members selected by zero byFile entries. No test here validates scanner correctness on synthetic aliases/shadowing/markup/prefix collisions, runtime namespace permission, lock ownership, value schema or durable persistence. Separate storage namespace and RMW gates have different contracts.

## Acceptance cases

| ID             | Preconditions/action                                                                           | Expected current behavior                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| AC-HISTKEY-001 | Restore an independently changed pushState and/or replaceState.                                | Identity comparison per property and assignment of captured originals; no ownership arbitration or catch.            |
| AC-HISTKEY-002 | Interpret the two plain-object lifecycle assertions.                                           | Final identities only; native SPA lifecycle and zero-setter-call behavior unproved.                                  |
| AC-HISTKEY-003 | Parse referenced alias or templated key with additional fixed suffix.                          | Only recognized immediate member shapes enter denominator; pattern evidence checks static head only.                 |
| AC-HISTKEY-004 | Same-spelled unrelated identifier, own constant initializer or type annotation contains a key. | Can count as source evidence without executable storage use/import-symbol resolution.                                |
| AC-HISTKEY-005 | Svelte markup/comment mentions an exact key; ignored source exists.                            | Raw word fallback can count; direct Bun glob has its own discovery scope.                                            |
| AC-HISTKEY-006 | Union count exceeds120 and every admitted member has evidence.                                 | Three assertions can pass without proving all keys discovered, scanner soundness or durable/native storage behavior. |

## Evidence

Complete test files named above. Named active source: `src/entrypoints/content/content-frame-gate.ts::restoreHistoryMethods`, re-export in `src/entrypoints/content/index.ts`, teardown call in `src/entrypoints/content/content-runtime.ts`. Main storage schema and namespace/RMW gates retain their existing owners; this chapter describes the test's actual reverse-reference algorithm independently of those gates.
