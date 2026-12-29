import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

test('browser suites wait only for their matching build and validation requires all builds', () => {
  const workflow = Bun.YAML.parse(
    readFileSync('../.github/workflows/pr-validation.yml', 'utf8')
  ) as {
    jobs: Record<string, { needs?: string | string[] }>;
  };
  const jobs = workflow.jobs;
  for (const [target, build] of [
    ['chrome', 'build-chrome'],
    ['firefox', 'build-firefox'],
    ['safari', 'build-safari'],
  ]) {
    expect(jobs[build]).toBeDefined();
    // Chrome has the installed extension below; a preview would repeat it.
    if (target === 'chrome') expect(jobs['e2e-mirror-chrome']).toBeUndefined();
    else expect(jobs[`e2e-mirror-${target}`].needs).toEqual([build, 'browser-shard-plan']);
    expect(jobs.validate.needs).toContain(build);
  }
  expect(jobs['e2e-chrome'].needs).toEqual(['build-chrome', 'browser-shard-plan']);
  expect(jobs['e2e-firefox'].needs).toBe('build-firefox');
  expect(jobs['e2e-webkit'].needs).toBe('build-safari');
  // Every E2E job gates the required `validate` check.
  for (const name of Object.keys(jobs).filter((job) => job.startsWith('e2e-'))) {
    expect(jobs.validate.needs).toContain(name);
  }
  expect(jobs['save-browser-timings'].needs).toEqual([
    'e2e-chrome',
    'e2e-mirror-firefox',
    'e2e-mirror-safari',
  ]);
});

test('a docs-only pull request skips the suite and still reports validate', () => {
  const workflow = Bun.YAML.parse(
    readFileSync('../.github/workflows/pr-validation.yml', 'utf8')
  ) as {
    on: { pull_request: Record<string, unknown> };
    jobs: Record<string, { needs?: string | string[]; if?: string }>;
  };
  expect(workflow.on.pull_request['paths-ignore']).toBeUndefined();
  // A job with nothing to wait for must itself wait for the scope job.
  for (const [name, job] of Object.entries(workflow.jobs)) {
    if (name === 'scope' || (job.needs && job.needs !== 'scope')) continue;
    expect([name, job.needs, job.if]).toEqual([
      name,
      'scope',
      "needs.scope.outputs.code == 'true'",
    ]);
  }
  expect(workflow.jobs.validate.needs).toContain('scope');
});

test('browser jobs on the runner keep their system packages between runs', () => {
  const workflow = Bun.YAML.parse(
    readFileSync('../.github/workflows/pr-validation.yml', 'utf8')
  ) as {
    jobs: Record<string, { steps: { uses?: string; with?: { browser?: string } }[] }>;
  };
  for (const [name, browser] of [
    ['e2e-chrome', 'chromium'],
    ['e2e-mirror-firefox', 'firefox'],
    ['e2e-mirror-safari', 'webkit'],
  ]) {
    const step = workflow.jobs[name].steps.find(
      (candidate) => candidate.uses === './.github/actions/playwright-deps'
    );
    expect(step?.with?.browser).toBe(browser);
  }
  // The workflow pin check does not read local actions.
  const action = readFileSync('../.github/actions/playwright-deps/action.yml', 'utf8');
  const references = [...action.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)];
  expect(references.length).toBeGreaterThan(0);
  for (const [, reference] of references) expect(reference).toMatch(/@[0-9a-f]{40}$/);
});

test('the WebKit job uses the Playwright image of the installed version', () => {
  const { version } = JSON.parse(
    readFileSync('node_modules/@playwright/test/package.json', 'utf8')
  );
  const workflow = Bun.YAML.parse(
    readFileSync('../.github/workflows/pr-validation.yml', 'utf8')
  ) as {
    jobs: Record<string, { container?: { image: string }; steps: { run?: string }[] }>;
  };
  const job = workflow.jobs['e2e-webkit'];
  expect(job.container?.image).toBe(`mcr.microsoft.com/playwright:v${version}-noble`);
  // Without this git rejects the checkout and `bun install` fails.
  const runs = job.steps.map((step) => step.run ?? '');
  const trust = runs.findIndex((run) => run.includes('safe.directory "$GITHUB_WORKSPACE"'));
  expect(trust).toBeGreaterThanOrEqual(0);
  expect(trust).toBeLessThan(runs.findIndex((run) => run.startsWith('bun install')));
});
