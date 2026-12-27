import { readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import ts from 'typescript';
import { listRepoFiles, REPO_ROOT, withoutIgnored } from '../lib/source-files';

const UNIT_TEST = /\.(?:test|spec)\.[cm]?[jt]sx?$/;
const BIOME_FILE = /\.(?:[cm]?[jt]sx?|svelte|css|jsonc?|html)$/;
const SHARED_UNIT_INPUT =
  /^(?:src\/utils\/(?:storage|browser)\/|tests\/unit\/(?:helpers|harness|setup)\/|(?:package\.json|bun\.lockb?|bunfig\.toml|bun\.test\.config\.ts|tsconfig[^/]*\.json|(?:vite|wxt)\.config\.[^/]+)$)/;

const BROWSER_SUITES = [
  {
    prefix: 'tests/e2e/',
    config: 'playwright.config.ts',
    smoke: 'tests/e2e/message-tabs.e2e.ts',
  },
  {
    prefix: 'tests/e2e-webkit/',
    config: 'playwright.webkit.config.ts',
    smoke: 'tests/e2e-webkit/safari-engine.e2e.ts',
  },
  {
    prefix: 'tests/web-demo/',
    config: 'playwright.web-demo.config.ts',
    smoke: 'tests/web-demo/inbox-lifecycle.e2e.ts',
  },
] as const;

function browserSuite(path: string) {
  return path.endsWith('.e2e.ts')
    ? BROWSER_SUITES.find(({ prefix }) => path.startsWith(prefix))
    : undefined;
}

/** Follow literal imports through project files. Unknown paths keep the full-suite fallback. */
export function dependencyTests(
  files: readonly string[],
  read: (file: string) => string = (file) => readFileSync(resolve(REPO_ROOT, file), 'utf8')
): Map<string, Set<string>> {
  const existing = new Set(files);
  const reverse = new Map<string, Set<string>>();
  const aliases: Record<string, string> = {
    '@/primitives': 'src/ui/components/primitives',
    '@/composites': 'src/ui/components/composites',
    '@/blocks': 'src/ui/blocks',
    '@/views': 'src/ui/views',
    '@': 'src',
  };
  for (const file of files) {
    if (!/\.(?:[cm]?[jt]sx?|svelte)$/.test(file)) continue;
    let source: string;
    try {
      source = read(file);
    } catch {
      continue;
    }
    const imports = ts.preProcessFile(source, true, true).importedFiles;
    for (const entry of imports) {
      const specifier = entry.fileName;
      const alias = Object.keys(aliases).find(
        (key) => specifier === key || specifier.startsWith(`${key}/`)
      );
      if (!alias && !specifier.startsWith('.')) continue;
      const target = alias
        ? `${aliases[alias]}${specifier.slice(alias.length)}`
        : relative(REPO_ROOT, resolve(REPO_ROOT, dirname(file), specifier))
            .split(sep)
            .join('/');
      const stem = target.replace(/\.(?:mjs|cjs|js|jsx)$/, '');
      const resolved = [
        target,
        ...['.ts', '.tsx', '.js', '.svelte', '/index.ts', '/index.js'].map(
          (suffix) => stem + suffix
        ),
      ].find((candidate) => existing.has(candidate));
      if (!resolved) continue;
      const dependents = reverse.get(resolved) ?? new Set<string>();
      dependents.add(file);
      reverse.set(resolved, dependents);
    }
  }
  return reverse;
}

export function selectVerification(
  changes: readonly string[],
  files: readonly string[],
  explicitE2E: readonly string[] = [],
  reverseDependencies: ReadonlyMap<string, ReadonlySet<string>> = new Map()
) {
  const existing = new Set(files);
  const lint = changes.filter((path) => existing.has(path) && BIOME_FILE.test(path));
  const unit = new Set<string>();
  const browser = new Set<string>();
  const fullUnitReasons = new Set<string>();
  const unitReasons = new Map<string, Set<string>>();
  const candidates = files.filter((path) => path.startsWith('tests/') && UNIT_TEST.test(path));
  const translations = changes.some((path) => /^src\/locales\/[^/]+\.json$/.test(path));

  for (const path of explicitE2E) {
    if (!existing.has(path) || !browserSuite(path)) {
      throw new Error(`Expected a local Playwright spec for --e2e: ${path}`);
    }
    browser.add(path);
  }

  for (const path of changes) {
    if (SHARED_UNIT_INPUT.test(path)) fullUnitReasons.add(path);
    if (path.startsWith('.github/workflows/')) {
      for (const test of [
        'tests/unit/scripts/workflow-security.test.ts',
        'tests/unit/scripts/check-branch-protection.test.ts',
      ]) {
        if (existing.has(test)) unit.add(test);
      }
    }
    if (browserSuite(path)) {
      if (existing.has(path)) browser.add(path);
      continue;
    }
    const sharedBrowserSuite = BROWSER_SUITES.find(
      ({ prefix, config }) => path.startsWith(prefix) || path === config
    );
    if (sharedBrowserSuite && existing.has(sharedBrowserSuite.smoke)) {
      browser.add(sharedBrowserSuite.smoke);
    }
    if (path.startsWith('tests/') && UNIT_TEST.test(path)) {
      if (existing.has(path)) unit.add(path);
      continue;
    }
    if (!/^(?:src|\.\.\/scripts|\.\.\/demo)\//.test(path) || !BIOME_FILE.test(path)) continue;
    if (path.startsWith('src/locales/')) continue;
    const stem = basename(path)
      .replace(/(?:\.svelte)?\.[^.]+$/, '')
      .toLowerCase();
    const related = candidates.filter((test) => {
      const name = basename(test).replace(UNIT_TEST, '').toLowerCase();
      return name === stem || name.startsWith(`${stem}-`);
    });
    const visited = new Set<string>([path]);
    const queue = [path];
    for (let index = 0; index < queue.length; index++) {
      for (const dependent of reverseDependencies.get(queue[index]) ?? []) {
        if (visited.has(dependent)) continue;
        visited.add(dependent);
        queue.push(dependent);
        if (candidates.includes(dependent)) related.push(dependent);
      }
    }
    if (related.length === 0 || !existing.has(path)) fullUnitReasons.add(path);
    for (const test of related) {
      unit.add(test);
      const reasons = unitReasons.get(test) ?? new Set<string>();
      reasons.add(path);
      unitReasons.set(test, reasons);
    }
  }

  // Avoid an oversized command line and prefer the canonical suite for broad graphs.
  if (unit.size > 100) fullUnitReasons.add('more than 100 related unit tests');

  return {
    lint,
    unit: [...unit].sort(),
    browser: [...browser].sort(),
    fullUnitReasons: [...fullUnitReasons],
    unitReasons,
    translations,
  };
}

function git(args: string[]): string {
  const result = Bun.spawnSync(['git', '-c', 'core.fsmonitor=false', ...args], {
    cwd: REPO_ROOT,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) {
    throw new Error(`Git could not determine changes: ${result.stderr.toString().trim()}`);
  }
  return result.stdout.toString();
}

function changedFiles(base: string): string[] {
  const ref = git(['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`]).trim();
  const commit = base === 'HEAD' ? ref : git(['merge-base', 'HEAD', ref]).trim();
  const tracked = git(['diff', '--no-ext-diff', '--no-renames', '--name-only', '-z', commit, '--']);
  const untracked = git(['ls-files', '--others', '--exclude-standard', '--full-name', '-z', ':/']);
  // Both lists are checkout-relative; selection works relative to `extension/`.
  const paths = (tracked + untracked).split('\0').filter(Boolean);
  return [
    ...new Set(
      paths.map((path) => path.replace(/^extension\//, '').replace(/^(demo|scripts)\//, '../$1/'))
    ),
  ];
}

function repoPath(input: string): string {
  const path = relative(REPO_ROOT, resolve(REPO_ROOT, input)).split(sep).join('/');
  if (!path || isAbsolute(path) || path === '..' || path.startsWith('../')) {
    throw new Error(`Expected a file inside the repository: ${input}`);
  }
  return path;
}

function run() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: 'string' },
      e2e: { type: 'string', multiple: true, default: [] },
      list: { type: 'boolean' },
      help: { type: 'boolean' },
    },
  });
  if (values.help) {
    console.log('bun run verify:changed [--base ref] [--list] [--e2e spec] [-- file ...]');
    return;
  }
  if (values.base && positionals.length) throw new Error('Choose --base or explicit files.');

  const allFiles = listRepoFiles();
  const changes = withoutIgnored(
    positionals.length
      ? [...new Set(positionals.map(repoPath))]
      : changedFiles(values.base ?? 'HEAD')
  );
  // A deleted tracked path is a valid input, but a typo or a directory is not.
  const missing = positionals.length ? changes.filter((path) => !allFiles.includes(path)) : [];
  if (missing.length) {
    const diff = new Set(changedFiles('HEAD'));
    const invalid = missing.find((path) => !diff.has(path));
    if (invalid) throw new Error(`File not found: ${invalid}`);
  }
  const plan = selectVerification(
    changes,
    allFiles,
    values.e2e.map(repoPath),
    dependencyTests(allFiles)
  );
  const commands: string[][] = [];
  // Keep large working-tree diffs below Windows command-line limits.
  for (let offset = 0; offset < plan.lint.length; offset += 100) {
    commands.push([
      process.execPath,
      'x',
      '--no-install',
      'biome',
      'check',
      '--error-on-warnings',
      '--no-errors-on-unmatched',
      ...plan.lint.slice(offset, offset + 100).map((path) => `./${path}`),
    ]);
  }
  if (plan.translations) commands.push([process.execPath, 'run', 'check-translations']);
  if (!plan.fullUnitReasons.length) {
    for (const [test, reasons] of plan.unitReasons) {
      console.log(`Selected ${test} for ${[...reasons].join(', ')}`);
    }
  }
  if (plan.fullUnitReasons.length) {
    console.log(`Using the full isolated Bun suite for: ${plan.fullUnitReasons.join(', ')}`);
    commands.push([process.execPath, 'test', '--isolate', 'tests']);
  } else if (plan.unit.length) {
    commands.push([process.execPath, 'test', '--isolate', ...plan.unit.map((path) => `./${path}`)]);
  }
  for (const { prefix, config } of BROWSER_SUITES) {
    const specs = plan.browser.filter((path) => path.startsWith(prefix));
    if (!specs.length) continue;
    const filters = specs.map((path) => `${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
    commands.push([
      'node',
      'node_modules/@playwright/test/cli.js',
      'test',
      '--config',
      config,
      ...filters,
    ]);
  }
  if (
    plan.browser.length === 0 &&
    changes.some((path) => /^(?:src\/ui\/|\.\.\/demo\/)/.test(path))
  ) {
    console.log('For UI behavior changes, select a focused Playwright spec with --e2e.');
  }
  if (commands.length === 0) console.log('No focused checks selected.');
  for (const [executable, ...args] of commands) {
    console.log(`> ${basename(executable)} ${args.map((arg) => JSON.stringify(arg)).join(' ')}`);
    if (values.list) continue;
    const child = Bun.spawnSync([executable, ...args], {
      cwd: REPO_ROOT,
      stdin: 'inherit',
      stdout: 'inherit',
      stderr: 'inherit',
    });
    if (child.exitCode !== 0) process.exit(child.exitCode || 1);
  }
}

if (import.meta.main) {
  try {
    run();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
