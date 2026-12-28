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

test('the browser jobs use the Playwright image of the installed version', () => {
  const { version } = JSON.parse(
    readFileSync('node_modules/@playwright/test/package.json', 'utf8')
  );
  const workflow = Bun.YAML.parse(
    readFileSync('../.github/workflows/pr-validation.yml', 'utf8')
  ) as {
    jobs: Record<string, { container?: { image: string }; steps: { run?: string }[] }>;
  };
  for (const name of ['e2e-chrome', 'e2e-mirror-firefox', 'e2e-mirror-safari', 'e2e-webkit']) {
    expect(workflow.jobs[name].container?.image).toBe(
      `mcr.microsoft.com/playwright:v${version}-noble`
    );
    // Without this git rejects the checkout and `bun install` fails.
    const runs = workflow.jobs[name].steps.map((step) => step.run ?? '');
    const trust = runs.findIndex((run) => run.includes('safe.directory "$GITHUB_WORKSPACE"'));
    expect(trust).toBeGreaterThanOrEqual(0);
    expect(trust).toBeLessThan(runs.findIndex((run) => run.startsWith('bun install')));
  }
});
