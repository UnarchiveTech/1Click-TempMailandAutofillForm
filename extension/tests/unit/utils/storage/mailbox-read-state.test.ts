import { describe, expect, test } from 'bun:test';
import { getMailboxReadState } from '@/utils/storage/mailbox-read-state.js';
import type { Email } from '@/utils/types.js';

describe('account selector read actions', () => {
  test('uses persisted mailbox read state rather than stale message flags', () => {
    const messages = [
      { id: 'a', unread: false },
      { id: 'b', unread: false, original_inbox: 'Alias@example.com' },
    ] as Email[];
    expect(
      getMailboxReadState(messages, { address: 'user@example.com', readEmails: {} })
    ).toMatchObject({
      canMarkAllRead: true,
      canMarkAllUnread: false,
    });
    expect(
      getMailboxReadState(messages, {
        address: 'USER@example.com',
        readEmails: { 'user@example.com_a': true, 'alias@example.com_b': true },
      })
    ).toMatchObject({ canMarkAllRead: false, canMarkAllUnread: true });
    expect(
      getMailboxReadState(messages, {
        address: 'user@example.com',
        readEmails: { 'user@example.com_a': true },
      })
    ).toMatchObject({ canMarkAllRead: true, canMarkAllUnread: true });
  });
});
