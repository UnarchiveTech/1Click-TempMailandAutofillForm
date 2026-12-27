/**
 * Unit tests for the raw-write ratchet in scripts/check-storage-writes.ts.
 *
 * What decides pass/fail lives in the pure functions covered here: `scanText`
 * (a raw `.storage.local.set/remove` is a finding; the retry wrappers, comments,
 * strings and other storage areas are not) and the baseline ratchet
 * (parse/format round-trip with reasons, growth fails, shrink passes). One
 * end-to-end assertion pins the repo's own state: the shipped baseline covers
 * every raw site in src/ right now, so the gate starts green and can only
 * tighten.
 */

import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type BaselineRow,
  countByFile,
  diffAgainstBaseline,
  formatBaseline,
  parseBaseline,
  scanRepo,
  scanText,
  unreasonedRows,
} from '../../../../scripts/checks/check-storage-writes';
import { REPO_ROOT } from '../../../../scripts/lib/source-files';
import { REPO_SCAN_TIMEOUT_MS } from '../harness/repo-scan-timeout.js';

const BASELINE_PATH = join(REPO_ROOT, '../scripts/checks/baselines', 'storage-writes.txt');

describe('scanText', () => {
  test('a raw set on the live area is a finding', () => {
    const sites = scanText(`await browser.storage.local.set({ a: 1 });`);
    expect(sites).toEqual([{ line: 1, method: 'set' }]);
  });

  test('a raw remove is a finding, including through an injected area', () => {
    expect(scanText(`await browser.storage.local.remove('latestOtp');`)).toEqual([
      { line: 1, method: 'remove' },
    ]);
    expect(scanText(`await deps.ext.storage.local.remove(['k']);`)).toEqual([
      { line: 1, method: 'remove' },
    ]);
  });

  test('the retry wrappers are the fix, not a finding', () => {
    expect(scanText(`await writeWithRetry({ a: 1 });`)).toHaveLength(0);
    expect(scanText(`await removeWithRetry(['a'], { area });`)).toHaveLength(0);
  });

  test('comments and string literals are not findings', () => {
    expect(scanText(`// await browser.storage.local.set({ a: 1 });`)).toHaveLength(0);
    expect(scanText(`const spelling = 'browser.storage.local.set(';`)).toHaveLength(0);
  });

  test('other storage areas are out of scope (a documented decision, not a miss)', () => {
    expect(scanText(`await browser.storage.session.set({ a: 1 });`)).toHaveLength(0);
    expect(scanText(`await browser.storage.sync.remove(['a']);`)).toHaveLength(0);
  });

  test('lines are 1-based and counted after earlier findings', () => {
    const sites = scanText(
      [
        'const a = 1;',
        'await browser.storage.local.set({ a: 1 });',
        'await removeWithRetry(a);',
      ].join('\n')
    );
    expect(sites).toEqual([{ line: 2, method: 'set' }]);
  });
});

describe('baseline ratchet', () => {
  const counts = (rows: Array<[string, number]>): Map<string, number> => new Map(rows);

  test('a file with one more site than the baseline is a violation', () => {
    const baseline: Map<string, BaselineRow> = new Map([['src/a.ts', { count: 1, reason: '' }]]);
    const diff = diffAgainstBaseline(counts([['src/a.ts', 2]]), baseline);
    expect(diff.violations).toEqual([{ file: 'src/a.ts', count: 2, baseline: 1 }]);
  });

  test('an unlisted file with a site is a violation', () => {
    const diff = diffAgainstBaseline(counts([['src/new.ts', 1]]), new Map());
    expect(diff.violations).toEqual([{ file: 'src/new.ts', count: 1, baseline: 0 }]);
  });

  test('a drop is a pass that asks for a smaller row', () => {
    const baseline: Map<string, BaselineRow> = new Map([['src/a.ts', { count: 2, reason: '' }]]);
    const diff = diffAgainstBaseline(counts([['src/a.ts', 1]]), baseline);
    expect(diff.violations).toHaveLength(0);
    expect(diff.improved).toEqual([{ file: 'src/a.ts', count: 1, baseline: 2 }]);
  });

  test('reasons survive an --update rewrite', () => {
    const previous: Map<string, BaselineRow> = new Map([
      ['src/a.ts', { count: 2, reason: 'cosmetic flag, best effort' }],
    ]);
    const text = formatBaseline(counts([['src/a.ts', 2]]), previous);
    expect(text).toContain('src/a.ts 2 # cosmetic flag, best effort');
    expect(parseBaseline(text).get('src/a.ts')).toEqual({
      count: 2,
      reason: 'cosmetic flag, best effort',
    });
  });

  test('a malformed row is rejected instead of silently ignored', () => {
    expect(() => parseBaseline('src/a.ts zero')).toThrow(/expected "<path> <count>/);
    expect(() => parseBaseline('src/a.ts 0')).toThrow(/count must be a positive integer/);
  });

  test('a row whose file still has a site must explain itself', () => {
    const baseline: Map<string, BaselineRow> = new Map([
      ['src/debt.ts', { count: 1, reason: '' }],
      ['src/justified.ts', { count: 2, reason: 'cosmetic flag, best effort' }],
    ]);
    expect(
      unreasonedRows(
        counts([
          ['src/debt.ts', 1],
          ['src/justified.ts', 2],
        ]),
        baseline
      )
    ).toEqual(['src/debt.ts']);
  });

  test('a row left behind by a fixed site is not reported as unreasoned', () => {
    // The row is stale, not unjustified: --update deletes it rather than asking
    // for a reason it no longer needs.
    const baseline: Map<string, BaselineRow> = new Map([
      ['src/fixed.ts', { count: 1, reason: '' }],
    ]);
    expect(unreasonedRows(counts([['src/other.ts', 1]]), baseline)).toEqual([]);
  });
});

describe('the repository', () => {
  test(
    'every raw storage.local write in src/ is covered by the shipped baseline',
    () => {
      expect(existsSync(BASELINE_PATH)).toBe(true);
      const baseline = parseBaseline(readFileSync(BASELINE_PATH, 'utf8'));
      const counts = countByFile(scanRepo());
      expect(diffAgainstBaseline(counts, baseline).violations).toEqual([]);
      // Every remaining row is a reviewed decision, so the file reads as one.
      expect(unreasonedRows(counts, baseline)).toEqual([]);
    },
    REPO_SCAN_TIMEOUT_MS
  );
});
