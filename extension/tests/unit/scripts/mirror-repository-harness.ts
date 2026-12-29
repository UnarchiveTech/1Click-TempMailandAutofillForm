// Shared by the mirror-repository test files, split so they run in parallel.
import { afterEach, beforeEach } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const runner = resolve(
  import.meta.dirname,
  '../../../../scripts/generate/mirror-repository.mjs'
);
export const main = 'refs/heads/main';
const hosts = {
  github: 'github.com',
  gitlab: 'gitlab.com',
  codeberg: 'codeberg.org',
};
export type Forge = keyof typeof hosts;

export let root: string;
export let checkout: string;
export let repos: Record<Forge, string>;
export let initial: string;

// `git commit <paths>` runs the hook with GIT_INDEX_FILE set, which would send
// these repositories to the real checkout's index.
function cleanEnv() {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))
  );
}

export function git(...args: string[]) {
  const result = spawnSync('git', ['-C', checkout, ...args], { encoding: 'utf8', env: cleanEnv() });
  if (result.status !== 0) throw new Error(result.error?.message ?? result.stderr);
  return result.stdout.trim();
}

export function commit(message: string) {
  git('commit', '--quiet', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

export function remoteRef(forge: Forge, ref: string) {
  return git('ls-remote', '--refs', repos[forge], ref).split('\t')[0];
}

export function sync(source: Forge, target: Forge, mode: string, ref = main, expected?: string) {
  return spawnSync('node', [runner, '--local', mode, ref, ...(expected ? [expected] : [])], {
    cwd: checkout,
    encoding: 'utf8',
    env: {
      ...cleanEnv(),
      MIRROR_SOURCE_HOST: hosts[source],
      MIRROR_SOURCE_REPO: repos[source],
      MIRROR_TARGET_HOST: hosts[target],
      MIRROR_TARGET_REPO: repos[target],
    },
  });
}

/** Fresh local forges around each test of the calling file. */
export function useMirrorRepos() {
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'oneclick-mirror-'));
    checkout = join(root, 'checkout');
    mkdirSync(checkout);
    repos = {
      github: join(root, 'github.git'),
      gitlab: join(root, 'gitlab.git'),
      codeberg: join(root, 'codeberg.git'),
    };
    git('init', '--quiet', '--initial-branch=main');
    git('config', 'user.name', 'Mirror Test');
    git('config', 'user.email', 'mirror@example.test');
    git('config', 'commit.gpgsign', 'false');
    git('config', 'tag.gpgSign', 'false');
    for (const repo of Object.values(repos))
      git('init', '--quiet', '--bare', '--initial-branch=main', repo);
    initial = commit('Initial history');
    git('push', repos.github, main);
  });

  afterEach(() => {
    if (root && dirname(resolve(root)) === resolve(tmpdir()))
      rmSync(root, { recursive: true, force: true });
  });
}
