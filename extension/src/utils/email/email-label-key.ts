import type { Email } from '@/utils/types.js';

/** Scope per-message labels to the inbox because provider message IDs can collide. */
export function emailLabelKey(emailId: string, mailboxAddress?: string | null): string {
  const id = String(emailId || '').trim();
  if (!id) return '';
  const address = (mailboxAddress || '').trim().toLowerCase();
  return address ? `${address}_${id}` : id;
}

export function emailLabelKeyForEmail(email: Email, fallbackAddress?: string | null): string {
  return emailLabelKey(email.id, email.original_inbox || fallbackAddress);
}
