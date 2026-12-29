#!/usr/bin/env bun

/**
 * Pre-commit: when the commit changes `version` in extension/package.json, the
 * new one must not be released already and must be newer than every release.
 * Says whether it will go out as stable or beta.
 */

import { GitCommandError, runGitCapture } from '../lib/git';
import { shouldRelease } from '../lib/release-version';

/** `version` of package.json in the index (`''`) or in a commit. */
function versionAt(revision: string): string {
  return JSON.parse(runGitCapture(['show', `${revision}:extension/package.json`])).version;
}

/** Release tags are created on GitHub, so local ones may lag behind. */
function releaseTags(): string[] {
  try {
    return runGitCapture(['ls-remote', '--tags', '--refs', 'origin', 'v*'])
      .split('\n')
      .flatMap((line) => line.split('refs/tags/')[1] ?? []);
  } catch (error) {
    if (!(error instanceof GitCommandError)) throw error;
    console.warn('! Could not reach origin; checking the local tags only.');
    return runGitCapture(['tag', '--list', 'v*']).split('\n').filter(Boolean);
  }
}

const version = versionAt('');
if (version !== versionAt('HEAD')) {
  try {
    if (!shouldRelease(version, releaseTags())) {
      throw new Error(`Version ${version} is already released.`);
    }
    console.log(`✓ ${version} will release as ${version.includes('-') ? 'beta' : 'stable'}.`);
  } catch (error) {
    console.error(`✗ ${error instanceof Error ? error.message : error}`);
    console.error('  Pick a higher version: bun run bump-version <version>');
    process.exit(1);
  }
}
