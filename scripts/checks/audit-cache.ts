/**
 * audit-cache.ts - remember a PASSING gate while its inputs are byte-identical.
 *
 * WHY. `bun run audit` is the pre-commit gate, the CI gate and part of `bun run
 * all`. On an unchanged tree it re-does identical work - 16-28 s at concurrency 4
 * for verdicts that cannot have changed. A cache turns that repeat run into a
 * fingerprint pass.
 *
 * DECLARED INPUTS, WITH A CONSERVATIVE FALLBACK. `AuditGate.inputs` (in
 * `scripts/checks/audit.ts`) names the repo-relative roots a gate reads; the cache then
 * keys that gate on those files only, so editing an unrelated file leaves its
 * verdict valid. A gate that declares NOTHING is keyed on the whole non-ignored
 * tree - the only superset nobody has to reason about. Three rules keep a
 * declaration from turning the cache into a skip:
 *
 *   1. It is a review duty: a gate that starts reading a new root must add it,
 *      exactly as it must update its baseline. The runner cannot prove a
 *      declaration is complete, so the fallback is the default and a wrong map
 *      fails OPEN the other way - it re-runs too often when roots are removed,
 *      and the unit test refuses a prefix that matches no file.
 *   2. Every declared gate's key ALWAYS includes `scripts/` (the gate's own
 *      logic and baselines), `package.json`, `bun.lock` and `.gitignore` - a
 *      dependency bump or a changed ignore rule cannot be missed.
 *   3. A prefix that matches no file (a typo, a deleted directory) degrades that
 *      gate to the whole-tree key instead of a constant.
 *
 * Neither the tree nor a declaration includes the RUNTIME, so the environment
 * fingerprint (Bun version, platform, arch) is part of every key.
 *
 * NEVER CACHED:
 *   - failures - a failing gate is re-run every time, so a fix is always proved;
 *   - `check-change-notes`, whose verdict depends on the changed-file SET rather
 *     than repository content (same tree, different base/status => different
 *     verdict);
 *   - `check-branch-protection`, which reads GitHub's live settings, an input no
 *     repository fingerprint can see;
 *   - `check-storage-namespace-drift`, whose claims come from the gitignored
 *     `audit/AUDIT_REPORT.md`, which the tree fingerprint does not include.
 *
 * Each gate keeps its last `AUDIT_CACHE_ENTRIES` (3) trees, so A -> B -> A hits.
 * Before the chain runs, `pruneStaleEntries` deletes entries no live gate can
 * ever look up again - a gate removed from `AUDIT_GATES`, an entry written by
 * another cache version, a corrupt file - plus abandoned `*.tmp` writes older
 * than an hour. Without that sweep the directory only ever grew: renamed gates
 * left their old slug behind forever, and a version bump (which changes the key
 * recipe) would have stranded every entry instead of replacing it.
 *
 * Cache access is best-effort: an absent, corrupt or unwritable cache is a MISS,
 * never a failure and never a pass.
 *
 * Disable with `AUDIT_CACHE=0`; relocate with `AUDIT_CACHE_DIR` (the default is
 * `.cache/audit`, which `.gitignore` covers).
 */
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import { listRepoFiles, REPO_ROOT, repoAbsolute } from '../lib/source-files';

/** Bump when the entry shape or the fingerprint recipe changes. */
export const AUDIT_CACHE_VERSION = 3;

/** Default location, relative to the repository root. */
export const DEFAULT_AUDIT_CACHE_DIR = '.cache/audit';

/**
 * How many recent trees one gate remembers.
 *
 * One entry per gate made switching branches re-run everything: writing the
 * other tree's verdict REPLACED the one you were about to return to. Keeping the
 * last few means A -> B -> A hits again, while the directory stays bounded.
 */
export const AUDIT_CACHE_ENTRIES = 3;

/**
 * Files every DECLARED gate always depends on, on top of its own roots.
 *
 * `scripts/` holds the gate's logic and its baselines, and the other three turn
 * a dependency bump or an ignore-rule change into a miss - none of which a gate
 * would list in its own input map.
 */
const ALWAYS_INPUTS = ['../scripts/', 'package.json', 'bun.lock', '../.gitignore'] as const;

/** Gates whose verdict is not a pure function of repository content. */
const NEVER_CACHED = new Set([
  'check-change-notes',
  'check-branch-protection',
  'check-storage-namespace-drift',
]);

/** True when a gate may be served from the cache. */
export function isCacheableGate(name: string): boolean {
  return !NEVER_CACHED.has(name);
}

/** Everything one audit run needs to key its gate verdicts. */
export interface AuditCache {
  /** Directory holding one JSON entry per gate + tree. */
  dir: string;
  /** Content fingerprint of the whole non-ignored tree (the fallback key). */
  tree: string;
  /** Runtime fingerprint (Bun version, platform, arch). */
  environment: string;
  /** Recompute the tree before publishing or accepting results. */
  refreshTree?: () => string | null;
  /** Filesystem state observed with the initial content fingerprint. */
  observedTree?: string;
  /**
   * Per-file content hashes backing `tree`. Absent only when a caller injects a
   * synthetic tree (tests) - such a cache falls back to the whole tree for every
   * gate, since it cannot narrow.
   */
  hashes?: ReadonlyMap<string, string>;
}

/** `AUDIT_CACHE=0|false|off` disables reads and writes. */
export function cacheEnabled(raw: string | undefined = process.env.AUDIT_CACHE): boolean {
  if (raw === undefined) return true;
  return !['0', 'false', 'off'].includes(raw.trim().toLowerCase());
}

/** Hash every file's content, keyed by its repo-relative path. */
export function hashFiles(
  files: readonly string[],
  read: (path: string) => Uint8Array = (path) => readFileSync(path)
): Map<string, string> {
  const hashes = new Map<string, string>();
  for (const file of [...files].sort()) {
    hashes.set(file, new Bun.CryptoHasher('sha256').update(read(file)).digest('hex'));
  }
  return hashes;
}

/** Combine a path -> content-hash map into one order-independent digest. */
export function combineFingerprint(entries: Iterable<readonly [string, string]>): string {
  const hasher = new Bun.CryptoHasher('sha256');
  const sorted = [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [path, hash] of sorted) {
    hasher.update(path);
    hasher.update('\0');
    hasher.update(hash);
    hasher.update('\0');
  }
  return hasher.digest('hex');
}

/** Fingerprint a set of files by path + content. */
export function contentFingerprint(
  files: readonly string[],
  read: (path: string) => Uint8Array = (path) => readFileSync(path)
): string {
  return combineFingerprint(hashFiles(files, read));
}

/** Runtime identity: a Bun upgrade or a platform change is a cache miss. */
export function environmentFingerprint(): string {
  return [process.versions.bun ?? 'unknown-bun', process.platform, process.arch].join('|');
}

/** Detect writes even when a file is restored to its original contents. */
function repositoryState(files: readonly string[], hashes: ReadonlyMap<string, string>): string {
  return combineFingerprint(
    files.map((file) => {
      const stat = statSync(repoAbsolute(file));
      return [file, `${hashes.get(file)}:${stat.size}:${stat.mtimeMs}:${stat.ctimeMs}`] as const;
    })
  );
}

/** A repo-relative path prefix; `src/locales/` covers its subtree only. */
function matchesPrefix(file: string, prefix: string): boolean {
  return file === prefix || file.startsWith(prefix.endsWith('/') ? prefix : `${prefix}/`);
}

/**
 * Fingerprint exactly the files a gate depends on.
 *
 * A gate with no declaration (or a cache with no per-file hashes) uses the whole
 * tree. A declaration whose every prefix matches at least one file narrows to
 * `ALWAYS_INPUTS` + those roots; a prefix that matches nothing is treated as a
 * broken declaration and the gate falls back to the whole tree.
 */
export function gateInputFingerprint(cache: AuditCache, inputs?: readonly string[]): string {
  if (!inputs || inputs.length === 0 || cache.hashes === undefined) return cache.tree;
  const prefixes: readonly string[] = [...ALWAYS_INPUTS, ...inputs];
  const hashes = cache.hashes;

  for (const prefix of prefixes) {
    let matched = false;
    for (const file of hashes.keys()) {
      if (matchesPrefix(file, prefix)) {
        matched = true;
        break;
      }
    }
    if (!matched) return cache.tree;
  }

  const selected: Array<readonly [string, string]> = [];
  for (const [file, hash] of hashes) {
    if (prefixes.some((prefix) => matchesPrefix(file, prefix))) selected.push([file, hash]);
  }
  return combineFingerprint(selected);
}

/** One gate's key: chain identity + input fingerprint + runtime. */
export function auditCacheKey(input: {
  gate: string;
  args?: readonly string[];
  tree: string;
  environment: string;
  version?: number;
}): string {
  return new Bun.CryptoHasher('sha256')
    .update(
      JSON.stringify([
        input.version ?? AUDIT_CACHE_VERSION,
        input.gate,
        input.args ?? [],
        input.tree,
        input.environment,
      ])
    )
    .digest('hex');
}

/** Resolve `AUDIT_CACHE_DIR` against the repository root unless absolute. */
export function resolveAuditCacheDir(
  raw: string | undefined = process.env.AUDIT_CACHE_DIR
): string {
  const path = raw?.trim() || DEFAULT_AUDIT_CACHE_DIR;
  return isAbsolute(path) ? path : resolve(REPO_ROOT, path);
}

/**
 * Fingerprint the repository and build the cache descriptor.
 *
 * Returns null - meaning "run everything" - when caching is disabled or the
 * fingerprint cannot be computed: an unanswerable fingerprint is not evidence
 * that anything is unchanged.
 */
export function defaultAuditCache(): AuditCache | null {
  if (!cacheEnabled()) return null;
  try {
    const files = listRepoFiles();
    const hashes = hashFiles(files, (path) => readFileSync(repoAbsolute(path)));
    return {
      dir: resolveAuditCacheDir(),
      tree: combineFingerprint(hashes),
      environment: environmentFingerprint(),
      hashes,
      observedTree: repositoryState(files, hashes),
      refreshTree: () => {
        try {
          const currentFiles = listRepoFiles();
          const currentHashes = hashFiles(currentFiles, (path) => readFileSync(repoAbsolute(path)));
          return repositoryState(currentFiles, currentHashes);
        } catch {
          return null;
        }
      },
    };
  } catch {
    return null;
  }
}

/**
 * Stable, fixed-length prefix for a gate's entries.
 *
 * The gate's NAME cannot be the prefix: `check` is a prefix of every
 * `check-*` gate, so that gate's prune deleted the whole cache on write. A hash
 * of the full name has no such containment.
 */
function gateSlug(gate: string): string {
  return new Bun.CryptoHasher('sha256').update(gate).digest('hex').slice(0, 8);
}

/** Entry file for one gate + key: the key prefix makes older trees coexist. */
export function cachedVerdictPath(dir: string, gate: string, key: string): string {
  return resolve(dir, `${gateSlug(gate)}-${key.slice(0, 16)}.json`);
}

/**
 * Drop a gate's oldest entries once it has more than `AUDIT_CACHE_ENTRIES`.
 * Best-effort: a concurrent worker may have pruned the same file already.
 */
function pruneGateEntries(dir: string, gate: string): void {
  const prefix = `${gateSlug(gate)}-`;
  const entries = readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
    .flatMap((name) => {
      const file = resolve(dir, name);
      try {
        return [{ file, mtime: statSync(file).mtimeMs }];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.mtime - a.mtime);
  for (const stale of entries.slice(AUDIT_CACHE_ENTRIES)) {
    try {
      rmSync(stale.file);
    } catch {
      // Best-effort: the entry is already gone.
    }
  }
}

/** A write abandoned by a crashed run stops being anyone's business after this. */
const ABANDONED_TEMP_MS = 60 * 60 * 1000;

/**
 * Delete entries no current gate can ever read, and abandoned temp writes.
 *
 * An entry is dead when its file cannot be parsed, was written by another
 * `AUDIT_CACHE_VERSION`, or names a gate that is not in `liveGates` (removed or
 * renamed). Returns how many files were removed; an absent directory or an
 * unreadable file is not an error - cleanup is best-effort like the cache.
 *
 * The runner calls this once before the pool starts, so concurrent workers never
 * race the sweep. Deleting a file another process is about to read only causes
 * that process a cache MISS, never a wrong verdict.
 */
export function pruneStaleEntries(dir: string, liveGates: readonly string[]): number {
  const live = new Set(liveGates);
  let removed = 0;
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return 0;
  }
  for (const name of names) {
    const file = resolve(dir, name);
    if (name.endsWith('.tmp')) {
      try {
        if (Date.now() - statSync(file).mtimeMs > ABANDONED_TEMP_MS) {
          rmSync(file);
          removed += 1;
        }
      } catch {
        // Another process finished or removed it first.
      }
      continue;
    }
    if (!name.endsWith('.json')) continue;
    let dead = false;
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as { version?: number; gate?: unknown };
      dead =
        parsed.version !== AUDIT_CACHE_VERSION ||
        typeof parsed.gate !== 'string' ||
        !live.has(parsed.gate);
    } catch {
      dead = true; // unparseable entry can never serve a verdict
    }
    if (dead) {
      try {
        rmSync(file);
        removed += 1;
      } catch {
        // Already gone; nothing to count.
      }
    }
  }
  return removed;
}

/** A cached verdict for this exact key, or null on any miss. */
export function readCachedVerdict(dir: string, gate: string, key: string): string | null {
  try {
    const parsed = JSON.parse(readFileSync(cachedVerdictPath(dir, gate, key), 'utf8')) as {
      version?: number;
      gate?: unknown;
      key?: string;
      verdict?: unknown;
    };
    if (
      parsed.version !== AUDIT_CACHE_VERSION ||
      parsed.gate !== gate ||
      parsed.key !== key ||
      typeof parsed.verdict !== 'string'
    ) {
      return null;
    }
    return parsed.verdict;
  } catch {
    return null; // absent, unreadable or malformed cache is a MISS
  }
}

/** Persist a passing verdict atomically; failure to write is ignored. */
export function writeCachedVerdict(dir: string, gate: string, key: string, verdict: string): void {
  try {
    mkdirSync(dir, { recursive: true });
    const target = cachedVerdictPath(dir, gate, key);
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(temp, JSON.stringify({ version: AUDIT_CACHE_VERSION, gate, key, verdict }));
    renameSync(temp, target);
    pruneGateEntries(dir, gate);
  } catch {
    // Best-effort by design: an unwritable cache means the gate re-runs, never
    // that the audit fails or that a stale verdict is trusted.
  }
}
