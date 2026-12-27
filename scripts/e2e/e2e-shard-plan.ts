import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ShardFile {
  file: string;
  count: number;
}
export interface TimingAttempt {
  file: string;
  project: string;
  durationMs: number;
  status: string;
  retry: number;
}

/** Assign whole files so Playwright retains each file's existing execution order. */
export function balance(
  files: ShardFile[],
  attempts: TimingAttempt[],
  project: string,
  shards = 4
) {
  const known = new Map<string, number[]>();
  for (const attempt of attempts) {
    if (
      attempt.project !== project ||
      attempt.status !== 'passed' ||
      attempt.retry !== 0 ||
      !Number.isFinite(attempt.durationMs) ||
      attempt.durationMs <= 0
    )
      continue;
    const values = known.get(attempt.file) ?? [];
    values.push(attempt.durationMs);
    known.set(attempt.file, values);
  }
  const samples = [...known.values()].flat().sort((a, b) => a - b);
  const fallback = samples[Math.floor(samples.length / 2)] ?? 5000;
  const entries = files
    .map(({ file, count }) => {
      const values = known.get(file);
      const perTest = values
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : fallback;
      return { file, weight: Math.max(1, count) * perTest };
    })
    .sort((a, b) => b.weight - a.weight || a.file.localeCompare(b.file, 'en'));
  const result = Array.from({ length: shards }, () => ({ weight: 0, files: [] as string[] }));
  for (const entry of entries) {
    const target = result.reduce((best, current) =>
      current.weight < best.weight ? current : best
    );
    target.files.push(entry.file);
    target.weight += entry.weight;
  }
  return result;
}

function readHistory(directory: string): TimingAttempt[] {
  try {
    return readdirSync(directory, { recursive: true, withFileTypes: true }).flatMap((entry) => {
      if (!entry.isFile() || !entry.name.endsWith('.json')) return [];
      try {
        const report = JSON.parse(readFileSync(join(entry.parentPath, entry.name), 'utf8'));
        return Array.isArray(report.attempts) ? report.attempts : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

if (import.meta.main) {
  const discovery = Bun.spawnSync(
    [
      'node',
      'node_modules/@playwright/test/cli.js',
      'test',
      '--list',
      '--reporter=json',
      '--project=extension-chrome',
    ],
    { stdout: 'pipe', stderr: 'inherit' }
  );
  if (discovery.exitCode !== 0) process.exit(discovery.exitCode || 1);
  const report = JSON.parse(discovery.stdout.toString());
  const counts = new Map<string, number>();
  function visit(suite: { specs?: { file: string; tests: unknown[] }[]; suites?: unknown[] }) {
    for (const spec of suite.specs ?? []) {
      const file = `tests/e2e/${spec.file.replace(/\\/g, '/')}`;
      counts.set(file, (counts.get(file) ?? 0) + spec.tests.length);
    }
    for (const child of suite.suites ?? []) visit(child as typeof suite);
  }
  for (const suite of report.suites) visit(suite);
  if (counts.size < 4)
    throw new Error('Playwright discovery returned too few files for four shards');
  const files = [...counts].map(([file, count]) => ({ file, count }));
  const history = readHistory('.wxt/e2e-history');
  const projects = ['extension-chrome', 'mirror-chrome', 'mirror-firefox', 'mirror-safari-webkit'];
  const plan = Object.fromEntries(
    projects.map((project) => [project, balance(files, history, project)])
  );
  mkdirSync('.wxt/e2e-plan', { recursive: true });
  writeFileSync('.wxt/e2e-plan/plan.json', `${JSON.stringify(plan, null, 2)}\n`);
  console.log(
    `Planned ${files.length} files per project from ${history.length} historical attempts.`
  );
  for (const [project, groups] of Object.entries(plan))
    console.log(
      project,
      groups
        .map(
          (group) => `${group.files.length} files / ${Math.round(group.weight / 1000)}s estimated`
        )
        .join(', ')
    );
}
