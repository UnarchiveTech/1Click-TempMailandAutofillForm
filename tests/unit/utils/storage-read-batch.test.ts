import { expect, test } from 'bun:test';
import { createStorageReadBatcher } from '@/utils/storage/storage-read-batch.js';

test('storage keys with prototype names remain own data properties', async () => {
  const read = createStorageReadBatcher({ get: async () => JSON.parse('{"__proto__":{"n":1}}') });
  const result = await read('__proto__');
  expect(Object.keys(result)).toEqual(['__proto__']);
  expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
  expect(Object.getOwnPropertyDescriptor(result, '__proto__')?.value).toEqual({ n: 1 });
});

test('concurrent readers share one native get with independent values and key scopes', async () => {
  const calls: string[][] = [];
  const read = createStorageReadBatcher({
    get: async (keys) => {
      calls.push(keys);
      return { a: { n: 1 }, b: 2 };
    },
  });
  const [first, second] = await Promise.all([read(['a']), read(['a', 'b', 'missing'])]);
  expect(calls).toEqual([['a', 'b', 'missing']]);
  expect(Object.keys(first)).toEqual(['a']);
  expect(second).not.toHaveProperty('missing');
  (first.a as { n: number }).n = 99;
  expect(second.a).toEqual({ n: 1 });
});
test('reads after writes do not reuse an earlier snapshot', async () => {
  let value = 1;
  const read = createStorageReadBatcher({ get: async () => ({ value }) });
  expect(await read('value')).toEqual({ value: 1 });
  value = 2;
  expect(await read('value')).toEqual({ value: 2 });
});
test('failed batches reject every reader and the following batch can recover', async () => {
  let fail = true;
  const read = createStorageReadBatcher({
    get: async () => {
      if (fail) throw new Error('storage unavailable');
      return { a: 1 };
    },
  });
  const results = await Promise.allSettled([read('a'), read('b')]);
  expect(results.every((result) => result.status === 'rejected')).toBe(true);
  fail = false;
  expect(await read('a')).toEqual({ a: 1 });
});
