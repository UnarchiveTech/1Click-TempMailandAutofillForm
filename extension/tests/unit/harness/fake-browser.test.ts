import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { createFakeBrowser } from '../helpers/fake-browser.js';

const fake = createFakeBrowser();
mock.module('wxt/browser', () => ({ browser: fake.browser }));
afterAll(() => mock.restore());
beforeEach(() => fake.reset());

const { local } = fake.browser.storage;

describe('fake browser storage', () => {
  test('reads by name, list, defaults and everything', async () => {
    await local.set({ a: 1, b: 2 });
    expect(await local.get('a')).toEqual({ a: 1 });
    expect(await local.get(['a', 'missing'])).toEqual({ a: 1 });
    expect(await local.get({ b: 0, c: 3 })).toEqual({ b: 2, c: 3 });
    expect(await local.get()).toEqual({ a: 1, b: 2 });
  });

  test('holds copies, as real storage does', async () => {
    const value = { list: [1] };
    await local.set({ value });
    value.list.push(2);
    const read = (await local.get('value')).value as typeof value;
    read.list.push(3);
    expect(await local.get('value')).toEqual({ value: { list: [1] } });
  });

  test('reports changes with the area, and nothing for a missing key', async () => {
    const seen: unknown[] = [];
    const listener = (changes: unknown, area: string) => seen.push([changes, area]);
    fake.browser.storage.onChanged.addListener(listener);
    await local.set({ a: 1 });
    await local.remove(['a', 'missing']);
    await local.remove('missing');
    fake.browser.storage.onChanged.removeListener(listener);
    await local.set({ a: 2 });
    expect(seen).toEqual([
      [{ a: { oldValue: undefined, newValue: 1 } }, 'local'],
      [{ a: { oldValue: 1 } }, 'local'],
    ]);
  });
});

test('shipped code reads what the test seeds, and reset empties it', async () => {
  const { isDomainBlocked } = await import('@/utils/content/autofill-blocklist.js');
  fake.local.autofillBlocklist = ['example.com'];
  expect(await isDomainBlocked('login.example.com')).toBe(true);
  fake.reset();
  expect(await isDomainBlocked('login.example.com')).toBe(false);
});
