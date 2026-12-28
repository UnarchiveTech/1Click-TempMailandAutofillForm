import { expect, setDefaultTimeout, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  commit,
  type Forge,
  git,
  initial,
  main,
  remoteRef,
  repos,
  runner,
  sync,
  useMirrorRepos,
} from './mirror-repository-harness';

// A round trip starts several Git processes, which can exceed 5 seconds on Windows.
setDefaultTimeout(30_000);
useMirrorRepos();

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
