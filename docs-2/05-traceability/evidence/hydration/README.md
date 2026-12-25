# Hydration evidence

These files use synthetic mail only. The [behavior and limits](../../../04-engineering/Hydration-Cache-and-Startup-Reads.md)
explain the source changes, fixture construction and acceptance coverage.

- `browser-before.json`: preserved pre-change build, native Chromium, raw v2 fixtures.
- `browser-after.json`: changed UI, identical raw fixture data, no pre-prepared hints.
- `browser-after-prepared.json`: changed UI, the same source messages plus production-helper display hints. This is a separate storage condition, not the identical-byte comparison.
- `brave-cache.json` and `brave-cache.cpuprofile`: actual before/after cache helpers in Brave, two opposite run orders, full producer/checksum checks. Sampling affects timings.
- `prepare-*.json`: complete mapping equality, preparation CPU under Bun and serialized fixture sizes. These are not native migration latency measurements.
- `preservation.json`: original-file hash reconciliation and unchanged staged diff.
- `validation.json`: final check/test/build results and browser coverage boundaries.

UI measurements observe the first row, then 650 ms more. Long tasks use the
browser's 50 ms threshold. All records remain stored and full search totals are
checked. Point-in-time heaps are not retained-memory or leak measurements.
