import { expect, test } from 'bun:test';
import { createExportPreparation } from '@/features/backup/export-preparation.js';

test('prepares both formats once and separates category/password/secret choices', async () => {
  let calls = 0;
  const cache = createExportPreparation(async () => ++calls);
  const selection = { categories: ['settings' as const] };
  expect(await cache.get(selection)).toBe(1);
  expect(await cache.get(selection)).toBe(1);
  expect(await cache.get({ ...selection, format: 'zip' })).toBe(2);
  expect(await cache.get({ ...selection, password: 'different' })).toBe(3);
  expect(await cache.get({ ...selection, excludeSecrets: true })).toBe(4);
  cache.dispose();
  await expect(cache.get(selection)).rejects.toThrow();
});

test('storage invalidation during preparation cannot return an old snapshot', async () => {
  let complete: (value: string) => void = () => {};
  let calls = 0;
  const cache = createExportPreparation(() =>
    ++calls === 1
      ? new Promise<string>((resolve) => {
          complete = resolve;
        })
      : Promise.resolve('fresh')
  );
  const pending = cache.get({ categories: ['settings'] });
  cache.invalidate();
  complete('stale');
  expect(await pending).toBe('fresh');
  expect(calls).toBe(2);
  cache.dispose();
});

test('failed warmup is evicted so explicit export can retry', async () => {
  let calls = 0;
  const cache = createExportPreparation(async () => {
    if (++calls === 1) throw new Error('fixture');
    return 'ok';
  });
  await expect(cache.get({ categories: ['settings'] })).rejects.toThrow();
  expect(await cache.get({ categories: ['settings'] })).toBe('ok');
  cache.dispose();
});
