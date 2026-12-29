#!/usr/bin/env bun

/**
 * Pre-commit: when the commit changes `version` in extension/package.json, a
 * bare `-beta` gets the next number, and the result must not be released
 * already and must be newer than every release. Says whether it will go out as
 * stable or beta.
 */

import { runGitCapture } from '../lib/git';
import { numberBeta, releaseTags, shouldRelease } from '../lib/release-version';

const PATH = 'extension/package.json';

/** package.json in the index (`''`) or in a commit. */
function textAt(revision: string): string {
  return runGitCapture(['show', `${revision}:${PATH}`]);
}

/**
 * Put the numbered version in the index and the working file. Only the version
 * changes, so unstaged edits stay out of the commit.
 */
async function rewrite(from: string, to: string): Promise<void> {
  const swap = (text: string) => text.replace(`"version": "${from}"`, `"version": "${to}"`);
  const blob = Bun.spawnSync(['git', 'hash-object', '-w', '--stdin'], {
    stdin: Buffer.from(swap(textAt(''))),
  });
  const hash = blob.stdout.toString().trim();
  runGitCapture(['update-index', '--cacheinfo', `100644,${hash},${PATH}`]);
  const root = runGitCapture(['rev-parse', '--show-toplevel']).trim();
  await Bun.write(`${root}/${PATH}`, swap(await Bun.file(`${root}/${PATH}`).text()));
}

const written: string = JSON.parse(textAt('')).version;
if (written !== JSON.parse(textAt('HEAD')).version) {
  try {
    const tags = releaseTags();
    const version = numberBeta(written, tags);
    if (!shouldRelease(version, tags)) {
      throw new Error(`Version ${version} is already released.`);
    }
    if (version !== written) await rewrite(written, version);
    console.log(`✓ ${version} will release as ${version.includes('-') ? 'beta' : 'stable'}.`);
  } catch (error) {
    console.error(`✗ ${error instanceof Error ? error.message : error}`);
    console.error('  Pick a higher version: bun run bump-version <version>');
    process.exit(1);
  }
}
