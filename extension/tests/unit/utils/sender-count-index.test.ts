import { describe, expect, test } from 'bun:test';
import { createSenderCountIndex } from '@/utils/email/sender-count-index.js';
import { storedEmailsByAddressKey } from '@/utils/storage/storage-keys.js';
import type { Email } from '@/utils/types.js';

const mail = (id: string, from: string, deleted = false): Email =>
  ({ id, from, local_deleted: deleted }) as Email;

function fakeStorage() {
  const index: Record<string, string> = { a: 'A@x.test', b: 'b@x.test', a2: 'a@x.test' };
  const stored: Record<string, Email[]> = {
    a: [mail('1', 'Shop <s@s.test>'), mail('2', 's@s.test', true)],
    a2: [mail('1', 's@s.test'), mail('3', 'S@s.test')],
    b: [mail('4', 's@s.test'), mail('5', 't@s.test')],
  };
  const archived: Record<string, Email[]> = { a: [mail('1', 's@s.test'), mail('6', 's@s.test')] };
  const reads: string[] = [];
  const senders = createSenderCountIndex({
    readIndex: async () => ({ ...index }),
    readStored: async (id) => {
      reads.push(id);
      return [...(stored[id] ?? [])];
    },
    readArchived: async (id) => [...(archived[id] ?? [])],
  });
  return { index, stored, reads, senders };
}

describe('sender count index', () => {
  test('counts each message once per mailbox and skips binned mail', async () => {
    const s = fakeStorage();
    expect(await s.senders.counts('s@s.test', 'a@X.test')).toEqual({ here: 3, other: 1 });
    expect(await s.senders.counts('s@s.test', 'b@x.test')).toEqual({ here: 1, other: 3 });
    expect(await s.senders.counts('nobody@s.test', 'b@x.test')).toEqual({ here: 0, other: 0 });
  });

  test('reads again only the inbox that changed', async () => {
    const s = fakeStorage();
    await s.senders.counts('s@s.test', 'a@x.test');
    s.reads.length = 0;
    await s.senders.counts('t@s.test', 'a@x.test');
    expect(s.reads).toEqual([]);

    s.stored.b?.push(mail('7', 's@s.test'));
    s.senders.markChanged([storedEmailsByAddressKey('b')]);
    expect(await s.senders.counts('s@s.test', 'a@x.test')).toEqual({ here: 3, other: 2 });
    expect(s.reads).toEqual(['b']);
  });

  test('drops a removed inbox', async () => {
    const s = fakeStorage();
    await s.senders.counts('s@s.test', 'a@x.test');
    delete s.index.b;
    expect(await s.senders.counts('s@s.test', 'a@x.test')).toEqual({ here: 3, other: 0 });
  });
});
