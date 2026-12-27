import { afterEach, beforeEach, expect, setDefaultTimeout, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const runner = resolve(import.meta.dirname, '../../../../scripts/generate/mirror-repository.mjs');
const main = 'refs/heads/main';
const hosts = {
  github: 'github.com',
  gitlab: 'gitlab.com',
  codeberg: 'codeberg.org',
};
type Forge = keyof typeof hosts;

// A round trip starts several Git processes, which can exceed 5 seconds on Windows.
setDefaultTimeout(30_000);

let root: string;
let checkout: string;
let repos: Record<Forge, string>;
let initial: string;

function git(...args: string[]) {
  const result = spawnSync('git', ['-C', checkout, ...args], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.error?.message ?? result.stderr);
  return result.stdout.trim();
}

function commit(message: string) {
  git('commit', '--quiet', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

function remoteRef(forge: Forge, ref: string) {
  return git('ls-remote', '--refs', repos[forge], ref).split('\t')[0];
}

function sync(source: Forge, target: Forge, mode: string, ref = main, expected?: string) {
  return spawnSync('node', [runner, '--local', mode, ref, ...(expected ? [expected] : [])], {
    cwd: checkout,
    encoding: 'utf8',
    env: {
      ...process.env,
      MIRROR_SOURCE_HOST: hosts[source],
      MIRROR_SOURCE_REPO: repos[source],
      MIRROR_TARGET_HOST: hosts[target],
      MIRROR_TARGET_REPO: repos[target],
    },
  });
}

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

test('replicates main both ways through GitHub and skips repeated and stale updates', () => {
  expect(sync('github', 'gitlab', 'outbound', main, initial).status).toBe(0);
  expect(sync('github', 'codeberg', 'outbound', main, initial).status).toBe(0);
  expect(sync('gitlab', 'github', 'direct').stdout).toContain('Already synced');

  const gitlabCommit = commit('GitLab update');
  git('push', repos.gitlab, main);
  expect(sync('gitlab', 'github', 'direct', main, gitlabCommit).status).toBe(0);
  expect(sync('github', 'codeberg', 'outbound', main, initial).stdout).toContain('superseded');
  expect(remoteRef('codeberg', main)).toBe(initial);
  expect(sync('github', 'codeberg', 'outbound', main, gitlabCommit).status).toBe(0);

  const codebergCommit = commit('Codeberg update');
  git('push', repos.codeberg, main);
  expect(sync('codeberg', 'github', 'direct', main, codebergCommit).status).toBe(0);
  expect(sync('github', 'gitlab', 'outbound', main, codebergCommit).status).toBe(0);
  for (const forge of Object.keys(repos) as Forge[])
    expect(remoteRef(forge, main)).toBe(codebergCommit);
  expect(sync('codeberg', 'github', 'direct').stdout).toContain('Already synced');
});

test('preserves annotated tag objects and holds reverse release tags for review', () => {
  const ordinary = 'refs/tags/lab/check';
  const release = 'refs/tags/v3.0.0-test';
  git('tag', '-a', ordinary.slice(10), '-m', 'Annotated verification tag');
  git('tag', '-a', release.slice(10), '-m', 'Release candidate');
  git('push', repos.gitlab, ordinary, release);

  const tagObject = git('rev-parse', ordinary);
  expect(tagObject).not.toBe(initial);
  expect(sync('gitlab', 'github', 'review', ordinary, initial).status).toBe(0);
  expect(sync('github', 'codeberg', 'outbound', ordinary, tagObject).status).toBe(0);
  expect(remoteRef('github', ordinary)).toBe(tagObject);
  expect(remoteRef('codeberg', ordinary)).toBe(tagObject);
  expect(sync('codeberg', 'github', 'direct', ordinary, tagObject).stdout).toContain(
    'Already synced'
  );

  expect(sync('gitlab', 'github', 'direct', release, initial).stdout).toContain(
    'Release review required'
  );
  expect(remoteRef('github', release)).toBe('');
  git('push', repos.github, release);
  expect(sync('github', 'codeberg', 'outbound', release).status).toBe(0);
  expect(remoteRef('codeberg', release)).toBe(git('rev-parse', release));
});

test('queues review imports once and leaves GitHub main untouched until merged', () => {
  const branch = 'refs/heads/mirror-import/codeberg/main';
  const incoming = commit('Review from Codeberg');
  git('push', repos.codeberg, main);
  expect(sync('codeberg', 'github', 'off').stdout).toContain('disabled');
  expect(remoteRef('github', branch)).toBe('');
  expect(sync('codeberg', 'github', 'review').stdout).toContain(
    'Open or update the GitHub pull request'
  );
  expect(remoteRef('github', main)).toBe(initial);
  expect(remoteRef('github', branch)).toBe(incoming);
  expect(sync('codeberg', 'github', 'review').stdout).toContain('Already queued');

  git('push', repos.github, main);
  const newer = commit('Later GitHub commit');
  git('push', repos.github, main);
  expect(sync('codeberg', 'github', 'review').stdout).toContain('Already integrated');
  expect(sync('codeberg', 'github', 'direct').stdout).toContain('Already synced');
  expect(remoteRef('github', main)).toBe(newer);
});

test('reports divergent history and conflicting tag objects without changing the destination', () => {
  const githubHead = commit('GitHub-only commit');
  const tag = 'refs/tags/conflicting';
  git('tag', '-a', 'conflicting', '-m', 'GitHub annotation', initial);
  const githubTag = git('rev-parse', tag);
  git('push', repos.github, main, tag);

  git('switch', '--quiet', '-c', 'independent', initial);
  const gitlabHead = commit('GitLab-only commit');
  git('tag', '-d', 'conflicting');
  git('tag', '-a', 'conflicting', '-m', 'GitLab annotation', initial);
  git('push', repos.gitlab, `HEAD:${main}`, tag);

  const branchResult = sync('gitlab', 'github', 'direct');
  expect(branchResult.status).toBe(1);
  expect(branchResult.stderr).toContain(`source ${gitlabHead}, destination ${githubHead}`);
  const tagResult = sync('gitlab', 'github', 'direct', tag);
  expect(tagResult.status).toBe(1);
  expect(tagResult.stderr).toContain('Conflicting tag');
  expect(remoteRef('github', main)).toBe(githubHead);
  expect(remoteRef('github', tag)).toBe(githubTag);
});

test('reconciles every remote tag individually and ignores deleted and local-only refs', () => {
  git('branch', 'feature');
  git('push', repos.github, 'refs/heads/feature');
  const tags = ['tag-one', 'tag-two', 'tag-three', 'tag-four'].map((name) => `refs/tags/${name}`);
  for (const ref of tags) git('tag', ref.slice(10));
  git('tag', 'local-only');
  git('push', repos.github, ...tags);
  expect(sync('github', 'gitlab', 'outbound', '--reconcile').status).toBe(0);
  expect(remoteRef('gitlab', main)).toBe(initial);
  for (const ref of tags) expect(remoteRef('gitlab', ref)).toBe(initial);
  expect(remoteRef('gitlab', 'refs/heads/feature')).toBe('');
  expect(remoteRef('gitlab', 'refs/tags/local-only')).toBe('');

  git('push', repos.github, `:${tags[0]}`);
  expect(sync('github', 'gitlab', 'outbound', tags[0]).stdout).toContain('deleted');
  expect(remoteRef('gitlab', tags[0])).toBe(initial);
  expect(sync('github', 'gitlab', 'outbound', 'refs/heads/feature').status).toBe(1);
  const broken = join(root, 'broken');
  mkdirSync(broken);
  repos.codeberg = broken;
  const result = sync('github', 'codeberg', 'outbound');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('Read remote refs failed');
});

test('supplies credentials only for the exact HTTPS repository and never stores them', () => {
  const path = 'owner/repo.git';
  const credential = (operation: string, context: string) =>
    spawnSync('node', [runner, 'credential', operation], {
      encoding: 'utf8',
      input: `${context}\n\n`,
      env: {
        ...process.env,
        MIRROR_AUTH_REPO: `codeberg.org/${path}`,
        MIRROR_AUTH_USER: 'mirror-bot',
        MIRROR_AUTH_TOKEN: 'dummy-credential',
      },
    });
  const exact = `protocol=https\nhost=codeberg.org\npath=${path}`;
  expect(credential('get', exact).stdout).toContain('password=dummy-credential');
  expect(credential('get', exact.replace('https', 'http')).stdout).toBe('');
  expect(credential('get', exact.replace('codeberg.org', 'github.com')).stdout).toBe('');
  expect(credential('get', exact.replace(path, 'owner/other.git')).stdout).toBe('');
  expect(credential('store', exact).stdout).toBe('');
});
