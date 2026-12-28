import { expect, setDefaultTimeout, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  commit,
  git,
  initial,
  main,
  remoteRef,
  repos,
  root,
  sync,
  useMirrorRepos,
} from './mirror-repository-harness';

// A round trip starts several Git processes, which can exceed 5 seconds on Windows.
setDefaultTimeout(30_000);
useMirrorRepos();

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
