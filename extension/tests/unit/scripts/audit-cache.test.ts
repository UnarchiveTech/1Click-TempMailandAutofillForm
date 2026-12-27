/**
 * The verdict cache's contract: it may ONLY skip a gate whose inputs are
 * provably identical, and it may only skip that gate after it PASSED.
 *
 * A cache that under-declares its inputs is worse than no cache: it turns a
 * gate into a rubber stamp while the audit still reports "passed". These tests
 * pin the safety properties directly - content, path and runtime changes all
 * miss; failures are never stored; the two change-set/external gates are never
 * served from it; and a corrupt or misplaced entry is a miss, not a pass.
 */
import { describe, expect, it } from 'bun:test';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AUDIT_GATES, mainAsync } from '../../../../scripts/checks/audit';
import {
  AUDIT_CACHE_ENTRIES,
  AUDIT_CACHE_VERSION,
  auditCacheKey,
  cachedVerdictPath,
  cacheEnabled,
  contentFingerprint,
  environmentFingerprint,
  gateInputFingerprint,
  isCacheableGate,
  pruneStaleEntries,
  readCachedVerdict,
  resolveAuditCacheDir,
  writeCachedVerdict,
} from '../../../../scripts/checks/audit-cache';

const encoder = new TextEncoder();

function reader(files: Record<string, string>): (path: string) => Uint8Array {
  return (path) => encoder.encode(files[path] ?? '');
}

describe('content fingerprint', () => {
  it('is stable across listing order and changes with content or path', () => {
    const files = { 'a.ts': 'alpha', 'b.ts': 'beta' };
    const base = contentFingerprint(['a.ts', 'b.ts'], reader(files));

    expect(contentFingerprint(['b.ts', 'a.ts'], reader(files))).toBe(base);
    expect(contentFingerprint(['a.ts', 'b.ts', 'c.ts'], reader({ ...files, 'c.ts': '' }))).not.toBe(
      base
    );
    expect(contentFingerprint(['a.ts', 'b.ts'], reader({ ...files, 'b.ts': 'beta!' }))).not.toBe(
      base
    );
    // Same bytes under a different name is still a different tree.
    expect(
      contentFingerprint(['a.ts', 'renamed.ts'], reader({ 'a.ts': 'alpha', 'renamed.ts': 'beta' }))
    ).not.toBe(base);
  });
});

describe('cache key', () => {
  it('separates gates, args, trees and runtimes', () => {
    const base = { gate: 'check-providers', tree: 'tree', environment: 'env' };
    const key = auditCacheKey(base);

    expect(auditCacheKey({ ...base })).toBe(key);
    expect(auditCacheKey({ ...base, gate: 'check-translations' })).not.toBe(key);
    expect(auditCacheKey({ ...base, args: ['--strict'] })).not.toBe(key);
    expect(auditCacheKey({ ...base, tree: 'tree-2' })).not.toBe(key);
    expect(auditCacheKey({ ...base, environment: 'env-2' })).not.toBe(key);
    expect(auditCacheKey({ ...base, version: AUDIT_CACHE_VERSION + 1 })).not.toBe(key);
  });
});

describe('declared gate inputs', () => {
  const hashes = new Map<string, string>([
    ['src/locales/en.json', 'locale-a'],
    ['src/ui/Button.svelte', 'ui-a'],
    ['tests/a.test.ts', 'test-a'],
    ['../scripts/checks/audit.ts', 'script-a'],
    ['package.json', 'pkg-a'],
    ['bun.lock', 'lock-a'],
    ['../.gitignore', 'ignore-a'],
  ]);
  const cache = { dir: 'unused', tree: 'TREE', environment: 'env', hashes };

  it('invalidates locale-message verdicts when the manifest configuration changes', () => {
    const gate = AUDIT_GATES.find((item) => item.name === 'check-locale-messages');
    expect(gate?.inputs).toContain('wxt.config.ts');
    const inputs = new Map(hashes);
    inputs.set('public/_locales/en/messages.json', 'messages');
    inputs.set('store-listing/en.json', 'listing');
    inputs.set('wxt.config.ts', 'old');
    const before = gateInputFingerprint({ ...cache, hashes: inputs }, gate?.inputs);
    inputs.set('wxt.config.ts', 'new');
    expect(gateInputFingerprint({ ...cache, hashes: inputs }, gate?.inputs)).not.toBe(before);
  });

  it('keys a declared gate on its roots, not the whole tree', () => {
    const locales = gateInputFingerprint(cache, ['src/locales/']);
    expect(locales).not.toBe('TREE');

    // An unrelated source edit does not disturb a locale-only gate.
    const uiChanged = new Map(hashes);
    uiChanged.set('src/ui/Button.svelte', 'ui-b');
    expect(gateInputFingerprint({ ...cache, hashes: uiChanged }, ['src/locales/'])).toBe(locales);

    // A locale edit does.
    const localeChanged = new Map(hashes);
    localeChanged.set('src/locales/en.json', 'locale-b');
    expect(gateInputFingerprint({ ...cache, hashes: localeChanged }, ['src/locales/'])).not.toBe(
      locales
    );
  });

  it('always includes gate machinery, the manifest and the lockfile', () => {
    const base = gateInputFingerprint(cache, ['src/locales/']);
    for (const [path, next] of [
      ['../scripts/checks/audit.ts', 'script-b'],
      ['package.json', 'pkg-b'],
    ] as const) {
      const changed = new Map(hashes);
      changed.set(path, next);
      expect(gateInputFingerprint({ ...cache, hashes: changed }, ['src/locales/'])).not.toBe(base);
    }
  });

  it('falls back to the whole tree when nothing is declared or a root matches nothing', () => {
    expect(gateInputFingerprint(cache)).toBe('TREE');
    expect(gateInputFingerprint(cache, [])).toBe('TREE');
    expect(gateInputFingerprint(cache, ['src/does-not-exist/'])).toBe('TREE');
  });
});

describe('cache policy', () => {
  it('never caches the change-set or live-service gates', () => {
    expect(isCacheableGate('check-providers')).toBe(true);
    expect(isCacheableGate('check-change-notes')).toBe(false);
    expect(isCacheableGate('check-branch-protection')).toBe(false);
    // Reads a gitignored report, so the tree fingerprint cannot see it change.
    expect(isCacheableGate('check-storage-namespace-drift')).toBe(false);
  });

  it('can be disabled by environment', () => {
    expect(cacheEnabled(undefined)).toBe(true);
    expect(cacheEnabled('1')).toBe(true);
    for (const off of ['0', 'false', 'off', ' OFF ']) expect(cacheEnabled(off)).toBe(false);
  });

  it('resolves a relative directory against the repository root', () => {
    expect(resolveAuditCacheDir('tmp/audit-cache')).toContain('tmp');
    expect(resolveAuditCacheDir('/absolute/dir')).toBe('/absolute/dir');
  });

  it('uses a non-empty runtime fingerprint', () => {
    expect(environmentFingerprint().length).toBeGreaterThan(0);
  });
});

describe('cache cleanup', () => {
  const live = ['check-providers', 'check'];

  it('removes entries for a gate that is no longer in the chain', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      writeCachedVerdict(dir, 'check-providers', 'k', 'live verdict');
      writeCachedVerdict(dir, 'check-removed-gate', 'k', 'orphan');

      expect(pruneStaleEntries(dir, live)).toBe(1);
      expect(readCachedVerdict(dir, 'check-providers', 'k')).toBe('live verdict');
      expect(readdirSync(dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('removes entries from another cache version and unparseable files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      writeCachedVerdict(dir, 'check-providers', 'k', 'current');
      writeFileSync(
        join(dir, 'old-version.json'),
        JSON.stringify({ version: AUDIT_CACHE_VERSION - 1, gate: 'check-providers', key: 'k' })
      );
      writeFileSync(join(dir, 'garbled.json'), '{not json');

      expect(pruneStaleEntries(dir, live)).toBe(2);
      expect(readCachedVerdict(dir, 'check-providers', 'k')).toBe('current');
      expect(readdirSync(dir)).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('removes abandoned temp writes but keeps a fresh one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      const stale = join(dir, 'entry.1.2.tmp');
      const fresh = join(dir, 'entry.3.4.tmp');
      writeFileSync(stale, '{}');
      writeFileSync(fresh, '{}');
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      utimesSync(stale, twoHoursAgo, twoHoursAgo);

      expect(pruneStaleEntries(dir, live)).toBe(1);
      expect(readdirSync(dir)).toEqual(['entry.3.4.tmp']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does nothing when the cache directory does not exist', () => {
    const dir = join(tmpdir(), 'audit-cache-absent-does-not-exist');
    expect(pruneStaleEntries(dir, live)).toBe(0);
  });

  it('sweeps dead entries before the default chain runs', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      writeCachedVerdict(dir, 'check-removed-gate', 'k', 'orphan');
      writeCachedVerdict(dir, 'check-providers', 'stale-key', 'live');

      // Default chain + explicit cache: the runner owns the sweep.
      await mainAsync({
        exec: async () => ({ status: 0, stdout: 'ok\n', stderr: '' }),
        concurrency: 1,
        write: () => {},
        cache: { dir, tree: 'TREE', environment: 'env' },
      });

      const gates = readdirSync(dir).map(
        (name) => (JSON.parse(readFileSync(join(dir, name), 'utf8')) as { gate?: string }).gate
      );
      expect(gates).not.toContain('check-removed-gate');
      expect(gates).toContain('check-providers');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('cache entries', () => {
  it('round-trips a verdict and rejects a different key', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      writeCachedVerdict(dir, 'check-providers', 'key-1', 'All providers configured.');
      expect(readCachedVerdict(dir, 'check-providers', 'key-1')).toBe('All providers configured.');
      expect(readCachedVerdict(dir, 'check-providers', 'key-2')).toBeNull();
      expect(readCachedVerdict(dir, 'check-translations', 'key-1')).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('treats corrupt, stale-version and missing entries as misses', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      expect(readCachedVerdict(dir, 'check-providers', 'key')).toBeNull();

      writeCachedVerdict(dir, 'check-providers', 'key', 'fine');
      const file = cachedVerdictPath(dir, 'check-providers', 'key');
      writeFileSync(file, '{not json');
      expect(readCachedVerdict(dir, 'check-providers', 'key')).toBeNull();

      writeFileSync(
        file,
        JSON.stringify({ version: AUDIT_CACHE_VERSION + 1, key: 'key', verdict: 'fine' })
      );
      expect(readCachedVerdict(dir, 'check-providers', 'key')).toBeNull();

      writeFileSync(file, JSON.stringify({ version: AUDIT_CACHE_VERSION, key: 'key', verdict: 7 }));
      expect(readCachedVerdict(dir, 'check-providers', 'key')).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the last few trees per gate so A -> B -> A hits again', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      const gate = 'check-providers';
      const keys = ['k1', 'k2', 'k3', 'k4', 'k5'];
      const now = Date.now();
      for (const [index, key] of keys.entries()) {
        writeCachedVerdict(dir, gate, key, `verdict-${key}`);
        // Age each entry explicitly; prune orders by mtime and test writes are
        // otherwise within the same millisecond.
        const stamp = new Date(now - (keys.length - index) * 1000);
        utimesSync(cachedVerdictPath(dir, gate, key), stamp, stamp);
      }

      const kept = readdirSync(dir).filter((name) => name.endsWith('.json'));
      expect(kept).toHaveLength(AUDIT_CACHE_ENTRIES);
      // The two oldest were pruned; the newest still serves its tree.
      expect(readCachedVerdict(dir, gate, 'k1')).toBeNull();
      expect(readCachedVerdict(dir, gate, 'k2')).toBeNull();
      expect(readCachedVerdict(dir, gate, 'k5')).toBe('verdict-k5');
      for (const key of keys.slice(-AUDIT_CACHE_ENTRIES)) {
        expect(readCachedVerdict(dir, gate, key)).toBe(`verdict-${key}`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not prune a gate whose name starts with another gate's name", () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      // `check` is a prefix of `check-translations`: pruning must key on the
      // whole name, or writing the lint gate's verdict wipes the rest.
      writeCachedVerdict(dir, 'check-translations', 'k1', 'translations ok');
      for (const key of ['k1', 'k2', 'k3']) writeCachedVerdict(dir, 'check', key, `lint ${key}`);

      expect(readCachedVerdict(dir, 'check-translations', 'k1')).toBe('translations ok');
      expect(readdirSync(dir)).toHaveLength(4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('survives an unwritable cache directory without throwing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      mkdirSync(join(dir, 'occupied'), { recursive: true });
      // A FILE where a directory is needed makes mkdir/write fail.
      writeFileSync(join(dir, 'occupied', 'check-providers.json'), 'not a dir');
      expect(() =>
        writeCachedVerdict(join(dir, 'occupied', 'check-providers.json'), 'x', 'k', 'v')
      ).not.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('runner integration', () => {
  it('fails and does not publish a pass when inputs change during a run', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      let currentTree = 'before';
      const cache = { dir, tree: currentTree, environment: 'env', refreshTree: () => currentTree };
      const report: string[] = [];
      const result = await mainAsync({
        gates: [{ name: 'check-providers' }],
        cache,
        write: (line) => report.push(line),
        exec: async () => {
          currentTree = 'after';
          return { status: 0, stdout: 'ok', stderr: '' };
        },
      });
      expect(result).toBe(1);
      expect(report.join('')).toContain('Audit inputs changed during the run');
      expect(readdirSync(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  interface Harness {
    execs: string[];
    report: string[];
    exec: (argv: string[]) => Promise<{ status: number; stdout: string; stderr: string }>;
  }

  function harness(failing: Record<string, number> = {}): Harness {
    const execs: string[] = [];
    const report: string[] = [];
    const exec = async (argv: string[]) => {
      const name = argv[1] ?? '';
      execs.push(name);
      const status = failing[name] ?? 0;
      return { status, stdout: `${name}: ${status === 0 ? 'ok' : 'finding'}\n`, stderr: '' };
    };
    return { execs, report, exec };
  }

  const gates = [{ name: 'check-providers' }, { name: 'check-change-notes' }];

  it('serves a passing gate from the cache but always runs the change-set gate', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      const cache = { dir, tree: 'tree-1', environment: 'env-1' };
      const first = harness();
      expect(
        await mainAsync({
          gates,
          exec: first.exec,
          concurrency: 2,
          write: (t) => first.report.push(t),
          cache,
        })
      ).toBe(0);
      expect(first.execs).toEqual(['check-providers', 'check-change-notes']);

      const second = harness();
      expect(
        await mainAsync({
          gates,
          exec: second.exec,
          concurrency: 2,
          write: (t) => second.report.push(t),
          cache,
        })
      ).toBe(0);
      expect(second.execs).toEqual(['check-change-notes']);
      const printed = second.report.join('');
      expect(printed).toContain('⏭ cached - check-providers: ok');
      expect(printed).toContain('1 cached');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('misses a changed tree or runtime, then hits again when the first tree returns', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      const cache = { dir, tree: 'tree-1', environment: 'env-1' };
      const first = harness();
      await mainAsync({ gates, exec: first.exec, concurrency: 2, write: () => {}, cache });

      const changedTree = harness();
      await mainAsync({
        gates,
        exec: changedTree.exec,
        concurrency: 2,
        write: () => {},
        cache: { ...cache, tree: 'tree-2' },
      });
      expect(changedTree.execs).toEqual(['check-providers', 'check-change-notes']);

      const changedEnv = harness();
      await mainAsync({
        gates,
        exec: changedEnv.exec,
        concurrency: 2,
        write: () => {},
        cache: { ...cache, environment: 'env-2' },
      });
      expect(changedEnv.execs).toEqual(['check-providers', 'check-change-notes']);

      // Back to tree-1 + env-1: its entry survived the two other trees.
      const back = harness();
      const report: string[] = [];
      await mainAsync({
        gates,
        exec: back.exec,
        concurrency: 2,
        write: (t) => report.push(t),
        cache,
      });
      expect(back.execs).toEqual(['check-change-notes']);
      expect(report.join('')).toContain('⏭ cached - check-providers: ok');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('never caches a FAILING gate, so the next run re-proves the fix', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      const cache = { dir, tree: 'tree-1', environment: 'env-1' };
      const failing = harness({ 'check-providers': 1 });
      expect(
        await mainAsync({
          gates,
          exec: failing.exec,
          concurrency: 2,
          write: () => {},
          cache,
        })
      ).toBe(1);
      // The failing gate wrote no entry; the change-set gate is never cached at all.
      expect(readdirSync(dir)).toEqual([]);

      const afterFix = harness();
      expect(
        await mainAsync({
          gates,
          exec: afterFix.exec,
          concurrency: 1,
          write: () => {},
          cache,
        })
      ).toBe(0);
      // A failure is never served from the cache, and the change-set gate always runs.
      expect(afterFix.execs).toEqual(['check-providers', 'check-change-notes']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('re-runs only the gates whose declared roots changed', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      const hashes = new Map<string, string>([
        ['src/locales/en.json', 'a'],
        ['src/ui/Button.svelte', 'b'],
        ['../scripts/checks/audit.ts', 'c'],
        ['package.json', 'd'],
        ['bun.lock', 'e'],
        ['../.gitignore', 'f'],
      ]);
      const gates = [
        { name: 'check-translations', inputs: ['src/locales/'] },
        { name: 'check-providers' },
      ];
      const cache = { dir, tree: 'TREE', environment: 'env', hashes };

      const first = harness();
      await mainAsync({ gates, exec: first.exec, concurrency: 2, write: () => {}, cache });
      expect(first.execs).toEqual(['check-translations', 'check-providers']);

      // A UI edit misses the undeclared gate only.
      const uiChanged = new Map(hashes);
      uiChanged.set('src/ui/Button.svelte', 'B');
      const second = harness();
      await mainAsync({
        gates,
        exec: second.exec,
        concurrency: 2,
        write: () => {},
        cache: { ...cache, tree: 'TREE-2', hashes: uiChanged },
      });
      expect(second.execs).toEqual(['check-providers']);

      // A locale edit misses the locale gate.
      const localeChanged = new Map(hashes);
      localeChanged.set('src/locales/en.json', 'A');
      const third = harness();
      await mainAsync({
        gates,
        exec: third.exec,
        concurrency: 2,
        write: () => {},
        cache: { ...cache, tree: 'TREE-3', hashes: localeChanged },
      });
      expect(third.execs).toEqual(['check-translations', 'check-providers']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('runs everything when the cache is disabled', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'audit-cache-'));
    try {
      const cache = { dir, tree: 'tree-1', environment: 'env-1' };
      const first = harness();
      await mainAsync({ gates, exec: first.exec, concurrency: 2, write: () => {}, cache });
      const disabled = harness();
      await mainAsync({
        gates,
        exec: disabled.exec,
        concurrency: 2,
        write: () => {},
        cache: null,
      });
      expect(disabled.execs).toEqual(['check-providers', 'check-change-notes']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
