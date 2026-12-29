#!/usr/bin/env bun

/**
 * Used by release.yml on pushes to main: prints `true` when package.json holds
 * a version that still has to be released, `false` when it is already out, and
 * exits 1 when the version is older than, or a reuse of, an earlier release.
 * Needs a checkout with all tags.
 */

import { runGitCapture } from '../lib/git';
import { shouldRelease } from '../lib/release-version';

const pkg = await Bun.file(`${import.meta.dir}/../../extension/package.json`).json();
try {
  const tags = runGitCapture(['tag', '--list', 'v*']).split('\n').filter(Boolean);
  console.log(shouldRelease(pkg.version, tags));
} catch (error) {
  console.error(`::error::${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
