# Reconstruction fixtures and licensing

These are retained input bytes and notices, not newly generated application code, new screenshots or executed tests. [Provenance](reconstruction-fixtures/Provenance.json) records original source paths, destination paths, byte lengths and SHA-256 values against the reviewed inventory.

## FIXTURE-001 — Small local form inputs

[Forms.json](reconstruction-fixtures/Forms.json) retains six complete small HTML fixture strings: checkout, newsletter and social demo pages, plus login-only, OTP-wait and basic-signup unit pages. They are synthetic local forms, not remote service implementations or permission to submit an external account. Retaining exact input avoids guessing labels, attributes, validation, field order or inline fixture behavior from a test title. Interpret expected outcomes through the [browser autofill assertions](Autofill-WebMCP-and-Strip-Browser-Assertions.md), [form discovery](../03-architecture/Form-Discovery-and-Readiness.md), [keyboard journeys](Keyboard-Browser-Journey-Assertions.md), and [demo server](Supporting-Servers-Docs-and-Release-Tools.md).

They are test inputs, not production extension source modules. A reconstruction can reorganize implementation files while retaining these inputs and observable assertions. Running the HTML requires a suitable isolated local browser harness; this task has not served or executed it.

## FIXTURE-002 — Glyph oracle, font and retained images

| Input                              | Supplied artifact                                                                          | Role and qualification                                                                                                                                                                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Material Symbols codepoint table   | [material-symbols-codepoints.txt](reconstruction-fixtures/material-symbols-codepoints.txt) | Exact repository test data. Advertised names/codepoints do not prove every glyph variant draws correctly; the separate app icon catalog defines actual SVG output.                                                                                                                         |
| Roboto Bold Latin WOFF2            | [roboto-latin-700-normal.woff2](reconstruction-fixtures/roboto-latin-700-normal.woff2)     | Exact20,996-byte fixture. Repository attribution identifies `@fontsource/roboto`5.2.6, Roboto Bold Latin subset, ©2011 Google Inc., Apache License2.0, and the original jsDelivr package path. It pins the browser avatar geometry experiment, not the extension's universal font loading. |
| Chromium responsive layout capture | [responsive-layout-chromium.png](reconstruction-fixtures/responsive-layout-chromium.png)   | Original retained434,752-byte image, not a fresh capture or successful current comparison.                                                                                                                                                                                                 |
| WebKit responsive layout capture   | [responsive-layout-webkit.png](reconstruction-fixtures/responsive-layout-webkit.png)       | Original retained387,883-byte image; engine capture does not establish native Safari extension behavior.                                                                                                                                                                                   |

The original font download identity is `https://cdn.jsdelivr.net/npm/@fontsource/roboto@5.2.6/files/roboto-latin-700-normal.woff2`; the repository points to `https://github.com/google/fonts/blob/main/apache/roboto/LICENSE.txt` for its upstream license. These are recorded attribution strings, not a new verification of remote content or a claim that the repository's MIT license replaces the font's license. Upstream redistribution notices should accompany any distributed rebuilt bundle. No font decoding, network download or image pixel comparison occurred here.

Exact app brand assets are separately supplied by the [design system](../02-interface/Design-System.md); 38 public-site images are separately supplied by [site visual inputs](Documentation-Site-Content-and-Visual-Contract.md). Neither group is substituted for these two retained test captures.

## FIXTURE-003 — Repository notice

[LICENSE-MIT.txt](reconstruction-fixtures/LICENSE-MIT.txt) retains the complete repository notice: MIT License, Copyright(c)2026 UnarchiveTech, grant of use/copy/modification/distribution/sublicensing/sale conditioned on retaining copyright and permission notice, and the warranty/liability disclaimer. This states the source repository's notice, not ownership of every dependency or permission to rebrand third-party marks. Dependency identities and integrity metadata are in [Dependency Reconstruction](Dependency-Reconstruction.md).

## Acceptance

| Test ID        | Preconditions / steps                                                 | Expected result and boundary                                                                                                      |
| -------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| AC-FIXTURE-001 | Read standalone form input data.                                      | Six exact local HTML strings with individual source hashes; no production module or remote signup success inferred.               |
| AC-FIXTURE-002 | Compare copied binary/data/notice hashes.                             | All five retained files equal their reviewed source bytes; no fresh rendering/font/upstream availability claim.                   |
| AC-FIXTURE-003 | Reconstruct avatar/layout regression experiments.                     | Use pinned font/input/baseline and documented oracle; report native/preview differences and current visual comparison separately. |
| AC-FIXTURE-004 | Distribute a rebuilt implementation with retained third-party inputs. | Preserve applicable source/third-party notices; source MIT notice does not substitute for upstream licensing evidence.            |

Source evidence: complete `LICENSE`, `tests/e2e/assets/README.md`; reviewed fixture/visual source contracts and immutable inventory bytes. Exporter `05-traceability/tools/repository-coverage.ts` reads these original files, checks snapshot identity, writes only docs-2, and executes no application or fixture code.
