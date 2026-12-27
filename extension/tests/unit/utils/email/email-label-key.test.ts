import { describe, expect, test } from 'bun:test';
import { emailLabelKey, emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import type { Email } from '@/utils/types.js';

const mail = (id: string, original_inbox?: string): Email =>
  ({ id, received_at: 1, original_inbox }) as Email;

describe('email-label-key', () => {
  test('scopes labels to the normalized inbox address', () => {
    expect(emailLabelKey('42', 'Inbox@Example.com')).toBe('inbox@example.com_42');
    expect(emailLabelKeyForEmail(mail('42', 'Inbox@Example.com'), 'fallback@example.com')).toBe(
      'inbox@example.com_42'
    );
  });

  test('keeps colliding message IDs separate across inboxes', () => {
    expect(emailLabelKeyForEmail(mail('42'), 'a@example.com')).not.toBe(
      emailLabelKeyForEmail(mail('42'), 'b@example.com')
    );
  });
});
