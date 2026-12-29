import { describe, expect, test } from 'bun:test';
import { evaluateChangeNotes } from '../../../../scripts/checks/check-change-notes.js';

const note = 'engineering/docs/changes/v3.0.0-beta-106/freebuff.md';

describe('evaluateChangeNotes', () => {
  test('no code change owes nothing', () => {
    expect(evaluateChangeNotes([]).ok).toBe(true);
    expect(evaluateChangeNotes(['README.md', 'docs/changes/README.md']).ok).toBe(true);
    expect(evaluateChangeNotes(['tests/unit/foo.test.ts', 'docs-site/content/x.md']).ok).toBe(true);
  });

  test('a code change plus a release note passes', () => {
    for (const code of [
      'src/entrypoints/background/x.ts',
      'scripts/check-change-notes.ts',
      'wxt.config.ts',
    ]) {
      const verdict = evaluateChangeNotes([code, note]);
      expect(verdict.ok).toBe(true);
      expect(verdict.codeFiles).toEqual([code]);
      expect(verdict.noteFiles).toEqual([note]);
    }
  });

  test('a code change without a note fails and names the code files', () => {
    const verdict = evaluateChangeNotes(['src/ui/App.svelte', 'scripts/gate.ts']);
    expect(verdict.ok).toBe(false);
    expect(verdict.codeFiles).toEqual(['src/ui/App.svelte', 'scripts/gate.ts']);
    expect(verdict.noteFiles).toEqual([]);
  });

  test('only the release/agent path shape counts as a note', () => {
    for (const wrong of [
      'engineering/docs/changes/README.md',
      'engineering/docs/changes/freebuff.md',
      'engineering/docs/changes/v3.0.0-beta-106/nested/freebuff.md',
      'engineering/docs/notes/v3.0.0-beta-106/freebuff.md',
      'engineering/docs/changes/v3.0.0-beta-106/freebuff.txt',
      'docs/changes/v3.0.0-beta-106/freebuff.md',
    ]) {
      const verdict = evaluateChangeNotes(['src/a.ts', wrong]);
      expect(verdict.ok).toBe(false);
      expect(verdict.noteFiles).toEqual([]);
    }
  });

  test('paths are normalized and de-duplicated', () => {
    const verdict = evaluateChangeNotes([
      '.\\src\\a.ts',
      './src/a.ts',
      'src/a.ts',
      'extension/src/a.ts',
      'engineering\\docs\\changes\\v3.0.0-beta-106\\codex.md',
    ]);
    expect(verdict.ok).toBe(true);
    expect(verdict.codeFiles).toEqual(['src/a.ts']);
    expect(verdict.noteFiles).toEqual(['engineering/docs/changes/v3.0.0-beta-106/codex.md']);
  });

  test('a prefix match does not leak into similarly named directories', () => {
    const verdict = evaluateChangeNotes(['src-other/a.ts', 'scripts2/b.ts']);
    expect(verdict.ok).toBe(true);
    expect(verdict.codeFiles).toEqual([]);
  });

  test('root build configs owe a note like code does', () => {
    for (const config of [
      'tsconfig.json',
      'tsconfig.ts-only.json',
      'vite.config.ts',
      'wxt.config.ts',
      'wxt.config.mjs',
      'biome.json',
      'biome.jsonc',
      'bunfig.toml',
      'playwright.config.ts',
      'playwright.webkit.config.ts',
      'lefthook.yml',
      'lefthook.yaml',
    ]) {
      const verdict = evaluateChangeNotes([config]);
      expect(verdict.ok).toBe(false);
      expect(verdict.codeFiles).toEqual([config]);
      expect(evaluateChangeNotes([config, note]).ok).toBe(true);
    }
  });

  test('manifest, lockfile, workflows and nested configs stay out of scope', () => {
    for (const notCode of [
      'package.json',
      'bun.lock',
      'scripts/package.json',
      'scripts/bun.lock',
      '.github/workflows/pr-validation.yml',
      'docs-site/tsconfig.json',
      'nested/bunfig.toml',
      'tsconfig.md',
      'src-config/tsconfig.json',
    ]) {
      const verdict = evaluateChangeNotes([notCode]);
      expect(verdict.ok).toBe(true);
      expect(verdict.codeFiles).toEqual([]);
    }
  });
});
