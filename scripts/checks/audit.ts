/**
 * audit.ts - the runner behind `bun run audit`.
 *
 * WHY A RUNNER. The chain used to be one `&&` list in package.json, so the
 * FIRST failing gate ended the run and every gate after it was never asked: one
 * undocumented storage key hid twenty green gates behind it, and the only way to
 * learn what else was wrong was to fix that finding and re-run the whole
 * minutes-long chain. The audit answered "something is broken" and would not
 * answer "here is everything that is broken".
 *
 * This runner runs EVERY gate and prints each verdict: a passing gate's own last
 * line, a failing gate's full output. It ends with the list of failures. The exit
 * code is 1 when any gate failed (0 otherwise), so CI, the pre-commit hook and
 * `bun run all` keep exactly the same contract - the difference is only that one
 * run now reports every finding instead of the first.
 *
 * CONCURRENCY. Every gate is its own `bun` process and they are all read-only
 * checks, so they can overlap: the chain defaulted to one-at-a-time and spent
 * most of its wall time waiting on startup and file reads that do not conflict.
 * `mainAsync` runs up to `AUDIT_CONCURRENCY` gates at once (default 4, or the
 * machine's core count when that is lower) and BUFFERS each gate's output until
 * every earlier gate has been printed, so the report is byte-for-byte the same
 * order as the sequential chain - a failure is still reported in its gate's
 * place, and the summary still names every failure. `AUDIT_CONCURRENCY=1` gives
 * the old one-at-a-time behaviour; a small CI runner can set 2.
 *
 * The parallel runner deliberately keeps the `runGates` sequential path (and
 * `main`) intact: it is the reference the pooled version's ordering and report
 * tests are checked against, and a caller that injects a synchronous executor
 * keeps working unchanged.
 *
 * CACHE. `mainAsync` fingerprints every non-ignored file once and remembers each
 * PASSING gate against the files IT reads (`scripts/checks/audit-cache.ts`), so a repeat
 * run on an unchanged tree reports the cached verdicts immediately and a
 * single-file edit re-runs only the gates that declare that file's root. A gate's
 * `inputs` is a declaration of its roots; a gate without one falls back to the
 * whole-tree fingerprint, which is the conservative default. Every declared gate
 * also depends on `scripts/` (its logic and baselines), `package.json`,
 * `bun.lock` and `.gitignore`. Failures are never cached, and the two gates whose
 * verdict depends on something other than repository content
 * (`check-change-notes`, `check-branch-protection`) always run. Before the pool
 * starts, the runner sweeps entries no live gate can read (removed gates, older
 * cache versions, corrupt files), so the directory cannot accumulate dead files.
 * `AUDIT_CACHE=0` disables it, and the sequential `main` path never consults it.
 *
 * `AUDIT_GATES` is the membership list. It is also the oracle
 * `tests/unit/scripts/source-files.test.ts` resolves (each entry must be a
 * package.json script that invokes a `.ts` file under `scripts/`, checked there), so a
 * gate added - or renamed - here cannot slip past the "every gate uses the
 * shared lister" rule without failing that test.
 *
 * `runGates` / `runGatesPooled` / `main` / `mainAsync` take their executor and
 * output sink as parameters, so `tests/unit/scripts/audit-runner.test.ts` can
 * drive a chain whose gates FAIL - the exact state the old `&&` list could not
 * represent - and assert that every one of them still ran and every one of them
 * was reported. Without that seam the resilience would be a claim nobody could
 * check.
 *
 * Usage: `bun ../scripts/checks/audit.ts` (or `bun run audit`).
 * Concurrency: `AUDIT_CONCURRENCY=2 bun run audit`.
 */
import { spawn, spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { REPO_ROOT } from '../lib/source-files';
import {
  type AuditCache,
  auditCacheKey,
  defaultAuditCache,
  gateInputFingerprint,
  isCacheableGate,
  pruneStaleEntries,
  readCachedVerdict,
  writeCachedVerdict,
} from './audit-cache';

export interface AuditGate {
  /** The package.json script name, run as `bun run <name>`. */
  name: string;
  /** Extra arguments the chain passes to that script. */
  args?: readonly string[];
  /**
   * Repo-relative roots this gate reads (`src/`, `src/locales/`, `tests/`), used
   * to key its cached verdict. Omitting it keys the gate on the WHOLE tree, the
   * conservative default; a declaration is a review duty - add a root whenever
   * the gate starts reading one. `scripts/`, `package.json`, `bun.lock` and
   * `.gitignore` are always included by the cache.
   */
  inputs?: readonly string[];
}

/** One gate's exit status and output, as the runner reads it. */
export interface GateResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** Runs one gate's argv and reports how it ended. */
export type GateExec = (argv: string[]) => GateResult;

/** Runs one gate's argv asynchronously; the parallel runner's seam. */
export type GateExecAsync = (argv: string[]) => Promise<GateResult>;

/** How much of a pooled run was served from the cache. */
export interface AuditStats {
  cached: number;
  executed: number;
}

/** Where the runner's report goes (stdout by default; a test passes a collector). */
export type WriteSink = (text: string) => void;

/** The default pool width; measured optimum for this chain on a laptop. */
export const DEFAULT_AUDIT_CONCURRENCY = 4;

/** Upper bound so a typo cannot start dozens of Bun processes at once. */
export const MAX_AUDIT_CONCURRENCY = 8;

/**
 * Resolve the pool width from `AUDIT_CONCURRENCY`.
 *
 * Unset, empty or unparseable means the default, capped by the machine's cores
 * so a 2-core CI runner does not oversubscribe itself. Explicit values are
 * honoured up to `MAX_AUDIT_CONCURRENCY`; 0 and negatives are mistakes, not a
 * request to run nothing, so they fall back to the default.
 */
export function resolveAuditConcurrency(
  raw: string | undefined = process.env.AUDIT_CONCURRENCY,
  cores: number = availableParallelism()
): number {
  const fallback = Math.max(1, Math.min(DEFAULT_AUDIT_CONCURRENCY, cores));
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (parsed < 1) return fallback;
  return Math.min(parsed, MAX_AUDIT_CONCURRENCY);
}

/**
 * Every gate, in the order the chain has always run them.
 *
 * Membership changes go here (not in package.json): the pre-commit hook, CI and
 * `bun run all` all reach the gates only through this list.
 */
export const AUDIT_GATES: readonly AuditGate[] = [
  { name: 'check-storage-namespace-drift', inputs: ['src/'] },
  { name: 'check-storage-rmw', inputs: ['src/'] },
  { name: 'check-storage-writes', inputs: ['src/'] },
  { name: 'check-change-notes' },
  // Reads providers.jsonc and the provider-validation module, which pulls in
  // shared src modules - left on the whole-tree fallback rather than risk a gap.
  { name: 'check-providers' },
  { name: 'check-hardcoded-english', inputs: ['src/', 'public/', 'tests/fixtures/demo-pages/'] },
  { name: 'check-layer-tokens', inputs: ['src/'] },
  { name: 'check-state-layers', inputs: ['src/'] },
  { name: 'check-ui-typography', inputs: ['src/ui/'] },
  { name: 'check-pseudo-overlays', inputs: ['src/', '../engineering/docs/', '../docs/content/'] },
  { name: 'check-avatar-sizes', inputs: ['src/'] },
  { name: 'check-icon-references', inputs: ['src/'] },
  { name: 'check-vocabulary-fields', inputs: ['src/'] },
  { name: 'audit-z-layers', args: ['--strict'], inputs: ['src/'] },
  { name: 'check-translations', inputs: ['src/locales/'] },
  { name: 'check-terminology-drift', inputs: ['src/locales/'] },
  // Scans every code file in the repo (src, tests, scripts) to prove a key is
  // unused, so it keeps the whole-tree fallback.
  { name: 'check-unused-locales' },
  { name: 'check-locale-key-references', inputs: ['src/', 'tests/'] },
  { name: 'check-plural-keys', inputs: ['src/'] },
  { name: 'check-background-locales', inputs: ['src/'] },
  {
    name: 'check-locale-messages',
    inputs: ['src/locales/', 'public/_locales/', 'store-listing/', 'wxt.config.ts'],
  },
  { name: 'check-message-types', inputs: ['src/', 'public/'] },
  { name: 'check-mock-restore', inputs: ['tests/'] },
  { name: 'check-branch-protection' },
  { name: 'check-suppressions', inputs: ['src/', 'tests/', '../demo/', '../docs/'] },
  { name: 'check-stale-caches', inputs: ['src/'] },
  { name: 'check-undo-guards', inputs: ['src/'] },
  { name: 'check-i18n-fit', args: ['--strict'], inputs: ['src/locales/'] },
  // Compares a generated preview module against its sources through the browser
  // fitting harness; the root set lives there, not here.
  { name: 'check-responsive-button-layout-module' },
  { name: 'check-mirror-locales', inputs: ['src/locales/'] },
  { name: 'check-version-parity', inputs: ['src/utils/', '../.github/workflows/release.yml'] },
  // Resolves tsconfig against the whole tree, so it keeps the fallback key.
  { name: 'check-tsconfig-coverage' },
  { name: 'check' },
];

/** How one gate is spelled and invoked. */
export function commandOf(gate: AuditGate): { label: string; argv: string[] } {
  return {
    label: `bun run ${gate.name}${gate.args ? ` ${gate.args.join(' ')}` : ''}`,
    argv: ['run', gate.name, ...(gate.args ?? [])],
  };
}

/** A gate's own verdict: the last non-empty line it printed ('' if silent). */
function verdictLine(output: string): string {
  const lines = output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines[lines.length - 1] ?? '';
}

/** The real executor: this run's bun binary, no PATH lookup, same cwd/env. */
export function spawnGate(argv: string[]): GateResult {
  const result = spawnSync(process.execPath, argv, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env: process.env,
  });
  return {
    status: result.status,
    stdout: String(result.stdout ?? ''),
    stderr: String(result.stderr ?? ''),
  };
}

/** The parallel executor: same binary/cwd/env, resolved on `close`. */
export function spawnGateAsync(argv: string[]): Promise<GateResult> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, argv, {
      cwd: REPO_ROOT,
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', (error) => {
      resolve({ status: null, stdout, stderr: `${stderr}${String(error)}\n` });
    });
    child.on('close', (status) => {
      resolve({ status, stdout, stderr });
    });
  });
}

/**
 * Print one gate's block and say whether it failed.
 *
 * Passing gates are summarised by what THEY printed (stdout first): bun echoes
 * the invoked command on stderr, which would otherwise become the "verdict".
 */
function writeGateResult(gate: AuditGate, result: GateResult, write: WriteSink): boolean {
  const { label } = commandOf(gate);
  write(`\n── ${label}\n`);
  if (result.status === 0) {
    const verdict = verdictLine(result.stdout) || verdictLine(result.stderr) || '(no output)';
    write(`   ✓ ${verdict}\n`);
    return false;
  }
  write(`${result.stdout}${result.stderr}\n   ✗ FAILED (exit ${result.status ?? 'signal'})\n`);
  return true;
}

/**
 * Run EVERY gate in order and return the ones that failed - a failure never
 * ends the loop, which is the whole point of this file.
 */
export function runGates(
  gates: readonly AuditGate[],
  exec: GateExec,
  write: WriteSink
): AuditGate[] {
  const failures: AuditGate[] = [];

  for (const gate of gates) {
    const { argv } = commandOf(gate);
    if (writeGateResult(gate, exec(argv), write)) failures.push(gate);
  }

  return failures;
}

/**
 * Run the chain through a pool of `concurrency` gates at once, printing each
 * gate's block only once every earlier gate has been printed.
 *
 * Two properties matter and both are tested: every gate is started even when one
 * fails, and the report's order is the chain's order regardless of which gate
 * finishes first. Buffering is per gate, not whole-run, so a slow first gate
 * delays only the report after it - work on later gates is not repeated.
 *
 * An executor rejection is reported as that gate's failure (exit `signal`) and
 * the chain continues: an `AUDIT_GATES` entry pointing at a broken script must
 * not take the other gates' verdicts down with it.
 */
export async function runGatesPooled(
  gates: readonly AuditGate[],
  exec: GateExecAsync,
  write: WriteSink,
  concurrency: number = DEFAULT_AUDIT_CONCURRENCY,
  cache: AuditCache | null = null,
  stats: AuditStats = { cached: 0, executed: 0 }
): Promise<AuditGate[]> {
  if (gates.length === 0) return [];
  const width = Math.max(1, Math.min(Math.floor(concurrency) || 1, gates.length));
  const results: Array<GateResult | undefined> = new Array(gates.length);
  const cachedVerdicts: Array<string | undefined> = new Array(gates.length);
  const failures: AuditGate[] = [];
  let next = 0;
  let flushed = 0;
  const pending: Array<{ gate: string; key: string; verdict: string }> = [];

  const flush = (): void => {
    while (flushed < gates.length) {
      const result = results[flushed];
      if (!result) return;
      const gate = gates[flushed];
      const cached = cachedVerdicts[flushed];
      if (cached !== undefined) {
        write(`\n── ${commandOf(gate).label}\n   ⏭ cached - ${cached}\n`);
      } else if (writeGateResult(gate, result, write)) {
        failures.push(gate);
      }
      flushed += 1;
    }
  };

  const worker = async (): Promise<void> => {
    while (next < gates.length) {
      const index = next;
      next += 1;
      const gate = gates[index];
      const key =
        cache && isCacheableGate(gate.name)
          ? auditCacheKey({
              gate: gate.name,
              args: gate.args,
              tree: gateInputFingerprint(cache, gate.inputs),
              environment: cache.environment,
            })
          : null;
      const cached = key && cache ? readCachedVerdict(cache.dir, gate.name, key) : null;
      if (cached !== null) {
        cachedVerdicts[index] = cached;
        results[index] = { status: 0, stdout: '', stderr: '' };
        stats.cached += 1;
        flush();
        continue;
      }

      stats.executed += 1;
      let result: GateResult;
      try {
        result = await exec(commandOf(gate).argv);
      } catch (error) {
        result = {
          status: null,
          stdout: '',
          stderr: `executor threw: ${error instanceof Error ? error.message : String(error)}\n`,
        };
      }
      if (key && cache && result.status === 0) {
        pending.push({
          gate: gate.name,
          key,
          verdict: verdictLine(result.stdout) || verdictLine(result.stderr) || 'passed',
        });
      }
      results[index] = result;
      flush();
    }
  };

  await Promise.all(Array.from({ length: width }, worker));
  if (cache?.refreshTree && cache.refreshTree() !== (cache.observedTree ?? cache.tree)) {
    write(
      '\nAudit inputs changed during the run or could not be rechecked. Run the audit again.\n'
    );
    if (failures.length === 0) failures.push({ name: 'audit-inputs-changed' });
    return failures;
  }
  if (cache) {
    for (const entry of pending)
      writeCachedVerdict(cache.dir, entry.gate, entry.key, entry.verdict);
  }
  return failures;
}

/** Shared report tail, so both runners print the same summary. */
function writeSummary(
  gates: readonly AuditGate[],
  failures: readonly AuditGate[],
  startedAt: number,
  write: WriteSink,
  suffix = ''
): number {
  const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
  const passed = gates.length - failures.length;
  if (failures.length === 0) {
    write(`\n✓ audit passed - ${passed}/${gates.length} gates in ${elapsed}s${suffix}\n`);
    return 0;
  }
  write(
    `\n✗ audit failed - ${failures.length} of ${gates.length} gate(s) failed in ${elapsed}s${suffix}:\n`
  );
  for (const gate of failures) write(`  ${commandOf(gate).label}\n`);
  write('\nEach failure prints its own findings above. Fixing one does not hide the rest.\n');
  return 1;
}

/** The chain's options - all three have a working default (the real chain). */
export interface AuditRunOptions {
  gates?: readonly AuditGate[];
  exec?: GateExec;
  write?: WriteSink;
}

/** The parallel chain's options. */
export interface AsyncAuditRunOptions {
  gates?: readonly AuditGate[];
  exec?: GateExecAsync;
  write?: WriteSink;
  /** Pool width; defaults to `resolveAuditConcurrency()` (env + cores). */
  concurrency?: number;
  /**
   * Verdict cache. Omitted means the repository-wide default - but only for the
   * real chain; a caller supplying its own `gates` gets no cache unless it
   * passes one (so tests and alternate chains cannot write into `.cache/audit`).
   * `null` disables. `AUDIT_CACHE=0` has the same effect as null.
   */
  cache?: AuditCache | null;
}

/**
 * Run the chain sequentially and report it. Returns the process exit code (1 if
 * any gate failed) rather than exiting, so the CLI entry below keeps owning
 * `exit` and a test can read the verdict instead of dying on it.
 */
export function main(options: AuditRunOptions = {}): number {
  const gates = options.gates ?? AUDIT_GATES;
  const exec = options.exec ?? spawnGate;
  const write: WriteSink = options.write ?? ((text) => process.stdout.write(text));
  const started = Date.now();

  const failures = runGates(gates, exec, write);
  return writeSummary(gates, failures, started, write);
}

/**
 * Run the chain through the pool and report it, with the same verdicts, order
 * and summary as `main`. The default width is `AUDIT_CONCURRENCY`, capped by
 * the machine's cores when unset.
 */
export async function mainAsync(options: AsyncAuditRunOptions = {}): Promise<number> {
  const gates = options.gates ?? AUDIT_GATES;
  const exec = options.exec ?? spawnGateAsync;
  const write: WriteSink = options.write ?? ((text) => process.stdout.write(text));
  const concurrency = options.concurrency ?? resolveAuditConcurrency();
  const cache =
    options.cache === undefined ? (options.gates ? null : defaultAuditCache()) : options.cache;
  // Only the real chain knows which gates are live; a caller running its own
  // subset must not delete entries the real chain still owns.
  if (cache && options.gates === undefined) {
    pruneStaleEntries(
      cache.dir,
      AUDIT_GATES.map((gate) => gate.name)
    );
  }
  const stats: AuditStats = { cached: 0, executed: 0 };
  const started = Date.now();

  const failures = await runGatesPooled(gates, exec, write, concurrency, cache, stats);
  const cachedNote = stats.cached > 0 ? `, ${stats.cached} cached` : '';
  return writeSummary(
    gates,
    failures,
    started,
    write,
    ` (concurrency ${concurrency}${cachedNote})`
  );
}

// CLI entry only - the ratchet test and the runner test import from here.
if (import.meta.main) process.exit(await mainAsync());
