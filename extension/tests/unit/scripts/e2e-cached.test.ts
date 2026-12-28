/** The e2e cache may only skip a file that passed first time with identical inputs. */
import { describe, expect, it } from 'bun:test';
import { passedSpecs, type Report, specKey } from '../../../../scripts/e2e/e2e-cached';

const result = (status: string, retry = 0) => ({ tests: [{ status, results: [{ retry }] }] });

describe('passedSpecs', () => {
  it('keeps only files where every test passed on the first try', () => {
    const report: Report = {
      suites: [
        { file: 'ok.e2e.ts', specs: [result('expected'), result('skipped')] },
        { file: 'failed.e2e.ts', specs: [result('expected'), result('unexpected')] },
        { file: 'flaky.e2e.ts', specs: [result('flaky', 1)] },
        { file: 'retried.e2e.ts', specs: [result('expected', 1)] },
      ],
    };
    expect([...passedSpecs(report)]).toEqual(['ok.e2e.ts']);
  });

  it('counts a failure inside a nested describe block against its file', () => {
    const report: Report = {
      suites: [
        {
          file: 'a.e2e.ts',
          specs: [result('expected')],
          suites: [{ specs: [result('unexpected')] }],
        },
      ],
    };
    expect(passedSpecs(report).size).toBe(0);
  });

  it('trusts nothing when the run itself reported an error', () => {
    const report: Report = {
      errors: [{ message: 'web server failed' }],
      suites: [{ file: 'ok.e2e.ts', specs: [result('expected')] }],
    };
    expect(passedSpecs(report).size).toBe(0);
  });
});

describe('specKey', () => {
  it('changes with the shared inputs or the file itself', () => {
    const key = specKey('build-1', 'a.e2e.ts', 'body');
    expect(specKey('build-1', 'a.e2e.ts', 'body')).toBe(key);
    expect(specKey('build-2', 'a.e2e.ts', 'body')).not.toBe(key);
    expect(specKey('build-1', 'a.e2e.ts', 'edited')).not.toBe(key);
  });
});
