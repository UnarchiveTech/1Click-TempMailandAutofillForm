import { expect, test } from 'bun:test';
import {
  balance,
  type ShardFile,
  type TimingAttempt,
} from '../../../../scripts/e2e/e2e-shard-plan';

test('balances measured files deterministically and assigns every file once', () => {
  const files: ShardFile[] = Array.from({ length: 8 }, (_, i) => ({
    file: `tests/e2e/${i}.e2e.ts`,
    count: 1,
  }));
  const attempts: TimingAttempt[] = files.map(({ file }, i) => ({
    file,
    project: 'extension-chrome',
    durationMs: (i + 1) * 1000,
    status: 'passed',
    retry: 0,
  }));
  const result = balance(files, attempts, 'extension-chrome');
  expect(result.map((group) => group.weight)).toEqual([9000, 9000, 9000, 9000]);
  expect(result.flatMap((group) => group.files).sort()).toEqual(
    files.map((file) => file.file).sort()
  );
  expect(balance([...files].reverse(), attempts, 'extension-chrome')).toEqual(result);
});

test('uses test counts for unseen files and ignores retries, skips and other projects', () => {
  const files = [
    { file: 'known', count: 1 },
    { file: 'new', count: 3 },
  ];
  const attempts: TimingAttempt[] = [
    { file: 'known', project: 'p', durationMs: 1000, status: 'passed', retry: 0 },
    { file: 'known', project: 'p', durationMs: 90000, status: 'passed', retry: 1 },
    { file: 'new', project: 'other', durationMs: 90000, status: 'passed', retry: 0 },
  ];
  const result = balance(files, attempts, 'p', 2);
  expect(result[0]).toEqual({ files: ['new'], weight: 3000 });
  expect(result[1]).toEqual({ files: ['known'], weight: 1000 });
});
