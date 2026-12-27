# Reconstructing the declared and locked dependency graph

## Current reader dependency addition

The [reader/gallery supplement](../02-interface/Reader-Gallery-and-Page-Guides.md)
adds the direct production dependency `entities: ^8.1.0` (resolved 8.1.0,
BSD-2-Clause). Reconstruct this addition on top of the historical package/lock
snapshots below. Import `decodeHTMLStrict` from `entities/decode` in the shared
email decoder; keep the single-pass and invalid-scalar guards. The provider DSL
and reader both consume it. It was already installed transitively, but a
production import must be declared directly. This changes the current runtime
dependency count from seven to eight; historical export counts remain snapshots.

Status: **IMPLEMENTED configuration evidence**, exported from current package.json and bun.lock without installing packages, running lifecycle hooks, loading application code or making network requests. This closes the need to guess the original transitive dependency graph from version ranges alone. It does not prove a fresh build succeeds.

## DEPS-001 — Standalone reconstruction inputs

| Supplied artifact                                                                                                                             | Use in a separate reconstruction repository                                                                                                                           | What it establishes                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Package manifest](Package-Manifest.json)                                                                                                     | Save the object as root package.json.                                                                                                                                 | Every parsed source property: package name/version/type, CSS sideEffects declaration, all scripts, seven runtime dependencies,21 development dependencies, override, metadata.       |
| [Complete lock data](Dependency-Lock.json)                                                                                                    | Save the object as root bun.lock using a compatible Bun version. Standard JSON is the normalized form of this source JSONC data; no package-path tuple was discarded. | lockfileVersion1/configVersion1, root workspace dependency declarations, override, all410 package-path tuples, dependency/peer/optional/platform/bin metadata and integrity strings. |
| [Lock provenance](Dependency-Lock-Provenance.json)                                                                                            | Compare declared versus resolved identities and recorded hashes.                                                                                                      | Exact source/artifact fingerprints and all28 direct dependency mappings, including the alias described below.                                                                        |
| [Technical specification](Technical-Specification.md), [toolchain catalog](Toolchain-Catalog.json), [deployment](Deployment-Specification.md) | Rebuild the described sources/scripts/configurations and follow their build/test lanes.                                                                               | Meaning and runtime/build boundaries of these configuration values; manifest data alone does not implement a missing script.                                                         |

The artifacts are declarative configuration data, not original application implementations or installed third-party package contents. Their formatting is normalized; semantic JSON data is retained exactly. No private registry URL, URL-bearing tuple or credential-shaped field was exported: the documentation generator refuses such inputs instead of silently copying/redacting part of a different lock. This restriction describes the export guard, not a claim that all possible future lockfiles are public or safe.

## DEPS-002 — Aliases, overrides and nested resolution identity

Preserve the distinction between the installed alias and the resolved package identity: @typescript/native is declared npm:typescript@7.0.2 and resolves to typescript@7.0.2; the separate typescript dependency resolves6.0.3. Do not replace the alias with a same-named arbitrary package, or collapse these two identities into one compiler version. Actual commands choose which executable/API is used as specified by the toolchain and typecheck configuration.

Direct declared ranges currently resolve to their named versions: Svelte5.57.2, WXT0.21.4, Vite8.3.4, Svelte plugin7.3.1, Tailwind4.3.3, DOMPurify3.4.17, css-tree3.2.1, hash-wasm4.12.0 and others listed exhaustively in provenance. The Svelte plugin override is a **range** ^7.3.0, while its current resolved identity is7.3.1. Preserve both facts rather than calling the override an exact7.3.0 pin.

The lock's package map keys include nested resolution paths, such as wxt/chokidar/readdirp and htmlparser2/domutils/dom-serializer/entities. Different paths can intentionally retain different dependency instances/versions. Do not flatten the graph to one version per bare package name or retain only direct entries. Keep optional OS/CPU metadata and peers even when the reconstruction machine does not install every platform artifact.410 tuples is a graph record count, not410 active browser runtime libraries or installed packages on every OS.

## DEPS-003 — Installation and reproducibility limits

This task has not run bun install, prepare, audit, build or application tests. In a reconstruction environment, installation is an explicit execution step: package prepare invokes wxt prepare and lefthook install. Restore source/config/script contracts before treating those commands as usable. Do not infer that copying the manifest/lock alone creates WXT entrypoints, generated browser dictionaries, browser test binaries or a Safari wrapper.

Bun latest in workflows is not a fixed runtime version. Existing visual-preview generator explicitly requires Bun1.4.2; bun-types1.4.3 is a declaration package and does not identify the running Bun executable. Preserve the documented distinction. This normalized lock has not been round-tripped through a fresh installer here. Registry/package availability, browser downloads, native toolchain/platform selection, installed-tree consistency, signing credentials/store acceptance and bit-for-bit binary/pixel fidelity remain **UNVERIFIED**. Earlier dependency-source observations refer to the inspected installation; a lock snapshot does not prove that installation has no old or duplicate modules.

## Acceptance cases

| ID          | Preconditions/action                                                                | Expected reconstruction contract                                                                                                                            |
| ----------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-DEPS-001 | Build a separate repo with only supplied docs artifacts.                            | Exact manifest and410-tuple dependency data available without original package.json/bun.lock; no transitive version guessing or omitted package-path nodes. |
| AC-DEPS-002 | Compare @typescript/native alias, typescript and Svelte-plugin override.            | Alias→typescript7.0.2 distinct from typescript6.0.3; override range^7.3.0 can resolve7.3.1, not exact7.3.0.                                                 |
| AC-DEPS-003 | Flatten package identities or discard optional/native/platform nodes.               | Such a transformation loses supplied resolution constraints; preserve nested path/peer/platform/integrity data.                                             |
| AC-DEPS-004 | Treat exported lock or generator success as fresh installation/build/native parity. | Export proves data comparison/public-field checks only; lifecycle execution, dependencies, runtime/browser/platform fidelity require separate validation.   |

## Evidence and export method

Complete parsed contents of current package.json and bun.lock are retained. Every lock tuple is shape/public-registry checked, no tuple sampled/skipped; root dependency/devDependency/override declarations compare exactly. The documentation-only generator uses the available runtime's JSONC parser on data, writes only the three artifacts in this directory, and checks parsed-field equality. It does not import any resolved package, execute package scripts or alter the application lock/index. Exact hashes and counts are in provenance; source review remains independent of a fresh test run.
