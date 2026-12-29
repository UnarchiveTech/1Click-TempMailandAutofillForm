/**
 * Release version order, shared by `bump-version` and the release workflow.
 *
 * SemVer, except that a pre-release is split at "-" as well as "." so the
 * repository's `beta-12` is newer than `beta-9`.
 */

import { GitCommandError, runGitCapture } from './git';

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

function compareParts(a: string, b: string): number {
  const numeric = [a, b].map((part) => /^\d+$/.test(part));
  if (numeric[0] && numeric[1]) return Number(a) - Number(b);
  if (numeric[0] !== numeric[1]) return numeric[0] ? -1 : 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Negative when `a` is older than `b`. Both must be valid versions. */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map((version) => {
    const match = VERSION_RE.exec(version);
    if (!match) throw new Error(`Invalid version: "${version}"`);
    return { core: match.slice(1, 4).map(Number), pre: match[4]?.split(/[.-]/) };
  });
  for (let i = 0; i < 3; i++) {
    if (left.core[i] !== right.core[i]) return left.core[i] - right.core[i];
  }
  // A stable version is newer than any pre-release of it.
  if (!left.pre || !right.pre) return Number(!left.pre) - Number(!right.pre);
  for (let i = 0; i < Math.min(left.pre.length, right.pre.length); i++) {
    const order = compareParts(left.pre[i], right.pre[i]);
    if (order !== 0) return order;
  }
  return left.pre.length - right.pre.length;
}

/**
 * A bare `3.0.0-beta` (or `v3.0.0-beta`) gets the next free number of that
 * version's betas: `3.0.0-beta-001`, then `-002`. Anything else is returned as is.
 */
export function numberBeta(version: string, tags: string[]): string {
  const core = /^v?(\d+\.\d+\.\d+)-beta$/.exec(version)?.[1];
  if (!core) return version;
  const prefix = `v${core}-beta-`;
  const taken = tags
    .filter((tag) => tag.startsWith(prefix))
    .map((tag) => Number(tag.slice(prefix.length)))
    .filter(Number.isInteger);
  return `${core}-beta-${String(Math.max(0, ...taken) + 1).padStart(3, '0')}`;
}

/**
 * Local and origin's release tags. Releases create their tags on GitHub, so
 * the local ones may lag behind.
 */
export function releaseTags(): string[] {
  const local = runGitCapture(['tag', '--list', 'v*']).split('\n').filter(Boolean);
  try {
    const remote = runGitCapture(['ls-remote', '--tags', '--refs', 'origin', 'v*'])
      .split('\n')
      .flatMap((line) => line.split('refs/tags/')[1] ?? []);
    return [...new Set([...local, ...remote])];
  } catch (error) {
    if (!(error instanceof GitCommandError)) throw error;
    console.warn('! Could not reach origin; checking the local tags only.');
    return local;
  }
}

/** The newest release tag, ignoring tags that are not versions. */
export function newestVersion(tags: string[]): string | null {
  const versions = tags.filter((tag) => VERSION_RE.test(tag));
  return versions.sort(compareVersions)[versions.length - 1] ?? null;
}

/**
 * Whether `version` should be released now: true when it is newer than every
 * tag, false when it is the newest one already released. Anything else would
 * go backwards or reuse a version, and throws.
 */
export function shouldRelease(version: string, tags: string[]): boolean {
  if (!VERSION_RE.test(version) || version.startsWith('v')) {
    throw new Error(`Invalid version: "${version}" (expected 1.2.3 or 1.2.3-beta-1)`);
  }
  const newest = newestVersion(tags);
  if (newest === null || compareVersions(version, newest) > 0) return true;
  if (newest === `v${version}`) return false;
  throw new Error(`Version ${version} is not newer than the latest release ${newest}.`);
}
