/**
 * Undoing a bulk delete or archive must revert only what that action changed:
 * an archived message goes back to the archive, and a row that was already in
 * the Bin stays there.
 */
import { afterAll, expect, mock, test } from 'bun:test';
import type { Email } from '@/utils/types.js';

afterAll(() => {
  mock.restore();
});

const calls: Array<{ action: string; ids: string[] }> = [];
mock.module('@/features/address/address-actions.js', () => ({
  applyEmailLocalAction: async (_ext: unknown, emails: Email[], action: string) => {
    calls.push({ action, ids: emails.map((e) => e.id) });
    return {
      updated: emails.length,
      notFound: 0,
      updatedKeys: emails.map((e) => `${e.original_inbox}\u0000${e.id}`),
    };
  },
}));

const { archiveSelectedEmails, deleteSelectedEmails } = await import(
  '@/features/address/email-bulk-ui.js'
);

async function runAndUndo(action: typeof deleteSelectedEmails, rows: Email[]) {
  calls.length = 0;
  let emails = rows;
  let undo: (() => void) | undefined;
  await action(
    {
      ext: {} as never,
      getEmails: () => emails,
      setEmails: (next) => {
        emails = next;
      },
      showToast: ((_message: string, _type?: string, onUndo?: () => void) => {
        undo ??= onUndo;
      }) as never,
      getTranslation: (key) => key,
      reloadAddresses: async () => {},
      refreshUnreadCounts: async () => true,
    },
    rows
  );
  undo?.();
  await Bun.sleep(0);
  return emails;
}

const row = (id: string, flags: Partial<Email> = {}): Email => ({
  id,
  received_at: 1,
  original_inbox: 'a@x.com',
  ...flags,
});
const rows = () => [
  row('live'),
  row('archived', { local_archived: true }),
  row('binned', { local_deleted: true }),
];

test('undoing a delete keeps archive flags and leaves earlier Bin rows alone', async () => {
  const after = await runAndUndo(deleteSelectedEmails, rows());
  expect(calls[1]).toEqual({ action: 'undelete', ids: ['live', 'archived'] });
  expect(after[1]).toMatchObject({ local_archived: true, local_deleted: false });
});

test('undoing an archive restores only the rows it archived', async () => {
  await runAndUndo(archiveSelectedEmails, rows());
  expect(calls[1]).toEqual({ action: 'restore', ids: ['live'] });
});
