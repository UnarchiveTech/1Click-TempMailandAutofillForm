/**
 * The audit runner's contract: ONE invocation reports EVERY failing gate.
 *
 * `bun run audit` used to be an `&&` list, so the first failing gate ended the
 * run and everything after it went unasked - one undocumented storage key hid
 * twenty green gates, and finding the rest cost a fix-and-rerun cycle each. The
 * runner exists to answer "here is everything that is broken", and that behavior
 * is only worth anything if it cannot silently regress: a `return` in the loop,
 * a `break`, or a re-added early exit would all look like a working audit while
 * restoring the exact failure being fixed.
 *
 * These tests therefore drive a chain whose gates FAIL - the state the old list
 * could not represent - through the injected `exec`/`write` seam, and assert
 * that every gate still ran, that every failure was reported (not only the
 * first), and that the exit code is 1 whenever any gate failed.
 */
import { describe, expect, it } from 'bun:test';
import {
  AUDIT_GATES,
  type AuditGate,
  commandOf,
  DEFAULT_AUDIT_CONCURRENCY,
  type GateResult,
  MAX_AUDIT_CONCURRENCY,
  main,
  mainAsync,
  resolveAuditConcurrency,
  runGates,
  runGatesPooled,
} from '../../../../scripts/checks/audit';
import { listRepoFiles } from '../../../../scripts/lib/source-files';

/** A gate with no extra args. */
function gate(name: string): AuditGate {
  return { name };
}

/** Swallow the report when a test only cares about the verdict. */
const silent = (): void => {};

interface Chain {
  exec: (argv: string[]) => GateResult;
  /** Every gate argv the runner asked for, in the order it asked. */
  invoked: string[][];
}

/**
 * A fake chain: `failing` maps a gate name to its exit status (absent = pass).
 * Every failure prints one line to stdout so a report can be checked for it.
 */
function chainOf(failing: Record<string, number> = {}): Chain {
  const invoked: string[][] = [];
  const exec = (argv: string[]): GateResult => {
    invoked.push(argv);
    const name = argv[1] ?? '';
    const status = failing[name];
    if (status !== undefined && status !== 0) {
      return { status, stdout: `${name}: finding\n`, stderr: '' };
    }
    return { status: 0, stdout: `${name}: ok\n`, stderr: '' };
  };
  return { exec, invoked };
}

/** The gate names a chain actually asked for, in order. */
function invokedNames(chain: Chain): string[] {
  return chain.invoked.map((argv) => argv[1] ?? '');
}

describe('audit runner - a failing gate never ends the run', () => {
  it('invokes every gate, in order, when an early one fails', () => {
    const gates = [gate('a'), gate('b'), gate('c'), gate('d')];
    const chain = chainOf({ b: 1 });

    const failures = runGates(gates, chain.exec, silent);

    expect(invokedNames(chain)).toEqual(['a', 'b', 'c', 'd']);
    expect(failures.map((f) => f.name)).toEqual(['b']);
  });

  it('reports EVERY failing gate, not only the first', () => {
    const gates = [gate('a'), gate('b'), gate('c'), gate('d')];
    const chain = chainOf({ a: 1, c: 2, d: 1 });

    const failures = runGates(gates, chain.exec, silent);

    expect(failures.map((f) => f.name)).toEqual(['a', 'c', 'd']);
    expect(invokedNames(chain)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('still runs the whole chain when EVERY gate fails', () => {
    const gates = [gate('a'), gate('b'), gate('c')];
    const chain = chainOf({ a: 1, b: 1, c: 1 });

    const failures = runGates(gates, chain.exec, silent);

    expect(failures).toHaveLength(3);
    expect(invokedNames(chain)).toEqual(['a', 'b', 'c']);
  });

  it('passes the gate args through to the invoked script', () => {
    const chain = chainOf();

    runGates([{ name: 'audit-z-layers', args: ['--strict'] }], chain.exec, silent);

    expect(chain.invoked).toEqual([['run', 'audit-z-layers', '--strict']]);
  });
});

describe('audit runner - the report', () => {
  it('names every failed gate and returns exit code 1', () => {
    const gates = [gate('a'), gate('b'), gate('c'), gate('d')];
    const chain = chainOf({ b: 1, d: 3 });
    const report: string[] = [];

    const code = main({ gates, exec: chain.exec, write: (text) => report.push(text) });
    const printed = report.join('');

    expect(code).toBe(1);
    expect(printed).toContain('2 of 4 gate(s) failed');
    expect(printed).toContain('bun run b');
    expect(printed).toContain('bun run d');
    // The failure SUMMARY (its entries are indented two spaces) lists the
    // failures only - a passing gate still gets its own header above.
    expect(printed).not.toContain('\n  bun run a\n');
    expect(printed).not.toContain('\n  bun run c\n');
    expect(printed).toContain('✓ a: ok');
  });

  it('returns exit code 0 and reports the pass count when nothing fails', () => {
    const gates = [gate('a'), gate('b')];
    const chain = chainOf();
    const report: string[] = [];

    const code = main({ gates, exec: chain.exec, write: (text) => report.push(text) });

    expect(code).toBe(0);
    expect(report.join('')).toContain('✓ audit passed - 2/2 gates');
  });

  it("summarises a passing gate by ITS output, not bun's stderr echo", () => {
    const report: string[] = [];

    runGates(
      [gate('a')],
      () => ({ status: 0, stdout: 'All fine.\n', stderr: '$ bun run a\n' }),
      (text) => report.push(text)
    );
    const printed = report.join('');

    expect(printed).toContain('✓ All fine.');
    expect(printed).not.toContain('✓ $ bun run a');
  });

  it('falls back to stderr for a gate that prints nothing to stdout, then to (no output)', () => {
    const stderrOnly: string[] = [];
    runGates(
      [gate('a')],
      () => ({ status: 0, stdout: '', stderr: 'only on stderr\n' }),
      (text) => stderrOnly.push(text)
    );
    expect(stderrOnly.join('')).toContain('✓ only on stderr');

    const silentGate: string[] = [];
    runGates(
      [gate('a')],
      () => ({ status: 0, stdout: '', stderr: '' }),
      (text) => silentGate.push(text)
    );
    expect(silentGate.join('')).toContain('✓ (no output)');
  });

  it("prints a failing gate's FULL output and its args in the label", () => {
    const report: string[] = [];

    runGates(
      [{ name: 'audit-z-layers', args: ['--strict'] }],
      () => ({ status: 1, stdout: 'finding on stdout\n', stderr: 'finding on stderr\n' }),
      (text) => report.push(text)
    );
    const printed = report.join('');

    expect(printed).toContain('── bun run audit-z-layers --strict');
    expect(printed).toContain('finding on stdout');
    expect(printed).toContain('finding on stderr');
    expect(printed).toContain('✗ FAILED (exit 1)');
  });

  it('reads a killed gate (null status) as a failure, not a pass', () => {
    const report: string[] = [];

    const failures = runGates(
      [gate('a')],
      () => ({ status: null, stdout: '', stderr: '' }),
      (text) => report.push(text)
    );

    expect(failures.map((f) => f.name)).toEqual(['a']);
    expect(report.join('')).toContain('✗ FAILED (exit signal)');
  });
});

interface AsyncChain {
  exec: (argv: string[]) => Promise<GateResult>;
  /** Gate names in the order they were STARTED. */
  readonly invoked: string[];
  /** The largest number of gates that were running at the same time. */
  readonly maxInFlight: number;
  /** The largest number of gates that EVER ran at the same time. */
  readonly peakInFlight: number;
}

/** An async chain with per-gate delays, so completion order can be inverted. */
function asyncChainOf(
  failing: Record<string, number> = {},
  delays: Record<string, number> = {},
  throwFor = ''
): AsyncChain {
  const invoked: string[] = [];
  let inFlight = 0;
  let peakInFlight = 0;
  const exec = async (argv: string[]): Promise<GateResult> => {
    const name = argv[1] ?? '';
    invoked.push(name);
    inFlight += 1;
    peakInFlight = Math.max(peakInFlight, inFlight);
    await new Promise((resolve) => setTimeout(resolve, delays[name] ?? 0));
    inFlight -= 1;
    if (name === throwFor) throw new Error(`${name} exploded`);
    const status = failing[name];
    if (status !== undefined && status !== 0) {
      return { status, stdout: `${name}: finding\n`, stderr: '' };
    }
    return { status: 0, stdout: `${name}: ok\n`, stderr: '' };
  };
  return {
    exec,
    get invoked() {
      return invoked;
    },
    get maxInFlight() {
      return peakInFlight;
    },
    get peakInFlight() {
      return peakInFlight;
    },
  };
}

describe('audit runner - the parallel chain', () => {
  it('prints every gate in chain order even when later gates finish first', async () => {
    const gates = [gate('a'), gate('b'), gate('c')];
    const chain = asyncChainOf({}, { a: 40, b: 10, c: 1 });
    const report: string[] = [];

    const failures = await runGatesPooled(gates, chain.exec, (text) => report.push(text), 3);
    const printed = report.join('');

    expect(failures).toEqual([]);
    expect(printed.indexOf('── bun run a')).toBeLessThan(printed.indexOf('── bun run b'));
    expect(printed.indexOf('── bun run b')).toBeLessThan(printed.indexOf('── bun run c'));
    // c finished long before a, but its block still prints after a's.
    expect(printed.indexOf('✓ c: ok')).toBeGreaterThan(printed.indexOf('✓ a: ok'));
  });

  it('never has more than the configured number of gates in flight', async () => {
    const gates = ['a', 'b', 'c', 'd', 'e', 'f'].map(gate);
    const chain = asyncChainOf({}, Object.fromEntries(gates.map((g) => [g.name, 20])));

    const failures = await runGatesPooled(gates, chain.exec, () => {}, 2);

    expect(failures).toEqual([]);
    expect(chain.invoked).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(chain.maxInFlight).toBe(2);
  });

  it('starts one gate at a time at concurrency 1, in order', async () => {
    const gates = [gate('a'), gate('b'), gate('c')];
    const chain = asyncChainOf({}, { a: 15, b: 5, c: 1 });

    await runGatesPooled(gates, chain.exec, () => {}, 1);

    expect(chain.invoked).toEqual(['a', 'b', 'c']);
    expect(chain.maxInFlight).toBe(1);
  });

  it('reports EVERY failing gate and returns exit code 1', async () => {
    const gates = ['a', 'b', 'c', 'd'].map(gate);
    const chain = asyncChainOf({ b: 1, d: 2 }, { a: 30, b: 1, c: 1, d: 1 });
    const report: string[] = [];

    const code = await mainAsync({
      gates,
      exec: chain.exec,
      concurrency: 4,
      write: (text) => report.push(text),
    });
    const printed = report.join('');

    expect(code).toBe(1);
    expect(printed).toContain('2 of 4 gate(s) failed');
    expect(printed).toContain('bun run b');
    expect(printed).toContain('bun run d');
    expect(printed).toContain('✓ a: ok');
    expect(printed).toContain('✓ c: ok');
  });

  it('keeps going when an executor throws and reports that gate as failed', async () => {
    const gates = [gate('a'), gate('b'), gate('c')];
    const chain = asyncChainOf({}, { a: 10, b: 1, c: 1 }, 'b');
    const report: string[] = [];

    const failures = await runGatesPooled(gates, chain.exec, (text) => report.push(text), 3);

    expect(failures.map((f) => f.name)).toEqual(['b']);
    expect(chain.invoked).toEqual(['a', 'b', 'c']);
    expect(report.join('')).toContain('executor threw: b exploded');
  });

  it('handles an empty chain and a width larger than the chain', async () => {
    expect(
      await runGatesPooled(
        [],
        async () => ({ status: 0, stdout: '', stderr: '' }),
        () => {}
      )
    ).toEqual([]);

    const chain = asyncChainOf({}, { a: 5 });
    await runGatesPooled([gate('a')], chain.exec, () => {}, 99);
    expect(chain.invoked).toEqual(['a']);
  });
});

describe('audit runner - concurrency configuration', () => {
  it('defaults to the measured width, capped by the machine cores', () => {
    // CI exports AUDIT_CONCURRENCY, which `undefined` would fall back to.
    const configured = process.env.AUDIT_CONCURRENCY;
    delete process.env.AUDIT_CONCURRENCY;
    try {
      expect(DEFAULT_AUDIT_CONCURRENCY).toBe(4);
      expect(resolveAuditConcurrency(undefined, 8)).toBe(4);
      expect(resolveAuditConcurrency('', 2)).toBe(2);
      expect(resolveAuditConcurrency(undefined, 1)).toBe(1);
    } finally {
      if (configured !== undefined) process.env.AUDIT_CONCURRENCY = configured;
    }
  });

  it('honours an explicit value and refuses absurd or zero widths', () => {
    expect(resolveAuditConcurrency('1', 8)).toBe(1);
    expect(resolveAuditConcurrency('2', 8)).toBe(2);
    expect(resolveAuditConcurrency('16', 8)).toBe(MAX_AUDIT_CONCURRENCY);
    expect(resolveAuditConcurrency('0', 8)).toBe(4);
    expect(resolveAuditConcurrency('-3', 8)).toBe(4);
    expect(resolveAuditConcurrency('many', 8)).toBe(4);
  });
});

describe('audit runner - the chain itself', () => {
  it('declares only repo-relative roots that match real files', () => {
    // A declaration that matches nothing silently degrade to the whole tree at
    // runtime; this keeps the map honest instead.
    const files = listRepoFiles();
    for (const gate of AUDIT_GATES) {
      for (const input of gate.inputs ?? []) {
        expect(input.startsWith('/')).toBe(false);
        // One leading `../` reaches the checkout's docs and workflows; no other climbing.
        expect(input.replace(/^\.\.\//, '').includes('..')).toBe(false);
        expect(/[*?]/.test(input)).toBe(false);
        const matches = files.some((file) =>
          input.endsWith('/')
            ? file.startsWith(input)
            : file === input || file.startsWith(`${input}/`)
        );
        expect(matches).toBe(true);
      }
    }
  });

  it('is a non-empty list of uniquely named gates', () => {
    const names = AUDIT_GATES.map((g) => g.name);

    expect(names.length).toBeGreaterThan(20);
    expect(names.every((name) => name.length > 0)).toBe(true);
    expect(new Set(names).size).toBe(names.length);
  });

  it('runs the repository-wide lint LAST, after the gates it re-verifies', () => {
    // `check` (biome) is the final step everywhere else in the repo, and the
    // pre-commit hook's auto-fix relies on it seeing the whole tree last.
    expect(AUDIT_GATES[AUDIT_GATES.length - 1]?.name).toBe('check');
  });

  it('spells each gate as the command the developer runs by hand', () => {
    expect(commandOf({ name: 'check' })).toEqual({
      label: 'bun run check',
      argv: ['run', 'check'],
    });
    expect(commandOf({ name: 'check-i18n-fit', args: ['--strict'] })).toEqual({
      label: 'bun run check-i18n-fit --strict',
      argv: ['run', 'check-i18n-fit', '--strict'],
    });
  });
});
