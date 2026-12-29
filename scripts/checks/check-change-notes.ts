/**
 * check-change-notes.ts - fail when a code change ships without its note.
 *
 * AGENTS.md asks every shipped code change to write
 * `docs/changes/<release>/<agent>.md` in the same commit. That rule was
 * advisory: `pr-validation.yml` ignores `docs/**`, so a PR that changed `src/`
 * and wrote no note passed every gate. This gate makes the rule executable.
 *
 * WHAT COUNTS AS CODE. `src/`, `scripts/`, and the ROOT build/tooling configs
 * that decide what ships or how it is checked: `tsconfig*.json`,
 * `vite.config.*`, `wxt.config.*`, `biome.json(c)`, `bunfig.toml`,
 * `playwright*.config.*` and `lefthook.yml`. A changed `target`, `include`,
 * plugin, lint rule or gate wiring changes the release just as a `.ts` file
 * does, so it owes the same note. Tests alone do not owe one (they describe
 * behavior rather than changing it), and neither do docs, locales or
 * workflows.
 *
 * DELIBERATELY OUT OF SCOPE: `package.json` and the lockfile. Dependency and
 * manifest churn (Dependabot PRs included) has its own review path, and forcing
 * a note on every version bump would make the gate noise the moment it is
 * ignored. Nested configs (`docs-site/tsconfig.json`) are also excluded - the
 * patterns are anchored to the repository root.
 *
 * WHAT COUNTS AS A NOTE. Exactly `docs/changes/<release>/<agent>.md` - one
 * directory for the release tag and one file for the harness. `docs/changes/
 * README.md` (the convention's documentation) and deeper nesting do not match.
 * Any note file in the change set satisfies the release-level rule: agents
 * append to their own file, so one changed note per release is the intended
 * granularity, not one per source file.
 *
 * WHERE CHANGED FILES COME FROM, in order:
 *   1. `--files a,b` / `--files-file <path>` / `CHANGE_NOTES_FILES` - explicit,
 *      used by tests and by a caller that already computed the set.
 *   2. `CHANGE_NOTES_BASE` - `git diff --name-only <base> HEAD`. CI supplies
 *      the PR base or push `before` SHA and checks out full history for it.
 *   3. `git status --porcelain --untracked-files=all` - the local hook case,
 *      including a note that is still untracked. It is deliberately the whole
 *      working tree, not only the index: the audit chain runs outside
 *      lefthook too, and a note the author has written but not staged yet is
 *      still the note for this change.
 *
 * A DIFF THAT CANNOT BE COMPUTED FAILS CLOSED (exit 1): git refusing to answer
 * is not evidence that no note is owed.
 *
 * Run: `bun run check-change-notes` (also part of `bun run audit`).
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { REPO_ROOT } from '../lib/source-files';

/** Paths whose changes are product/build behavior and therefore owe a note. */
export const CODE_PREFIXES = ['src/', 'scripts/'] as const;

/**
 * Root-level build/tooling configs that also owe a note.
 *
 * Anchored with no `/`, so only the repository root matches: a nested
 * `docs-site/tsconfig.json` is documentation tooling, not what ships.
 */
export const BUILD_CONFIG_PATTERNS: readonly RegExp[] = [
  /^tsconfig(\.[^/]+)?\.json$/,
  /^(vite|wxt)\.config\.[cm]?[jt]s$/,
  /^biome\.jsonc?$/,
  /^bunfig\.toml$/,
  /^playwright(\.[^/]+)?\.config\.[cm]?[jt]s$/,
  /^lefthook\.ya?ml$/,
];

/** `scripts/` has its own manifest and lockfile; they are dependency churn, not code. */
const SCRIPTS_MANIFESTS: readonly string[] = ['scripts/package.json', 'scripts/bun.lock'];

/** True when a changed path is code or a root build config. */
export function isCodePath(path: string): boolean {
  if (SCRIPTS_MANIFESTS.includes(path)) return false;
  return (
    CODE_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix)) ||
    BUILD_CONFIG_PATTERNS.some((pattern) => pattern.test(path))
  );
}

/** Exactly engineering/docs/changes/<release>/<agent>.md - one directory, one file. */
const NOTE_PATH_RE = /^engineering\/docs\/changes\/[^/]+\/[^/]+\.md$/;

export interface ChangeNoteVerdict {
  /** Changed files under a code prefix. */
  codeFiles: string[];
  /** Changed files matching the release-note path shape. */
  noteFiles: string[];
  /** True when there is no code change, or a note accompanies it. */
  ok: boolean;
}

/**
 * Git reports forward slashes, relative to the checkout root; normalize the
 * hand-passed forms too. The `extension/` prefix is dropped so the code and
 * config patterns above read relative to the extension project.
 */
export function normalizeChangedPath(value: string): string {
  return value
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^extension\//, '');
}

/** Pure decision, so the rule is testable without a repository. */
export function evaluateChangeNotes(files: readonly string[]): ChangeNoteVerdict {
  const paths = [...new Set(files.map(normalizeChangedPath).filter(Boolean))];
  const codeFiles = paths.filter(isCodePath);
  const noteFiles = paths.filter((path) => NOTE_PATH_RE.test(path));
  return { codeFiles, noteFiles, ok: codeFiles.length === 0 || noteFiles.length > 0 };
}

function gitLines(args: string[]): string[] {
  const result = spawnSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' });
  if (result.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${result.stderr || `exit ${result.status}`}`);
  }
  return (
    String(result.stdout ?? '')
      .split('\n')
      // Only the end: a status line's leading space is its first column, and
      // dropping it cuts the first letter off every unstaged path.
      .map((line) => line.trimEnd())
      .filter(Boolean)
  );
}

/** Staged, unstaged and untracked paths; renames resolve to the NEW path. */
function workingTreeChanges(): string[] {
  return gitLines(['status', '--porcelain=v1', '--untracked-files=all']).map((line) => {
    const entry = line.slice(3).trim();
    const arrow = entry.indexOf(' -> ');
    return arrow === -1 ? entry : entry.slice(arrow + 4);
  });
}

function filesFromArgs(argv: string[]): string[] | undefined {
  const files: string[] = [];
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === '--files') {
      files.push(...(argv[index + 1] ?? '').split(','));
      index += 1;
    } else if (argv[index] === '--files-file') {
      const path = argv[index + 1];
      if (path) files.push(...readFileSync(path, 'utf8').split(/\r?\n/));
      index += 1;
    }
  }
  return files.length > 0 ? files : undefined;
}

function changedFiles(): string[] {
  const argv = process.argv.slice(2);
  const explicit = filesFromArgs(argv) ?? process.env.CHANGE_NOTES_FILES?.split(/\r?\n/);
  if (explicit) return explicit;

  const base = process.env.CHANGE_NOTES_BASE?.trim();
  if (base && !/^0+$/.test(base)) {
    return gitLines(['diff', '--name-only', base, 'HEAD']);
  }
  return workingTreeChanges();
}

function main(): number {
  const verdict = evaluateChangeNotes(changedFiles());
  if (verdict.ok) {
    console.log(
      verdict.codeFiles.length === 0
        ? '✓ no code changes, so no change note is owed.'
        : `✓ change note present (${verdict.codeFiles.length} code file(s), ${verdict.noteFiles.length} note file(s)).`
    );
    return 0;
  }

  console.error('\n❌ code changed without a release change note:\n');
  for (const file of verdict.codeFiles.slice(0, 20)) console.error(`    ${file}`);
  if (verdict.codeFiles.length > 20) {
    console.error(`    … and ${verdict.codeFiles.length - 20} more`);
  }
  console.error(
    '\nAdd a note at engineering/docs/changes/<release>/<agent>.md in the same commit\n' +
      '(<release> is the version tag, <agent> is the harness, e.g. freebuff.md).\n' +
      'See engineering/docs/changes/README.md for what an entry records.\n'
  );
  return 1;
}

if (import.meta.main) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(
      `check-change-notes: ${error instanceof Error ? error.message : String(error)}\n` +
        'Refusing to pass when the changed-file set cannot be determined.'
    );
    process.exit(1);
  }
}
