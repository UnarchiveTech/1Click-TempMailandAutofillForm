import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

const store: Record<string, unknown> = {};

mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async (keys: string | string[]) =>
          Object.fromEntries(
            [keys].flat().flatMap((key) => (key in store ? [[key, store[key]]] : []))
          ),
        set: async (values: Record<string, unknown>) => Object.assign(store, values),
      },
    },
  },
}));

const { DECODED_NAMES_FLAG, decodeStoredName, decodeStoredNames } = await import(
  '@/utils/storage/decode-stored-names.js'
);
const { validateTextInput } = await import('@/utils/validation.js');

afterAll(() => mock.restore());
beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
});

describe('stored name repair', () => {
  test('validateTextInput keeps the typed characters', () => {
    expect(validateTextInput(` O'Brien & "Sons" <x> `, 'Name')).toBe(`O'Brien & "Sons" <x>`);
  });

  test('undoes repeated encoding', () => {
    expect(decodeStoredName('O&amp;amp;#39;Brien')).toBe("O'Brien");
    expect(decodeStoredName('A &copy; B')).toBe('A &copy; B');
  });

  test('repairs identities, filters, tags and tag references once', async () => {
    store.identities = [{ id: '1', name: 'R&amp;D', lastNames: 'O&#39;Brien', address: '&amp;' }];
    store.savedSearchFilters = [{ id: 'f', name: 'Tom&#39;s', searchQuery: '&amp;' }];
    store.addresses = [{ id: 'a', tags: [{ name: 'R&amp;D', color: '#000' }] }];
    store.mailboxRules = [{ tag: 'R&amp;D', match: 'subject &amp; body' }];

    await decodeStoredNames();

    expect(store.identities).toEqual([
      { id: '1', name: 'R&D', lastNames: "O'Brien", address: '&amp;' },
    ]);
    expect(store.savedSearchFilters).toEqual([{ id: 'f', name: "Tom's", searchQuery: '&amp;' }]);
    expect(store.addresses).toEqual([{ id: 'a', tags: [{ name: 'R&D', color: '#000' }] }]);
    expect(store.mailboxRules).toEqual([{ tag: 'R&D', match: 'subject &amp; body' }]);
    expect(store[DECODED_NAMES_FLAG]).toBe(true);

    // Text typed after the repair is left alone.
    store.identities = [{ id: '1', name: '&amp;' }];
    await decodeStoredNames();
    expect(store.identities).toEqual([{ id: '1', name: '&amp;' }]);
  });
});
