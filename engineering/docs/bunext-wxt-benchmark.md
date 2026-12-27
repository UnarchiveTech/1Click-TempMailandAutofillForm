# WXT and Bunext benchmark on 1Click

Date: 4 December 2026

## Setup

The current working tree was copied into an ignored temporary directory. The
copy was built with WXT, migrated using the supplied Bunext tarball, and built
again. It resolves existing dependencies from the workspace. Bunext was run
directly from the unpacked tarball. No dependencies were installed. Windows
denied an attempted local package junction, but the builds completed.

- WXT 0.21.5 with Vite 8.4.0, Bunext 1.0.0, Bun 1.4.6-canary.1 on Windows.
- Tarball SHA-256 `85B4362FAFC4D35A9E3C3BD2AD9DCECD421A4F38FE953125A285790058CDC941`.
- Production Chrome builds, with three consecutive wall-clock runs each.
- Filesystem and OS caches were not cleared. WXT ran first. The source changed
  during migration and custom hooks were not proven equivalent. These are
  repeat-build measurements, not a cold-build study.

## Results

| Measurement                       |             WXT |          Bunext |
| --------------------------------- | --------------: | --------------: |
| Build 1                           |         23.46 s |          3.57 s |
| Build 2                           |         15.55 s |          6.09 s |
| Build 3                           |         17.57 s |          6.11 s |
| Median                            |         17.57 s |          6.09 s |
| Output files                      |             165 |             224 |
| Uncompressed output               | 5,619,485 bytes | 6,913,797 bytes |
| ZIP at the same compression level | 2,101,679 bytes | 2,237,294 bytes |

Bunext's median was approximately 2.9 times faster in this sequence. Its
output was 1,294,312 bytes, or 23.0%, larger uncompressed, and its ZIP was
135,615 bytes, or 6.5%, larger. Both ZIPs were generated using fflate at
compression level 9. They measure output directories and do not establish
store packaging compatibility.

The separately requested `build --analyze` runs took 10.43, 5.07, and 4.76
seconds wall-clock. They are excluded from the main timing table because the
WXT command did not include an equivalent analysis step.

Bunext reported 224, 222, and 224 output files across the three plain
builds. Two additional builds each reported 224 files and had identical
path lists. The measured directory is the earlier 224-file output. The
reason for the 222-file result was not determined during this run.

## Compatibility checks

The Bunext migration dry run and write completed. `bunext check` reported
`ready: true` with a warning to review the custom Vite hook. Migration warned
that several scripts still refer to `.output`. The generated configuration
needs manual review against WXT hooks, including packed locales and Vite
plugins.

Bunext's parity command exited 1 with `compatible: false`. It reported
matching permission and host-permission sets and matching popup and side-panel
paths. The background differs. WXT generated a service worker without a
`type` field, while Bunext generated `type: module`. Different chunk names and
file counts alone do not establish functional regressions.

Seven focused tests passed against the Bunext-built extension in native
headless Chromium, without retries. They covered popup startup, workspace
header and compact popup behavior, content-script injection, Autofill All,
language-menu spacing, and message tabs through a visibility transition.
They do not establish complete parity, Firefox or Safari behavior, or release
readiness.

`bunext smoke` exited 1 because its browser fixture could not launch Chrome
with remote debugging in the restricted environment. The separate Chromium
tests above ran with browser-launch permission and passed.

## Evidence

Temporary logs are under `.wxt/bunext-bench-20261204/`, including migration,
WXT builds, Bunext build and analyze logs, parity, and browser output.
Starting and ending staged-diff hashes both equal
`2a9008dd8e9e29c758d284d1b89d3cde14ccfe86`.
