import { describe, expect, test } from 'bun:test';
import { firstContactKeys } from '@/utils/email/first-contact.js';
import { createFirstContactIndex } from '@/utils/email/first-contact-index.js';
import {
  archivedEmailsByAddressKey,
  storedEmailsByAddressKey,
} from '@/utils/storage/storage-keys.js';
import type { Email } from '@/utils/types.js';

const mail = (id: string, from: string, time: number): Email =>
  ({ id, from, subject: id, received_at: time }) as Email;

function fakeStorage() {
  const index: Record<string, string> = { a: 'A@x.test', b: 'b@x.test' };
  const stored: Record<string, Email[]> = { a: [mail('1', 's@s.test', 200)], b: [] };
  const archived: Record<string, Email[]> = { a: [], b: [mail('2', 't@s.test', 300)] };
  const reads: string[] = [];
  let failing = false;
  const contacts = createFirstContactIndex({
    readIndex: async () => ({ ...index }),
    readStored: async (id) => {
      if (failing) throw new Error('read failed');
      reads.push(id);
      return [...(stored[id] ?? [])];
    },
    readArchived: async (id) => [...(archived[id] ?? [])],
  });
  /** What reading every mailbox would give, as the logical maps merge it. */
  const expected = () => {
    const maps = [stored, archived].map((bags) => {
      const out: Record<string, Email[]> = {};
      const casing = new Map<string, string>();
      for (const [id, address] of Object.entries(index)) {
        const key = casing.get(address.toLowerCase()) ?? address;
        casing.set(address.toLowerCase(), key);
        const seen = new Set((out[key] ?? []).map((m) => m.id));
        out[key] = [...(out[key] ?? []), ...(bags[id] ?? []).filter((m) => !seen.has(m.id))];
      }
      return out;
    });
    return firstContactKeys(...maps);
  };
  const change = (id: string) =>
    contacts.markChanged([storedEmailsByAddressKey(id), archivedEmailsByAddressKey(id)]);
  const fail = (on: boolean) => {
    failing = on;
  };
  return { index, stored, archived, reads, contacts, expected, change, fail };
}

describe('first-contact index', () => {
  test('matches a full read through mail changes, rereading only the changed inbox', async () => {
    const s = fakeStorage();
    expect(await s.contacts.refresh()).toEqual(s.expected());

    const steps: Array<[string, () => void]> = [
      ['b', () => s.stored.b.push(mail('3', 'new@s.test', 400))],
      ['b', () => s.stored.b.push(mail('4', 's@s.test', 50))],
      ['b', () => s.stored.b.pop()],
      ['a', () => s.archived.a.push(...s.stored.a.splice(0))],
      ['a', () => s.archived.a.splice(0)],
    ];
    for (const [id, apply] of steps) {
      apply();
      s.change(id);
      s.reads.length = 0;
      expect(await s.contacts.refresh()).toEqual(s.expected());
      expect(s.reads).toEqual([id]);
    }
  });

  test('drops a removed inbox and picks up an added one', async () => {
    const s = fakeStorage();
    await s.contacts.refresh();

    delete s.index.a;
    expect(await s.contacts.refresh()).toEqual(s.expected());

    s.index.c = 'c@x.test';
    s.stored.c = [mail('9', 't@s.test', 1)];
    expect(await s.contacts.refresh()).toEqual(s.expected());
  });

  test('merges two index entries for one address by message id', async () => {
    const s = fakeStorage();
    await s.contacts.refresh();

    s.index.dup = 'a@X.test';
    s.stored.dup = [mail('1', 's@s.test', 10), mail('5', 'u@s.test', 20)];
    expect(await s.contacts.refresh()).toEqual(s.expected());
  });

  test('a change that lands during a read is not lost', async () => {
    const s = fakeStorage();
    const first = s.contacts.refresh();
    s.stored.a.push(mail('6', 'late@s.test', 500));
    s.change('a');
    const second = s.contacts.refresh();
    await first;
    expect(await second).toEqual(s.expected());
  });

  test('a failed read is retried by the next refresh', async () => {
    const s = fakeStorage();
    await s.contacts.refresh();

    s.stored.a.push(mail('7', 'retry@s.test', 600));
    s.change('a');
    s.fail(true);
    await expect(s.contacts.refresh()).rejects.toThrow('read failed');
    s.fail(false);
    expect(await s.contacts.refresh()).toEqual(s.expected());
  });
});
