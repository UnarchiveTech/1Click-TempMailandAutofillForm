/**
 * Release version order, shared by `bump-version` and the release workflow.
 *
 * SemVer, except that a pre-release is split at "-" as well as "." so the
 * repository's `beta-12` is newer than `beta-9`.
 */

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
