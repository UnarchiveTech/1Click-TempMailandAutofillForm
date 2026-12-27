import { expect, test } from 'bun:test';
import { inspectStorageKeys, inspectStorageSizes } from '@/utils/storage/storage-inspection.js';

test('native inspection never reads stored values and bounds concurrent accounting', async () => {
  let active = 0;
  let peak = 0;
  const keys = Array.from({ length: 30 }, (_, i) => `mail-${i}`);
  const sizes = await inspectStorageSizes({
    get: async () => {
      throw new Error('must not deserialize storage');
    },
    getKeys: async () => keys,
    getBytesInUse: async () => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return 100;
    },
  });
  expect(peak).toBeLessThanOrEqual(8);
  expect(Object.keys(sizes)).toEqual(keys);
  expect(Object.values(sizes).reduce((a, b) => a + b, 0)).toBe(3000);
});
test('older storage APIs keep JSON-value accounting and expose a reusable snapshot', async () => {
  const snapshot = { message: '你好', setting: true };
  const area = { get: async () => snapshot };
  expect(await inspectStorageKeys(area)).toEqual({ keys: ['message', 'setting'], snapshot });
  expect(await inspectStorageSizes(area)).toEqual({ message: 8, setting: 4 });
});
