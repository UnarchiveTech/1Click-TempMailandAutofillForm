# Benchmarks in 1Click

This page explains what we measure, how to run each measurement, and where the
numbers live. Read it before you claim a speed-up or ask for one.

## Rules

1. Measure the real code path. A harness may fake storage or the DOM, but it must
   call the shipped function, not a copy of it.
2. Change one thing. The before and after runs must differ only in the code you
   changed.
3. Use a median. Run the case several times after two warm-up runs and take the
   median. A single run on Windows moves too much to trust.
4. Warm up the caches, then keep them. Windows and the file system caches change
   the second build a lot. Say whether you cleared them.
5. Do not put timings in CI. A timing test on a shared runner fails at random.
   Keep measurements out of `bun test tests`. Use a count or a hard budget when
   you want a gate.
6. Record what you did not measure. A number proves one path on one machine.

Bun runs on Windows here, and the browser runs V8. Timings from Bun are not
browser timings. Use them to rank work, not to promise a result to a user.

## The benchmarks

| Benchmark                | What it measures                                                            | How to run                                              | Where the numbers are                      |
| ------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------------------------ |
| Build time and size      | WXT against Bunext: build seconds, file count, output bytes                 | See `docs/bunext-wxt-benchmark.md`                      | `docs/bunext-wxt-benchmark.md`             |
| Perf lab                 | Six in-process cases: snapshot, read maps, label rename, table nodes, trace | `bun test scripts/bench/perf-lab.test.ts`               | Console output; copied into release notes  |
| Backup export and codecs | Export payload build, archive build, codec time and size                    | Harness deleted; see the section below                  | This page                                  |
| Audit wall time          | 29 gates serial against a pool of 4, with and without the verdict cache     | `bun run audit`, `AUDIT_CONCURRENCY=1 bun run audit`    | `docs/changes/v3.0.0-beta-106/freebuff.md` |
| Browser interaction      | INP, long frames, content-script self time on a fixture page                | Gitignored harnesses under `scratch/` (not in the tree) | Release notes                              |
| Storage write budget     | A count of raw storage writes per file, not a time                          | `bun run check-storage-writes`                          | `scripts/baselines/storage-writes.txt`     |

The last row is a gate, not a benchmark. It counts writes and fails when a file
adds one. Keep that shape for anything that must not regress.

### Build time and size

Compares two bundlers on the same tree. The copy is built with WXT, migrated,
and built again with Bunext. Three runs each, on Windows.

WXT took 17.57 s at the median; Bunext took 6.09 s. Bunext wrote 224 files
against 165, and its ZIP at level 9 was 6.5% larger. This measures build tooling,
so it only matters when the bundler changes. Do not re-run it for feature work.

### Perf lab

`scripts/bench/perf-lab.test.ts` holds six cases. Each one seeds a fake storage
with 120 inboxes and 35 messages, or a jsdom document, then times the shipped
function. Run it with `bun test --isolate scripts/bench/perf-lab.test.ts`. It
prints to the console and asserts nothing by design.

The recorded results, median of 7 to 9 runs:

| Case                                       |             Before |             After |
| ------------------------------------------ | -----------------: | ----------------: |
| Delete-undo snapshot, 6 of 120 inboxes     |  31.3 ms / 7.00 MB |  5.8 ms / 0.39 MB |
| Mark-all read map                          |   2.20 ms / 134 KB |   0.02 ms / 921 B |
| Label rename collision check, 20k messages |            6.70 ms |           3.93 ms |
| Table scroll controls, 40 fitting tables   |           27.95 ms |          12.81 ms |
| Delivery trace summary read                |  0.55 ms / 56.6 KB |         unchanged |
| Delivery trace commits, 50 events          | 50 writes / 2.9 ms | 1 write / <0.1 ms |

The bottom two cases are the reason the file exists in both directions: one
change was made, one was measured and rejected.

### Backup export and codecs

A one-off study, 14 December 2026. It asked one question: is a Rust/WASM
compressor worth it on the backup path? The harness was deleted after the run, so
these numbers cannot be reproduced from the tree. Keep them here.

Payload: the real export payload from `buildBackupPayload`, 6.59 MB of JSON,
120 inboxes × 35 synthetic messages. Times are single runs on Bun 1.5 canary on
Windows.

| Codec                        |      Time |    Size | Ratio |
| ---------------------------- | --------: | ------: | ----: |
| zstd-wasm level 3            |     75 ms | 1.91 MB | 29.0% |
| fflate zlib level 9          |    419 ms | 1.99 MB | 30.3% |
| fflate zip, 1 entry, level 9 |    437 ms | 2.00 MB | 30.4% |
| fflate gzip level 9          |    440 ms | 1.99 MB | 30.2% |
| fflate gzip level 6          |    447 ms | 1.99 MB | 30.2% |
| brotli-wasm quality 9        |  4,337 ms | 1.72 MB | 26.1% |
| zstd-wasm level 19           |  6,429 ms | 1.52 MB | 23.1% |
| brotli-wasm quality 11       | 25,626 ms | 1.52 MB | 23.1% |

Decompression: zstd 36 ms, brotli 95 ms, fflate gunzip 180 ms, fflate unzlib
268 ms. Every round trip returned the exact input.

The shipped path (`explorableArchive`, `zipSync` at level 6) took 1,091 ms and
wrote 6.65 MB, built from about 14 MB of entries. That gap is the finding that
matters more than any codec: the archive stores every message twice, once in
`backup.json` and once as a `.eml`.

What it does not measure: the encrypted archive path, memory use, the WASM module
load cost, and any real mailbox. See the follow-up list for those.

### Audit wall time

Time `bun run audit` twice, once with `AUDIT_CONCURRENCY=1` and once with the
default. Compare the reports, not just the total: the gate order and the verdict
lines must match.

29 gates took 47.5 s serial and 22.8 s at width 4 (2.08×). With the verdict cache,
a cold run took 13.7 s and an unchanged tree 0.2 to 0.5 s. Timings move with
machine load, so record the ratio.

### Browser interaction

The content scripts and the mailbox view were measured on the built extension in
headless Chrome with a fixture page: INP, long frames, forced layout, and
content-script self time from a CDP profile. These harnesses lived under
`scratch/`, which is gitignored, so they are not in the tree. The numbers and the
exact workload switches are in
`docs/changes/v3.0.0-beta-106/freebuff.md`.

That file also shows the limit of this method: profiler self time moves between
runs. When two rounds overlap, the note reports the direction only.

## How to add a benchmark

1. Ask one question. "Does the export path block the dialog?" beats "is the
   export fast?".
2. Choose the smallest harness that calls the real code. Reuse the seeding and
   `medianMs` helpers in `scripts/bench/perf-lab.test.ts`.
3. Put it in `scripts/bench/` if it needs Bun only. Put it in `scratch/` if it
   needs a browser, and write the numbers into the release note, because
   `scratch/` does not survive.
4. Run it twice and keep both sets. If they disagree, say so.
5. Write down the machine, the runtime, the fixture size and the warm-up rule.
6. Copy the table into `docs/changes/<release>/<agent>.md`, and add the case to
   this page when it becomes a standing benchmark.

## What we have not measured

These are open. Do not quote the tables above for them.

- Backup export while the dialog is open: the export runs on the page thread, so
  the 1,091 ms archive build likely freezes the dialog. No INP number exists.
- The encrypted backup path, and memory peak during a large export.
- Import: parse and restore time for a large archive.
- Firefox and Safari for any browser-side number.
