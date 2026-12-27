import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';

import {
  applyLabelChanges,
  editEmailLabel,
  getEmailLabelCatalog,
  hashLabelColor,
  labelColorFor,
  labelIconFor,
  mergeLabelsIntoCatalog,
  saveMessageLabels,
  setEmailLabelCatalog,
  undoLabelChanges,
  updateEmailLabelCatalog,
} from '@/utils/email/email-label-catalog.js';

// Restore module mocks so nothing leaks into later test files (one Bun process).
afterAll(() => {
  mock.restore();
});
const store: Record<string, unknown> = {};
const sessionStore: Record<string, unknown> = {};

const fakeBrowser = {
  storage: {
    local: {
      get: async (keys?: string | string[] | null) => {
        const list = Array.isArray(keys) ? keys : keys ? [keys] : [];
        const result: Record<string, unknown> = {};
        for (const key of list) if (key in store) result[key] = store[key];
        return result;
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(store, items);
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key];
      },
    },
    session: {
      get: async (keys?: string | string[] | null) => {
        if (keys === null || keys === undefined) return { ...sessionStore };
        const list = Array.isArray(keys) ? keys : [keys];
        const result: Record<string, unknown> = {};
        for (const key of list) if (key in sessionStore) result[key] = sessionStore[key];
        return result;
      },
      set: async (items: Record<string, unknown>) => {
        Object.assign(sessionStore, items);
      },
      remove: async (keys: string | string[]) => {
        for (const key of Array.isArray(keys) ? keys : [keys]) delete sessionStore[key];
      },
    },
  },
};

mock.module('wxt/browser', () => ({ browser: fakeBrowser }));
Object.assign(globalThis, { browser: fakeBrowser });

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
});

describe('hashLabelColor', () => {
  test('is deterministic for the same name', () => {
    expect(hashLabelColor('Work')).toBe(hashLabelColor('Work'));
  });

  test('is case-insensitive', () => {
    expect(hashLabelColor('Work')).toBe(hashLabelColor('work'));
    expect(hashLabelColor('Work')).toBe(hashLabelColor('WORK'));
  });

  test('returns distinct colors for different names', () => {
    const colors = new Set(
      ['Work', 'Personal', 'Banking', 'Shopping', 'Travel'].map(hashLabelColor)
    );
    expect(colors.size).toBe(5);
  });

  test('returns a #rrggbb hex color', () => {
    expect(hashLabelColor('Spam')).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('labelColorFor', () => {
  const defs = [
    { name: 'Work', color: '#ff0000' },
    { name: 'Personal', color: '#00ff00' },
  ];

  test('resolves exact name', () => {
    expect(labelColorFor(defs, 'Work')).toBe('#ff0000');
  });

  test('resolves case-insensitively', () => {
    expect(labelColorFor(defs, 'personal')).toBe('#00ff00');
    expect(labelColorFor(defs, 'PERSONAL')).toBe('#00ff00');
  });

  test('falls back to a stable hash color for unknown labels', () => {
    expect(labelColorFor(defs, 'Spam')).toBe(hashLabelColor('Spam'));
    expect(labelColorFor(defs, 'spam')).toBe(hashLabelColor('Spam'));
    // Different uncataloged labels get different colors.
    expect(labelColorFor(defs, 'Spam')).not.toBe(labelColorFor(defs, 'Receipts'));
  });
});

describe('mergeLabelsIntoCatalog', () => {
  test('appends new labels with a hash color', () => {
    const merged = mergeLabelsIntoCatalog(
      [{ name: 'Work', color: '#ff0000' }],
      ['Work', '  Spam  ']
    );
    expect(merged).toEqual([
      { name: 'Work', color: '#ff0000' },
      { name: 'Spam', color: hashLabelColor('Spam'), colorMode: 'sender' },
    ]);
  });

  test('does not duplicate existing names (case-insensitive)', () => {
    const merged = mergeLabelsIntoCatalog([{ name: 'Work', color: '#ff0000' }], ['work']);
    expect(merged).toEqual([{ name: 'Work', color: '#ff0000' }]);
    expect(merged).toHaveLength(1);
  });
});

describe('catalog storage round-trip', () => {
  test('saving a stale dialog preserves concurrent additions and applies removals', async () => {
    store.emailLabels = { first: ['Old', 'Concurrent'] };
    await saveMessageLabels('first', ['New'], '#222222', {}, ['Old']);
    expect(store.emailLabels).toEqual({ first: ['Concurrent', 'New'] });
  });

  test('a stale message dialog does not recreate a concurrently deleted catalog label', async () => {
    store.emailLabels = {};
    store.emailLabelCatalog = [];
    await saveMessageLabels('first', ['Deleted', 'New'], '#222222', {}, ['Deleted']);
    expect(store.emailLabels).toEqual({ first: ['New'] });
    expect(store.emailLabelCatalog).toEqual([{ name: 'New', color: '#222222', icon: 'label' }]);
  });

  test('a bulk edit applies the original delta after a concurrent label arrives', () => {
    const baseline = ['Old'];
    const desired = ['Old', 'New'];
    expect(applyLabelChanges(['Old', 'Concurrent'], baseline, desired)).toEqual([
      'Old',
      'Concurrent',
      'New',
    ]);
  });

  test('undo reverses only applied changes while preserving later changes', () => {
    const before = ['Old', 'Existing'];
    const after = applyLabelChanges(before, ['Old', 'Existing'], ['Existing', 'Added']);
    const later = [...after, 'Concurrent'];
    expect(
      undoLabelChanges({ first: later, second: ['Other'] }, { first: { before, after } })
    ).toEqual({
      first: ['Existing', 'Concurrent', 'Old'],
      second: ['Other'],
    });
    expect(applyLabelChanges(['Concurrent'], ['Added'], [])).toEqual(['Concurrent']);
  });

  test('saves assignments and definitions atomically without rolling back concurrent data', async () => {
    store.emailLabels = { earlier: ['Existing'] };
    store.emailLabelCatalog = [{ name: 'Existing', color: '#111111' }];
    await Promise.all([
      saveMessageLabels('first', ['New'], '#222222', {}, []),
      saveMessageLabels('second', ['New'], '#333333', {}, []),
    ]);
    expect(store.emailLabels).toEqual({ earlier: ['Existing'], first: ['New'], second: ['New'] });
    expect(store.emailLabelCatalog).toEqual([
      { name: 'Existing', color: '#111111' },
      { name: 'New', color: '#222222', icon: 'label' },
    ]);
  });

  test('a failed combined write leaves catalog and assignments unchanged', async () => {
    store.emailLabels = { earlier: ['Existing'] };
    store.emailLabelCatalog = [{ name: 'Existing', color: '#111111' }];
    const original = fakeBrowser.storage.local.set;
    fakeBrowser.storage.local.set = async () => {
      throw new Error('storage failed');
    };
    try {
      await expect(saveMessageLabels('first', ['New'], '#222222', {}, [])).rejects.toThrow();
      expect(store.emailLabels).toEqual({ earlier: ['Existing'] });
      expect(store.emailLabelCatalog).toEqual([{ name: 'Existing', color: '#111111' }]);
    } finally {
      fakeBrowser.storage.local.set = original;
    }
  });
  test('concurrent catalog updates retain both entries', async () => {
    store.emailLabelCatalog = [{ name: 'Existing', color: '#111111' }];
    await Promise.all([
      updateEmailLabelCatalog((current) => [...current, { name: 'First', color: '#222222' }]),
      updateEmailLabelCatalog((current) => [...current, { name: 'Second', color: '#333333' }]),
    ]);
    expect(store.emailLabelCatalog).toEqual([
      { name: 'Existing', color: '#111111' },
      { name: 'First', color: '#222222' },
      { name: 'Second', color: '#333333' },
    ]);
  });
  test('renames the live assignments and catalog in one commit', async () => {
    store.emailLabels = { one: ['Old'], newer: ['Old', 'Other'] };
    store.emailLabelCatalog = [{ name: 'Old', color: '#111111' }];
    const originalSet = fakeBrowser.storage.local.set;
    const writes: Record<string, unknown>[] = [];
    fakeBrowser.storage.local.set = async (items) => {
      writes.push(items);
      await originalSet(items);
    };
    try {
      expect(await editEmailLabel('Old', { name: 'New', color: '#222222' })).toBe(true);
      expect(writes).toHaveLength(1);
      expect(writes[0]).toEqual({
        emailLabels: { one: ['New'], newer: ['New', 'Other'] },
        emailLabelCatalog: [{ name: 'New', color: '#222222' }],
        emailLabelsRevision: expect.any(String),
      });
    } finally {
      fakeBrowser.storage.local.set = originalSet;
    }
  });

  test('rejects a duplicate without changing assignments or catalog', async () => {
    store.emailLabels = { one: ['Old'], two: ['Other'] };
    store.emailLabelCatalog = [{ name: 'Old', color: '#111111' }];
    expect(await editEmailLabel('Old', { name: 'other', color: '#222222' })).toBe(false);
    expect(store.emailLabels).toEqual({ one: ['Old'], two: ['Other'] });
    expect(store.emailLabelCatalog).toEqual([{ name: 'Old', color: '#111111' }]);
  });
  test('rejects a name carried only by message assignments', async () => {
    // 'Ghost' is not in the catalog, but a message references it - renaming
    // onto that name would merge two labels that render separately today.
    store.emailLabels = { one: ['Old'], two: ['Ghost'] };
    store.emailLabelCatalog = [{ name: 'Old', color: '#111111' }];
    expect(await editEmailLabel('Old', { name: 'ghost', color: '#222222' })).toBe(false);
    expect(store.emailLabels).toEqual({ one: ['Old'], two: ['Ghost'] });
  });

  test('a same-name rename still rejects a case-variant assignment', async () => {
    store.emailLabels = { one: ['Old'], two: ['old'] };
    store.emailLabelCatalog = [{ name: 'Old', color: '#111111' }];
    expect(await editEmailLabel('Old', { name: 'Old', color: '#222222' })).toBe(false);
  });

  test('individual icons survive persistence and merge, with safe legacy/invalid fallbacks', async () => {
    await setEmailLabelCatalog([{ name: 'Receipts', color: '#ff0000', icon: 'description' }]);
    const defs = await getEmailLabelCatalog();
    expect(labelIconFor(defs, 'receipts')).toBe('description');
    expect(labelIconFor(mergeLabelsIntoCatalog(defs, ['New']), 'Receipts')).toBe('description');
    expect(labelIconFor([], 'Legacy')).toBe('label');
    store.emailLabelCatalog = [{ name: 'Invalid', color: '#ff0000', icon: '<script>' }];
    expect(labelIconFor(await getEmailLabelCatalog(), 'Invalid')).toBe('label');
  });
  test('writes and reads typed definitions', async () => {
    await setEmailLabelCatalog([
      { name: 'Work', color: '#ff0000' },
      { name: 'Personal', color: '#00ff00' },
    ]);
    expect(store.emailLabelCatalog).toEqual([
      { name: 'Work', color: '#ff0000' },
      { name: 'Personal', color: '#00ff00' },
    ]);
    expect(await getEmailLabelCatalog()).toEqual([
      { name: 'Work', color: '#ff0000' },
      { name: 'Personal', color: '#00ff00' },
    ]);
  });

  test('drops entries missing name or color', async () => {
    store.emailLabelCatalog = [
      { name: 'Work', color: '#ff0000' },
      { name: '' },
      { color: '#00ff00' },
      'garbage',
      42,
      null,
    ];
    expect(await getEmailLabelCatalog()).toEqual([{ name: 'Work', color: '#ff0000' }]);
  });

  test('returns [] when storage is missing or malformed', async () => {
    expect(await getEmailLabelCatalog()).toEqual([]);
    store.emailLabelCatalog = 'nope';
    expect(await getEmailLabelCatalog()).toEqual([]);
    store.emailLabelCatalog = 42;
    expect(await getEmailLabelCatalog()).toEqual([]);
  });
});
