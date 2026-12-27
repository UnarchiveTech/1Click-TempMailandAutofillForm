/**
 * test-all.ts - build every target once, then run all browser suites at the
 * same time, headless.
 *
 * Each suite gets its own demo-server port, output folder and log under
 * .wxt/test-all/. The clipboard-isolation spec is left out of the Chrome suite
 * because it always opens windows.
 *
 * Run: bun run test:all
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { e2eWorkers } from './e2e-workers';

const root = path.resolve(import.meta.dir, '../../extension');
const logs = path.join(root, '.wxt', 'test-all');
mkdirSync(logs, { recursive: true });

const workers = e2eWorkers();
const half = Math.max(1, Math.floor(workers / 2));

async function run(name: string, args: string[], env: Record<string, string> = {}) {
  const started = Date.now();
  const log = path.join(logs, `${name}.log`);
  const child = Bun.spawn(['bun', 'run', ...args], {
    cwd: root,
    env: { E2E_NATIVE_HEADLESS: '1', MOZ_HEADLESS: '1', ...process.env, ...env },
    stdout: Bun.file(log),
    stderr: Bun.file(`${log}.err`),
  });
  const code = await child.exited;
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`${code === 0 ? '✓' : '✗'} ${name} (${seconds}s) - ${path.relative(root, log)}`);
  return code === 0;
}

const output = (name: string) => `--output=${path.join(logs, `results-${name}`)}`;

// Builds share .wxt, so they run one after another.
for (const target of ['chrome', 'firefox', 'safari', 'web-demo']) {
  if (!(await run(`build-${target}`, [`build:${target}`]))) process.exit(1);
}

console.log(`Running all browser suites in parallel (${workers} workers for this machine)`);
const results = await Promise.all([
  run('chrome', ['test:e2e', '--grep-invert', 'clipboard-isolation', output('chrome')], {
    DEMO_PORT: '5173',
    E2E_WORKERS: String(half),
  }),
  run('mirror', ['test:e2e:mirror'], { DEMO_PORT: '5175', E2E_WORKERS: String(workers) }),
  run('webkit', ['test:e2e:webkit', output('webkit')], { DEMO_PORT: '5176' }),
  run('web-demo', ['test:web-demo', output('web-demo')], { E2E_WORKERS: String(half) }),
  run('firefox', ['test:e2e:firefox']),
]);
process.exit(results.every(Boolean) ? 0 : 1);
