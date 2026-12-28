/**
 * e2e-cached.ts - run the Chrome Playwright suite, skipping test files that
 * already passed with byte-identical inputs.
 *
 *   bun run test:e2e:cached              every test file
 *   bun run test:e2e:cached settings     only files whose path contains "settings"
 *   E2E_CACHE=0 bun run test:e2e:cached  ignore the cache and run everything
 *
 * A file's key covers the built extension, the sources tests import, every
 * non-spec file under tests/, the demo pages, scripts, config, lockfile,
 * runtime, E2E_* settings and the file itself. So a source change reruns
 * everything; only a change to one spec (or to docs) narrows the run.
 *
 * Only a first-try pass is remembered: failures and flaky passes run again.
 * CI always runs everything. Build first, as with `bun run test:e2e`.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ignoredScreenshotSpecs } from '../../extension/tests/e2e/screenshot-policy';
import { combineFingerprint, contentFingerprint } from '../checks/audit-cache';

const ROOT = resolve(import.meta.dir, '../../extension');
const BUILD = '.output/chrome-mv3';
const STORE = '.cache/e2e/passed.json';
const REPORT = '.cache/e2e/report.json';
const SPEC = /\.e2e\.ts$/;
/** Writes its output into docs/, so skipping it would skip the point of it. */
const NEVER_CACHED = ['tests/e2e/docs-screenshots.e2e.ts'];
const SHARED = [
  `${BUILD}/**/*`,
  'src/**/*',
  'tests/**/*',
  '../demo/**/*',
  '../scripts/**/*',
  'playwright.config.ts',
  'package.json',
  'bun.lock',
  'tsconfig*.json',
];

export interface ReportSuite {
  file?: string;
  suites?: ReportSuite[];
  specs?: { tests: { status: string; results: { retry: number }[] }[] }[];
}

export interface Report {
  errors?: unknown[];
  suites?: ReportSuite[];
}

/** Spec files (relative to the test directory) where every test passed first time. */
export function passedSpecs(report: Report): Set<string> {
  // A run-level error (web server, global setup) makes no file trustworthy.
  if (report.errors?.length) return new Set();
  const clean = new Map<string, boolean>();
  const visit = (suite: ReportSuite, parentFile?: string) => {
    const file = suite.file ?? parentFile;
    for (const spec of suite.specs ?? []) {
      if (!file) continue;
      const ok = spec.tests.every(
        (test) =>
          (test.status === 'expected' || test.status === 'skipped') &&
          test.results.every((result) => result.retry === 0)
      );
      clean.set(file, ok && (clean.get(file) ?? true));
    }
    for (const child of suite.suites ?? []) visit(child, file);
  };
  for (const suite of report.suites ?? []) visit(suite);
  return new Set([...clean].filter(([, ok]) => ok).map(([file]) => file));
}

export function specKey(shared: string, spec: string, content: string): string {
  return combineFingerprint([
    ['shared', shared],
    [spec, content],
  ]);
}

function glob(pattern: string): string[] {
  return [...new Bun.Glob(pattern).scanSync({ cwd: ROOT, dot: true })].map((file) =>
    file.replace(/\\/g, '/')
  );
}

function sharedFingerprint(): string {
  const files = SHARED.flatMap(glob).filter(
    (file) => !SPEC.test(file) && !file.includes('node_modules/')
  );
  const settings = Object.entries(process.env)
    .filter(([name]) => name.startsWith('E2E_') && name !== 'E2E_WORKERS' && name !== 'E2E_CACHE')
    .sort(([a], [b]) => a.localeCompare(b));
  return combineFingerprint([
    ['files', contentFingerprint(files, (file) => readFileSync(resolve(ROOT, file)))],
    ['runtime', `${process.versions.bun}|${process.platform}|${process.arch}`],
    ['settings', JSON.stringify(settings)],
  ]);
}

function keysFor(specs: string[]): Map<string, string> {
  const shared = sharedFingerprint();
  return new Map(
    specs.map((spec) => [
      spec,
      specKey(
        shared,
        spec,
        contentFingerprint([spec], () => readFileSync(resolve(ROOT, spec)))
      ),
    ])
  );
}

function readJson<T>(path: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(resolve(ROOT, path), 'utf8')) as T;
  } catch {
    return fallback;
  }
}

async function main(filters: string[]): Promise<number> {
  if (!existsSync(resolve(ROOT, BUILD, 'manifest.json'))) {
    console.error('No Chrome build. Run `bun run build:chrome` first.');
    return 1;
  }
  const ignored = (ignoredScreenshotSpecs ?? []).map((pattern) => new Bun.Glob(pattern));
  const specs = glob('tests/e2e/**/*.e2e.ts')
    .filter((spec) => !ignored.some((pattern) => pattern.match(spec)))
    .filter((spec) => !filters.length || filters.some((filter) => spec.includes(filter)))
    .sort();
  if (!specs.length) {
    console.error('No test files match.');
    return 1;
  }

  const useCache = !process.env.CI && process.env.E2E_CACHE !== '0';
  const before = keysFor(specs);
  const stored = readJson<Record<string, string>>(STORE, {});
  const pending = specs.filter(
    (spec) => !useCache || NEVER_CACHED.includes(spec) || stored[spec] !== before.get(spec)
  );
  console.log(
    `e2e cache: ${specs.length - pending.length} of ${specs.length} test files unchanged, running ${pending.length}`
  );
  if (!pending.length) return 0;

  mkdirSync(resolve(ROOT, dirname(STORE)), { recursive: true });
  rmSync(resolve(ROOT, REPORT), { force: true });
  const run = Bun.spawn(
    [
      process.execPath,
      'x',
      '--no-install',
      'playwright',
      'test',
      ...pending,
      '--reporter=list,json',
    ],
    {
      cwd: ROOT,
      env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: resolve(ROOT, REPORT) },
      stdio: ['inherit', 'inherit', 'inherit'],
    }
  );
  const exitCode = await run.exited;

  const passed = passedSpecs(readJson<Report>(REPORT, { errors: ['no report'] }));
  // A file edited during the run was not the file that was tested.
  const after = keysFor(specs);
  const next: Record<string, string> = { ...stored };
  for (const spec of pending) {
    const key = before.get(spec);
    if (key && key === after.get(spec) && passed.has(spec.slice('tests/e2e/'.length))) {
      next[spec] = key;
    } else {
      delete next[spec];
    }
  }
  writeFileSync(resolve(ROOT, STORE), `${JSON.stringify(next, null, 2)}\n`);
  const remembered = pending.filter((spec) => next[spec]).length;
  console.log(`e2e cache: remembered ${remembered} of ${pending.length} files run`);
  return exitCode;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
