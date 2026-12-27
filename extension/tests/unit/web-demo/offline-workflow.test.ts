import { expect, test } from 'bun:test';

test('demo CI runs the offline browser flow with the offline server enabled', async () => {
  const workflow = Bun.YAML.parse(await Bun.file('../.github/workflows/web-demo.yml').text()) as {
    jobs: { build: { steps: Array<{ run?: string; env?: Record<string, string> }> } };
  };
  const step = workflow.jobs.build.steps.find((item) =>
    item.run?.includes('test:web-demo offline-mail.e2e.ts')
  );
  expect(step?.env?.DEMO_OFFLINE).toBe('1');
});
