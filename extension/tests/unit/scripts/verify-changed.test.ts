import { expect, test } from 'bun:test';
import { dependencyTests, selectVerification } from '../../../../scripts/checks/verify-changed';

const clipboard = 'src/utils/clipboard/clipboard.ts';
const clipboardTest = 'tests/unit/utils/clipboard/clipboard.test.ts';
const clipboardControls = 'tests/unit/utils/clipboard-controls.test.ts';
const mailbox = 'tests/e2e/mailbox-address-share.e2e.ts';
const smoke = 'tests/e2e/message-tabs.e2e.ts';
const files = [clipboard, clipboardTest, clipboardControls, mailbox, smoke];

test('focuses on matching unit tests and explicitly selected browser specs', () => {
  const plan = selectVerification([clipboard], files, [mailbox, mailbox]);
  expect(plan.lint).toEqual([clipboard]);
  expect(plan.unit).toEqual([clipboardControls, clipboardTest]);
  expect(plan.browser).toEqual([mailbox]);
  expect(plan.fullUnitReasons).toEqual([]);
});

test('runs the changed test files without selecting unrelated tests', () => {
  const plan = selectVerification([clipboardControls, mailbox], files);
  expect(plan.unit).toEqual([clipboardControls]);
  expect(plan.browser).toEqual([mailbox]);
  expect(plan.fullUnitReasons).toEqual([]);
});

test('widens coverage for shared inputs, deleted sources, and unmatched code', () => {
  const changes = ['src/utils/storage/schema.ts', clipboard, 'src/features/new-feature.ts'];
  const plan = selectVerification(
    changes,
    files.filter((file) => file !== clipboard)
  );
  expect(plan.fullUnitReasons).toEqual(changes);
  expect(plan.lint).toEqual([]);
});

test('selects the browser smoke test when the shared Playwright fixture changes', () => {
  const plan = selectVerification(['tests/e2e/fixtures.ts'], files);
  expect(plan.browser).toEqual([smoke]);
});

test('selects workflow and branch-protection tests for GitHub Actions changes', () => {
  const workflowTests = [
    'tests/unit/scripts/check-branch-protection.test.ts',
    'tests/unit/scripts/workflow-security.test.ts',
  ];
  const plan = selectVerification(
    ['.github/workflows/pr-validation.yml'],
    [...files, ...workflowTests]
  );
  expect(plan.unit).toEqual(workflowTests);
  expect(plan.fullUnitReasons).toEqual([]);
});

test('validates locale changes and omits deleted files from lint inputs', () => {
  const plan = selectVerification(['src/locales/en.json', 'docs/removed.md'], files);
  expect(plan.translations).toBe(true);
  expect(plan.lint).toEqual([]);
});

test('refuses missing browser specs and live tests', () => {
  const live = 'tests/live/signup.e2e.ts';
  expect(() => selectVerification([], files, ['tests/e2e/missing.e2e.ts'])).toThrow('--e2e');
  expect(() => selectVerification([], [...files, live], [live])).toThrow('--e2e');
});

test('selects transitive importers even when their filenames differ', () => {
  const sources: Record<string, string> = {
    'src/features/logic.ts': 'export const value = 1;',
    'src/features/wrapper.ts': "export { value } from './logic.js';",
    'tests/unit/behavior.test.ts': "import { value } from '@/features/wrapper';",
  };
  const paths = Object.keys(sources);
  const plan = selectVerification(
    [paths[0]],
    paths,
    [],
    dependencyTests(paths, (file) => sources[file])
  );
  expect(plan.unit).toEqual(['tests/unit/behavior.test.ts']);
  expect(plan.fullUnitReasons).toEqual([]);
});

test('retains the full suite fallback for unreferenced or deleted source files', () => {
  const paths = ['src/features/orphan.ts', 'tests/unit/other.test.ts'];
  const graph = dependencyTests(paths, () => '');
  expect(selectVerification([paths[0]], paths, [], graph).fullUnitReasons).toEqual([paths[0]]);
  expect(selectVerification(['src/features/deleted.ts'], paths, [], graph).fullUnitReasons).toEqual(
    ['src/features/deleted.ts']
  );
});

test('uses the full suite for a broad dependency graph', () => {
  const source = 'src/features/shared.ts';
  const tests = Array.from({ length: 101 }, (_, index) => `tests/unit/case-${index}.test.ts`);
  const graph = new Map([[source, new Set(tests)]]);
  const plan = selectVerification([source], [source, ...tests], [], graph);
  expect(plan.fullUnitReasons).toContain('more than 100 related unit tests');
});
