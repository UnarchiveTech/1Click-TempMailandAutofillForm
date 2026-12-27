#!/usr/bin/env bun
/**
 * check-storage-writes.ts - flags a raw `browser.storage.local.set` / `.remove`.
 *
 * WHY. `src/utils/storage/storage-write.ts` exists because a storage write can
 * fail for a reason that is gone a moment later (a leveldb commit hiccup, a
 * Firefox backend hiccup, another context mid-write). `writeWithRetry` and
 * `removeWithRetry` absorb that class under one bounded backoff policy, and
 * every caller keeps its existing contract when the attempts run out (they
 * reject with `StorageWriteError`, never silently drop the write).
 *
 * A raw `browser.storage.local.set(…)` skips all of it: one transient failure
 * reaches the user as "Failed to write to storage" for a write that would have
 * landed on the next attempt. Nothing caught that regression - two sites in
 * `address-automation.ts` were found by hand-reading and routed through the
 * wrapper, which is exactly the kind of fix that silently comes back. This gate
 * is the missing ratchet: a NEW raw set/remove fails the audit.
 *
 * REMOVALS COUNT TOO. A removal is a write: the paths that use it are cleanup
 * sweeps whose silent failure leaves orphaned data in storage forever, which is
 * why `removeWithRetry` exists beside `writeWithRetry` and shares its policy.
 * The gate therefore covers both spellings, and the two share one baseline.
 *
 * WHAT COUNTS AS A FINDING
 *
 *   browser.storage.local.set({ … })            ← finding
 *   ext.storage.local.remove(keys)              ← finding (injected area)
 *   deps.ext.storage.local.remove(['k'])        ← finding
 *   writeWithRetry({ … }) / removeWithRetry(…)  ← the fix
 *
 * Any receiver is accepted (`.storage.local.set(` is the shape that matters,
 * not the name in front of it): a module handed its storage area as `ext` must
 * write through that area, and that write needs the same retry policy as the
 * live one.
 *
 * WHY `storage.session` / `storage.sync` ARE OUT OF SCOPE - a decision, not an
 * oversight (the match is `.storage.local.` only):
 *
 *  - `session` is memory-backed and dies with its context, so the disk-commit
 *    race this wrapper exists for cannot happen there; its real failures
 *    (invalidated context, no access level) are `permanent`, which
 *    `classifyStorageWriteError` refuses to retry anyway.
 *  - `sync` is quota- and network-bound by the browser account: a rejection is
 *    a policy answer, and blind backoff would only delay it.
 *  - Covering either needs the area seam (`areaOf(ext, 'session')`) plus its own
 *    tests - a design change, not a bug fix. Deferred deliberately.
 *
 * Residual risk, stated: a `session` write rejecting for a transient reason is
 * unwrapped. Its sites (vault-lock, gesture tokens, view handoff, the sync
 * mirror) are the hand-review list for whenever that seam lands.
 *
 * THE EXEMPTION
 *
 * A site that deliberately skips the retry wrapper is a baseline row WITH a
 * reason (`# …`), so the exception is reviewable in one file instead of an inline
 * suppression comment - this repo has no inline suppressions, and
 * `check-suppressions` would (rightly) reject a new one. There is exactly one
 * row: `storageMonitor.ts`'s two `set({ storageQuotaWarning: false })` calls, a
 * cosmetic flag in a best-effort branch that must not back off.
 *
 * EVERY ROW MUST CARRY A REASON. A row without one reads as unexamined debt no
 * reviewer can judge, so a baseline row whose file still has a site and whose
 * reason is empty fails this gate. After `--update` adds a row for a new site,
 * write `# why` - or route the site through the wrapper instead. That is what
 * keeps the file a list of decisions rather than a list of counts.
 *
 * WHAT IT CANNOT SEE (stated because a ratchet is not a proof)
 *
 *  - **Detached methods.** `const { set } = browser.storage.local; set(…)`
 *    never spells `.storage.local.set(`, so it is invisible. No such call site
 *    exists today; a `grep` for `= browser.storage.local` is the manual check.
 *  - **Svelte markup text.** The lexer treats markup prose as code, so a docs
 *    string in a `.svelte` file that spelled the raw call would be reported.
 *    That is a false positive to review, never a missed write.
 *  - **Other areas** (`storage.session`, `storage.sync`) - out of scope by
 *    design, since the wrapper resolves `local` only.
 *  - **`get`**. Reads have their own call-site contracts; the wrapper
 *    deliberately does not change them.
 *
 * Baseline rows: `<path> <count> # reason` - a ratchet: counts may only go
 * down, and the reason is mandatory while the file still has a site. Shrink a
 * row after routing a site through the wrapper with
 * `bun ../scripts/checks/check-storage-writes.ts --update` (reasons are preserved).
 *
 * Usage: bun ../scripts/checks/check-storage-writes.ts [--update]
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { collectAbsoluteFiles, REPO_ROOT } from '../lib/source-files';
import { analyzeSource } from '../lib/source-lexer';

const SRC_DIR = join(REPO_ROOT, 'src');
const BASELINE_PATH = join(REPO_ROOT, '../scripts/checks/baselines', 'storage-writes.txt');

export type StorageMutation = 'set' | 'remove';

/** One raw mutation in one file. */
export interface StorageWriteSite {
  /** Repo-relative, forward-slashed - the form baseline rows use. */
  file: string;
  /** 1-based line of the call. */
  line: number;
  method: StorageMutation;
}

/**
 * Every raw `storage.local.set/remove` in one file's text.
 *
 * Comment bodies and string literals are skipped by the shared lexer, so a
 * docstring that spells the call (`storage.local.set(…)` in this very header)
 * is not a finding. The match starts at the `.` of `.storage`, which is always
 * code - the name in front of it may be `browser`, `ext` or `deps.ext`.
 */
export function scanText(text: string): Array<{ line: number; method: StorageMutation }> {
  const { code, inCode } = analyzeSource(text);
  const sites: Array<{ line: number; method: StorageMutation }> = [];
  for (const match of code.matchAll(/\.storage\s*\.\s*local\s*\.\s*(set|remove)\s*\(/g)) {
    const index = match.index as number;
    if (inCode[index] !== 1) continue;
    sites.push({
      line: code.slice(0, index).split('\n').length,
      method: match[1] as StorageMutation,
    });
  }
  return sites;
}

/** Every raw mutation in `src/`, exempt modules dropped. */
export function scanRepo(): StorageWriteSite[] {
  const sites: StorageWriteSite[] = [];
  for (const file of collectAbsoluteFiles(SRC_DIR, ['.ts', '.svelte'])) {
    const repoPath = relative(REPO_ROOT, file).split(sep).join('/');
    for (const site of scanText(readFileSync(file, 'utf8'))) {
      sites.push({ file: repoPath, ...site });
    }
  }
  return sites;
}

// ── Baseline ratchet ────────────────────────────────────────────────────────

export interface BaselineRow {
  count: number;
  reason: string;
}

/** path -> { count, reason }; `# reason` is what makes a row an exemption. */
export type Baseline = Map<string, BaselineRow>;

export function parseBaseline(text: string): Baseline {
  const out: Baseline = new Map();
  for (const [index, raw] of text.split('\n').entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^(\S+)\s+(\d+)(?:\s+#\s*(.*))?$/);
    if (!match?.[1] || !match[2]) {
      throw new Error(
        `scripts/checks/baselines/storage-writes.txt:${index + 1}: expected "<path> <count> [# reason]", got: ${line}`
      );
    }
    const count = Number.parseInt(match[2], 10);
    if (!Number.isInteger(count) || count < 1) {
      throw new Error(
        `scripts/checks/baselines/storage-writes.txt:${index + 1}: count must be a positive integer`
      );
    }
    out.set(match[1], { count, reason: match[3] ?? '' });
  }
  return out;
}

/** path -> number of raw mutations. */
export function countByFile(sites: readonly StorageWriteSite[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const site of sites) counts.set(site.file, (counts.get(site.file) ?? 0) + 1);
  return counts;
}

export interface StorageWriteDiff {
  /** Files with a NEW raw mutation, or more of them than the baseline allows. */
  violations: Array<{ file: string; count: number; baseline: number }>;
  /** Files whose count dropped - pass, but the row should shrink. */
  improved: Array<{ file: string; count: number; baseline: number }>;
}

/**
 * Rows whose file still has a raw site but that carry no reason.
 *
 * A row is a reviewable decision, so an unreasoned one is a failure, not a
 * convention: `--update` seeds a new row for a fresh site, and this is what
 * makes the author write WHY it skips the wrapper (or route it instead). A row
 * whose site is gone is not reported - `--update` deletes it.
 */
export function unreasonedRows(counts: Map<string, number>, baseline: Baseline): string[] {
  return [...baseline]
    .filter(([file, row]) => row.reason.trim() === '' && (counts.get(file) ?? 0) > 0)
    .map(([file]) => file)
    .sort();
}

export function diffAgainstBaseline(
  counts: Map<string, number>,
  baseline: Baseline
): StorageWriteDiff {
  const violations: StorageWriteDiff['violations'] = [];
  const improved: StorageWriteDiff['improved'] = [];
  for (const [file, count] of [...counts].sort()) {
    const allowed = baseline.get(file)?.count ?? 0;
    if (count > allowed) violations.push({ file, count, baseline: allowed });
    else if (baseline.has(file) && count < allowed)
      improved.push({ file, count, baseline: allowed });
  }
  for (const [file, row] of [...baseline].sort()) {
    if (!counts.has(file)) improved.push({ file, count: 0, baseline: row.count });
  }
  return { violations, improved };
}

/** Deterministic serialization; existing reasons survive an --update rewrite. */
export function formatBaseline(counts: Map<string, number>, previous: Baseline): string {
  const lines = [
    '# Raw storage-mutation baseline - a ratchet: counts may only decrease.',
    '# Format: <path> <count> # reason',
    '# Every row is a site that deliberately skips the retry wrapper',
    '# (writeWithRetry / removeWithRetry in src/utils/storage/storage-write.ts),',
    '# and the reason is REQUIRED while the file still has a site: an unreasoned',
    '# row fails scripts/checks/check-storage-writes.ts as unexamined debt. A NEW raw',
    '# storage.local.set/remove - or one more of them in a listed file - fails too.',
    '# Shrink with:',
    '#   bun ../scripts/checks/check-storage-writes.ts --update',
  ];
  const rows: string[] = [];
  for (const file of [...counts.keys()].sort()) {
    const count = counts.get(file) ?? 0;
    if (count <= 0) continue;
    const reason = previous.get(file)?.reason;
    rows.push(reason ? `${file} ${count} # ${reason}` : `${file} ${count}`);
  }
  if (rows.length > 0) lines.push('', ...rows);
  return `${lines.join('\n')}\n`;
}

// ── CLI ─────────────────────────────────────────────────────────────────────

function main(): number {
  const update = process.argv.includes('--update');
  const sites = scanRepo();
  const counts = countByFile(sites);

  if (update) {
    const previous = existsSync(BASELINE_PATH)
      ? parseBaseline(readFileSync(BASELINE_PATH, 'utf8'))
      : new Map<string, BaselineRow>();
    writeFileSync(BASELINE_PATH, formatBaseline(counts, previous));
    console.log(
      `scripts/checks/baselines/storage-writes.txt written: ${sites.length} site(s) across ${counts.size} file(s).`
    );
    return 0;
  }

  if (!existsSync(BASELINE_PATH)) {
    console.error(
      'scripts/checks/baselines/storage-writes.txt is missing - run `bun ../scripts/checks/check-storage-writes.ts --update` to seed it, then review every row.'
    );
    return 1;
  }

  const baseline = parseBaseline(readFileSync(BASELINE_PATH, 'utf8'));
  const { violations, improved } = diffAgainstBaseline(counts, baseline);
  const unreasoned = unreasonedRows(counts, baseline);

  if (violations.length > 0) {
    console.error('Raw storage.local write outside the retry wrapper:');
    for (const violation of violations) {
      const rows = sites.filter((site) => site.file === violation.file);
      for (const site of rows) {
        console.error(
          `  ${site.file}:${site.line}  storage.local.${site.method}()  skips the retry wrapper`
        );
      }
      if (rows.length === 0) {
        console.error(
          `  ${violation.file}: (count ${violation.count} > baseline ${violation.baseline})`
        );
      }
    }
    console.error(
      '\nRoute the mutation through src/utils/storage/storage-write.ts:\n' +
        '  - `writeWithRetry(items)` for a set, `removeWithRetry(keys)` for a remove;\n' +
        '    a module handed its area as `ext` passes `areaOf(ext)` / `removeAreaOf(ext)`\n' +
        '    so the read half and the write half land in the same store.\n' +
        'A write that must NOT retry (a cosmetic, best-effort flag) gets a baseline row\n' +
        'with a reason: `bun ../scripts/checks/check-storage-writes.ts --update`, then add `# why`.'
    );
  }

  if (unreasoned.length > 0) {
    console.error('Baseline rows with no reason - unexamined debt is not an exemption:');
    for (const file of unreasoned) {
      console.error(
        `  ${file}  add \`# why\` to its row in scripts/checks/baselines/storage-writes.txt`
      );
    }
    console.error(
      '\nA row stands for a reviewed decision, so its reason is what a reviewer checks.\n' +
        'Write why this site skips the wrapper, or route it through one instead.'
    );
  }

  if (improved.length > 0) {
    console.log(
      `Improved (shrink the baseline with --update): ${improved
        .map((row) => `${row.file} ${row.baseline}→${row.count}`)
        .join(', ')}`
    );
  }

  if (violations.length > 0 || unreasoned.length > 0) return 1;

  const exemptions = [...baseline.values()].filter((row) => row.reason !== '').length;
  console.log(
    `No raw storage.local set/remove beyond the baseline (${sites.length} site(s) across ` +
      `${counts.size} file(s); ${exemptions} justified exemption(s); 0 new).`
  );
  return 0;
}

// CLI entry only - unit tests import the pure core above.
if (import.meta.main) {
  process.exit(main());
}
