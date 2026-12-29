import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const workflows = join(import.meta.dir, '../../../../.github/workflows');

function readWorkflow(name: string) {
  return Bun.YAML.parse(readFileSync(join(workflows, name), 'utf8')) as {
    jobs: Record<string, { steps?: { run?: string; if?: string }[] }>;
  };
}

describe('workflow supply chain', () => {
  test('release actions use immutable commit hashes', () => {
    const release = readFileSync(join(workflows, 'release.yml'), 'utf8');
    const references = [...release.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)];
    expect(references.length).toBeGreaterThan(0);
    for (const [, reference] of references) {
      expect(reference).toMatch(/@[0-9a-f]{40}$/);
    }
  });

  test('every other workflow pins its actions too', () => {
    // No verified commit hash is recorded in the repository for these two yet.
    const unpinned = ['rossjrw/pr-preview-action@v1', 'JamesIves/github-pages-deploy-action@v4'];
    for (const file of readdirSync(workflows).filter((name) => name.endsWith('.yml'))) {
      const workflow = readFileSync(join(workflows, file), 'utf8');
      for (const [, reference] of workflow.matchAll(/^\s*(?:-\s*)?uses:\s*([^\s#]+)/gm)) {
        if (reference.startsWith('./') || unpinned.includes(reference)) continue;
        expect(reference, `${file}: ${reference}`).toMatch(/@[0-9a-f]{40}$/);
      }
    }
  });

  test('every workflow installs the locked dependency graph', () => {
    let installs = 0;
    for (const file of readdirSync(workflows).filter((name) => name.endsWith('.yml'))) {
      const workflow = readFileSync(join(workflows, file), 'utf8');
      for (const match of workflow.matchAll(/\bbun install\b[^\r\n]*/g)) {
        installs++;
        expect(match[0]).toContain('--frozen-lockfile');
      }
    }
    expect(installs).toBeGreaterThan(0);
  });

  test('the bundled esbuild version includes the development server fix', () => {
    const require = createRequire(import.meta.url);
    const { version } = require('esbuild/package.json') as { version: string };
    const [major, minor, patch] = version.split('.').map(Number);
    expect(major > 0 || minor > 28 || (minor === 28 && patch >= 1)).toBe(true);
  });

  test('automatic demo builds depend on validation and manual runs still validate', () => {
    for (const caller of ['pr-validation.yml', 'main-push-validation.yml']) {
      expect(readWorkflow(caller).jobs['web-demo']).toMatchObject({
        needs: 'validate',
        uses: './.github/workflows/web-demo.yml',
      });
    }

    const demo = readWorkflow('web-demo.yml').jobs;
    expect(demo.deploy).toMatchObject({ needs: 'build', environment: 'web-demo' });
    const steps = demo.build.steps ?? [];
    for (const command of ['bun run audit', 'bun run typecheck']) {
      expect(steps.filter((step) => step.run === command)).toEqual([
        expect.objectContaining({ if: "github.event_name == 'workflow_dispatch'" }),
      ]);
    }
    const unconditionalCommands = steps.filter((step) => !step.if).map((step) => step.run);
    expect(unconditionalCommands).toContain('bun run test:web-demo');
    expect(unconditionalCommands).toContain('bun run test:web-demo offline-mail.e2e.ts');
  });

  test('every Bun version file a workflow names exists', () => {
    // setup-bun only warns about a missing file and installs the latest Bun.
    let named = 0;
    for (const file of readdirSync(workflows).filter((name) => name.endsWith('.yml'))) {
      const workflow = readFileSync(join(workflows, file), 'utf8');
      for (const [, path] of workflow.matchAll(/bun-version-file:\s*(\S+)/g)) {
        named++;
        expect(existsSync(join(workflows, '../..', path)), `${file}: ${path}`).toBe(true);
      }
    }
    expect(named).toBeGreaterThan(0);
  });

  test('a release tag is the package version or a pre-release of it', () => {
    const root = join(workflows, '../..');
    const { version } = JSON.parse(readFileSync(join(root, 'extension/package.json'), 'utf8'));
    const step = readWorkflow('release.yml').jobs.version.steps?.find(
      (candidate) => (candidate as { id?: string }).id === 'resolve'
    );
    const resolve = (tag: string) => {
      const directory = mkdtempSync(join(tmpdir(), 'release-tag-'));
      try {
        const output = join(directory, 'output');
        writeFileSync(output, '');
        const run = spawnSync('bash', ['-c', step?.run ?? 'exit 2'], {
          cwd: join(root, 'extension'),
          env: {
            ...process.env,
            EVENT_NAME: 'push',
            GITHUB_REF_VAL: `refs/tags/${tag}`,
            VERSION_OVERRIDE: '',
            GITHUB_OUTPUT: output,
          },
        });
        return { status: run.status, output: readFileSync(output, 'utf8') };
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    };

    expect(resolve(`v${version}`).output).toContain(`version=${version}\n`);
    const beta = resolve(`v${version}-beta-12`);
    expect(beta.output).toContain(`version=${version}-beta-12\n`);
    expect(beta.output).toContain('prerelease=true\n');
    expect(resolve('v999.0.0').status).toBe(1);
    expect(resolve(`v${version}0`).status).toBe(1);
  });
});
