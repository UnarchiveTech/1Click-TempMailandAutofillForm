import { expect, spyOn, test } from 'bun:test';
import {
  commitMailboxPatch,
  isMailboxRecordKey,
  mailboxRecordKeys,
  readMailboxBags,
  removeMailboxBags,
} from '@/utils/storage/mailbox-record-storage.js';

const bag = 'storedEmailsByAddress_test';
const mail = (id: string) => ({
  id,
  subject: `你好 🌍 ${id}`,
  body: 'Receipt text '.repeat(256),
  received_at: 1234567890,
});
function fixture() {
  const store: Record<string, unknown> = {};
  const writes: Record<string, unknown>[] = [];
  const gets: string[][] = [];
  let fault: 'stage' | 'commit-before' | 'commit-after' | 'cleanup' | 'quota' | null = null;
  const area = {
    get: async (keys: string[]) => {
      gets.push(keys);
      return structuredClone(
        Object.fromEntries(keys.filter((key) => key in store).map((key) => [key, store[key]]))
      );
    },
    getKeys: async () => Object.keys(store),
    set: async (items: Record<string, unknown>) => {
      if ((fault === 'stage' || fault === 'quota') && Object.keys(items).some(isMailboxRecordKey))
        throw new Error(
          fault === 'quota' ? 'QUOTA_BYTES quota exceeded' : 'Extension context invalidated'
        );
      if (fault === 'commit-before' && bag in items)
        throw new Error('Extension context invalidated');
      writes.push(structuredClone(items));
      Object.assign(store, structuredClone(items));
      if (fault === 'commit-after' && bag in items)
        throw new Error('Extension context invalidated');
    },
    remove: async (keys: string | string[]) => {
      if (fault === 'cleanup') throw new Error('Extension context invalidated');
      for (const key of typeof keys === 'string' ? [keys] : keys) delete store[key];
    },
  };
  return {
    store,
    writes,
    gets,
    area,
    fault: (value: typeof fault) => {
      fault = value;
    },
  };
}

test('legacy arrays migrate without changing fields, ordering or duplicate IDs', async () => {
  const { store, area, writes } = fixture();
  const messages = [
    mail('2'),
    { ...mail('1'), attachments: [{ filename: '資料.pdf', mimeType: 'application/pdf' }] },
    mail('1'),
  ];
  store[bag] = structuredClone(messages);
  store.unrelated = { keep: 'unchanged' };
  await commitMailboxPatch(area, {
    [bag]: messages,
    metadata: { count: 3 },
    seenEmailIds: ['1', '2'],
  });
  expect((await readMailboxBags(area, [bag]))[bag]).toEqual(messages);
  expect(store.unrelated).toEqual({ keep: 'unchanged' });
  expect(mailboxRecordKeys(bag, store[bag])).toHaveLength(3);
  expect(writes[0]).not.toHaveProperty(bag);
  expect(writes[writes.length - 1]).toMatchObject({
    metadata: { count: 3 },
    seenEmailIds: ['1', '2'],
  });
});

test('a capped 100-message arrival writes one body and a small manifest, not the existing bodies', async () => {
  const { store, area, writes } = fixture();
  const messages = Array.from({ length: 100 }, (_, i) => mail(String(i)));
  store[bag] = structuredClone(messages);
  await commitMailboxPatch(area, { [bag]: messages });
  writes.length = 0;
  const existing = (await readMailboxBags(area, [bag]))[bag];
  const next = [mail('new'), ...existing].slice(0, 100);
  const digest = spyOn(crypto.subtle, 'digest');
  try {
    await commitMailboxPatch(area, { [bag]: next, seenEmailIds: ['new'] });
    expect(digest).toHaveBeenCalledTimes(1);
  } finally {
    digest.mockRestore();
  }
  const bodies = writes.flatMap((patch) => Object.keys(patch).filter(isMailboxRecordKey));
  expect(bodies).toHaveLength(1);
  expect((await readMailboxBags(area, [bag]))[bag]).toEqual(next);
  expect(JSON.stringify(writes).length).toBeLessThan(JSON.stringify(messages).length / 8);
  expect(Object.keys(store).filter(isMailboxRecordKey)).toHaveLength(100);
});

test('changing one message rewrites only that record and retires its old body', async () => {
  const { store, area, writes } = fixture();
  await commitMailboxPatch(area, { [bag]: [mail('a'), mail('b')] });
  const oldKeys = mailboxRecordKeys(bag, store[bag]);
  writes.length = 0;
  const messages = (await readMailboxBags(area, [bag]))[bag];
  messages[1].subject = 'Changed';
  await commitMailboxPatch(area, { [bag]: messages });
  expect(writes.flatMap((patch) => Object.keys(patch).filter(isMailboxRecordKey))).toHaveLength(1);
  expect(store[oldKeys[0]]).toBeDefined();
  expect(store[oldKeys[1]]).toBeUndefined();
});

test('in-place nested edits invalidate the read proof instead of silently reusing an old body', async () => {
  const { area, writes } = fixture();
  await commitMailboxPatch(area, { [bag]: [{ ...mail('a'), custom: { values: ['before'] } }] });
  const messages = (await readMailboxBags(area, [bag]))[bag];
  (messages[0] as unknown as { custom: { values: string[] } }).custom.values[0] = 'after';
  writes.length = 0;
  await commitMailboxPatch(area, { [bag]: messages });
  expect(writes.flatMap((patch) => Object.keys(patch).filter(isMailboxRecordKey))).toHaveLength(1);
  expect((await readMailboxBags(area, [bag]))[bag][0]).toMatchObject({
    custom: { values: ['after'] },
  });
});

test('duplicate identical records remain independently mutable after hydration', async () => {
  const { area } = fixture();
  await commitMailboxPatch(area, { [bag]: [mail('a'), mail('a')] });
  const messages = (await readMailboxBags(area, [bag]))[bag];
  messages[0].subject = 'Changed';
  expect(messages[1].subject).not.toBe('Changed');
});

test('identical writes skip body and manifest changes while retaining coupled metadata', async () => {
  const { area, writes } = fixture();
  await commitMailboxPatch(area, { [bag]: [mail('a')] });
  writes.length = 0;
  await commitMailboxPatch(area, { [bag]: (await readMailboxBags(area, [bag]))[bag], metadata: 2 });
  expect(writes).toEqual([{ metadata: 2 }]);
});

for (const mode of ['stage', 'commit-before'] as const) {
  test(`${mode} failure never replaces the original mailbox or metadata`, async () => {
    const { store, area, fault } = fixture();
    store[bag] = [mail('original')];
    store.metadata = 1;
    fault(mode);
    await expect(commitMailboxPatch(area, { [bag]: [mail('new')], metadata: 2 })).rejects.toThrow();
    expect(store[bag]).toEqual([mail('original')]);
    expect(store.metadata).toBe(1);
  });
}

test('an uncertain commit that actually landed keeps every referenced staged record', async () => {
  const { store, area, fault } = fixture();
  store[bag] = [mail('original')];
  fault('commit-after');
  await expect(commitMailboxPatch(area, { [bag]: [mail('new')] })).rejects.toThrow();
  fault(null);
  expect((await readMailboxBags(area, [bag]))[bag]).toEqual([mail('new')]);
});

test('post-commit cleanup failure retains the readable new mailbox', async () => {
  const { area, fault } = fixture();
  await commitMailboxPatch(area, { [bag]: [mail('old')] });
  fault('cleanup');
  await expect(commitMailboxPatch(area, { [bag]: [mail('new')] })).resolves.toBeUndefined();
  expect((await readMailboxBags(area, [bag]))[bag]).toEqual([mail('new')]);
});

test('quota-limited initial migration falls back to an array without deleting old or incoming mail', async () => {
  const { store, area, fault } = fixture();
  store[bag] = [mail('old')];
  fault('quota');
  await commitMailboxPatch(area, { [bag]: [mail('new'), mail('old')] });
  expect(store[bag]).toEqual([mail('new'), mail('old')]);
});

test('unusual native-supported values keep the legacy representation unchanged', async () => {
  const { store, area } = fixture();
  const message = { ...mail('a'), custom: new Date(1000) };
  await commitMailboxPatch(area, { [bag]: [message] });
  expect(store[bag]).toEqual([message]);
});

test('manifests cannot read another mailbox or unrelated secret keys', async () => {
  const { area, store, gets } = fixture();
  store[bag] = { format: 'email-records-v2', keys: ['vaultSecret'] };
  await expect(readMailboxBags(area, [bag])).rejects.toThrow();
  expect(gets.flat()).not.toContain('vaultSecret');
});

test('missing records fail closed instead of returning an empty or partial mailbox', async () => {
  const { store, area } = fixture();
  await commitMailboxPatch(area, { [bag]: [mail('a'), mail('b')] });
  delete store[mailboxRecordKeys(bag, store[bag])[1]];
  await expect(readMailboxBags(area, [bag])).rejects.toThrow();
});

test('a reader whose old records were retired retries against the current manifest', async () => {
  const { store, area } = fixture();
  await commitMailboxPatch(area, { [bag]: [mail('old')] });
  const previous = structuredClone(store[bag]);
  await commitMailboxPatch(area, { [bag]: [mail('new')] });
  expect((await readMailboxBags(area, [bag], { [bag]: previous }))[bag]).toEqual([mail('new')]);
});

test('record hydration batches the entire mailbox instead of reading each body separately', async () => {
  const { area, gets } = fixture();
  await commitMailboxPatch(area, { [bag]: Array.from({ length: 100 }, (_, i) => mail(String(i))) });
  gets.length = 0;
  expect((await readMailboxBags(area, [bag]))[bag]).toHaveLength(100);
  expect(gets).toHaveLength(2);
  expect(gets[1]).toHaveLength(100);
});

test('older browsers without getKeys still reuse existing bodies', async () => {
  const { store, writes, area } = fixture();
  const { getKeys: _getKeys, ...older } = area;
  await commitMailboxPatch(older, { [bag]: [mail('a')] });
  writes.length = 0;
  await commitMailboxPatch(older, { [bag]: [mail('a'), mail('b')] });
  expect(writes.flatMap((patch) => Object.keys(patch).filter(isMailboxRecordKey))).toHaveLength(1);
  expect((await readMailboxBags(older, [bag]))[bag]).toHaveLength(2);
  await removeMailboxBags(older, [bag]);
  expect(store[bag]).toBeUndefined();
  expect(Object.keys(store).filter(isMailboxRecordKey)).toHaveLength(0);
});
