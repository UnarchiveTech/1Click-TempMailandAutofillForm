/** Regression tests for the local developer tooling under scripts/. */
import { afterAll, describe, expect, test } from 'bun:test';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromiumExecutable } from '../../../../scripts/lib/playwright-chromium';
import { resolveStaticPath } from '../../../../scripts/lib/serve-static';
import { PROJECT_ROOT } from '../helpers/project-root';

const base = mkdtempSync(join(tmpdir(), 'local-tooling-'));
afterAll(() => rmSync(base, { recursive: true, force: true }));

function put(path: string, text = 'x'): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}

describe('resolveStaticPath', () => {
  const root = join(base, 'site');
  put(join(root, 'index.html'));
  put(join(root, 'docs', 'index.html'));
  put(join(root, '.env'), 'SECRET=1');
  put(join(base, 'outside.txt'));
  symlinkSync(join(base, 'outside.txt'), join(root, 'link.txt'));

  test('serves files and directory indexes inside the root', () => {
    expect(resolveStaticPath(root, '/index.html')).toEndWith('index.html');
    expect(resolveStaticPath(root, '/docs/')).toEndWith(join('docs', 'index.html'));
  });

  test('refuses traversal, dotfiles and symlinks leaving the root', () => {
    for (const path of ['/../outside.txt', '/%2e%2e%2foutside.txt', '/.env', '/link.txt']) {
      expect(resolveStaticPath(root, path), path).toBeNull();
    }
  });
});

test('chromiumExecutable picks the newest revision with a binary for the platform', () => {
  const cache = join(base, 'ms-playwright');
  put(join(cache, 'chromium-90', 'chrome-linux', 'chrome'));
  const newest = put(join(cache, 'chromium-1200', 'chrome-linux64', 'chrome'));
  mkdirSync(join(cache, 'chromium-1300'), { recursive: true });
  expect(chromiumExecutable('linux', cache)).toBe(newest);
});

test('bump-version --tag commits the bump so the tag contains it', () => {
  const repo = join(base, 'release');
  mkdirSync(join(repo, 'scripts/generate'), { recursive: true });
  mkdirSync(join(repo, 'scripts/lib'), { recursive: true });
  for (const file of ['generate/bump-version.ts', 'lib/git.ts', 'lib/release-version.ts']) {
    copyFileSync(join(PROJECT_ROOT, '../scripts', file), join(repo, 'scripts', file));
  }
  // A stand-in capture: the real one drives a browser.
  put(
    join(repo, 'extension/package.json'),
    JSON.stringify({
      version: '1.0.0',
      scripts: { 'docs:screenshots': 'echo new > ../docs/public/screenshots/a.png' },
    })
  );
  put(join(repo, 'docs/public/screenshots/a.png'), 'old');
  const env = {
    PATH: process.env.PATH ?? '',
    // Outside the repository, so tool caches cannot dirty the tree.
    HOME: join(base, 'home'),
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.test',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.test',
  };
  const app = join(repo, 'extension');
  const script = '../scripts/generate/bump-version.ts';
  const run = (cmd: string[]) => Bun.spawnSync(cmd, { cwd: app, env });
  run(['git', '-C', repo, 'init', '-q']);
  run(['git', '-C', repo, 'add', '-A']);
  run(['git', 'commit', '-qm', 'init']);

  const bumped = run([process.execPath, script, 'patch', '--tag']);
  expect(bumped.exitCode, bumped.stderr.toString()).toBe(0);
  const tagged = run(['git', 'show', 'v1.0.1:extension/package.json']).stdout.toString();
  expect(JSON.parse(tagged).version).toBe('1.0.1');
  expect(run(['git', 'show', 'v1.0.1:docs/public/screenshots/a.png']).stdout.toString()).toBe(
    'new\n'
  );

  // A dirty tree is refused before package.json is touched.
  put(join(repo, 'stray.txt'));
  expect(run([process.execPath, script, 'patch', '--tag']).exitCode).toBe(1);
  expect(JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')).version).toBe('1.0.1');
});

test('REQUIRE_BRANCH_PROTECTION turns an unverifiable gate into a failure', () => {
  // No repository can be detected here, so the script returns before any network use.
  const run = (extra: Record<string, string>) =>
    Bun.spawnSync(
      [process.execPath, join(PROJECT_ROOT, '../scripts/checks/check-branch-protection.ts')],
      {
        cwd: base,
        env: { PATH: process.env.PATH ?? '', HOME: base, GIT_CEILING_DIRECTORIES: base, ...extra },
      }
    ).exitCode;
  expect(run({})).toBe(0);
  expect(run({ REQUIRE_BRANCH_PROTECTION: '1' })).toBe(1);
});
