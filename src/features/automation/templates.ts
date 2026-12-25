import { toMs } from '@/utils/time/time.js';
import type { Address, Email } from '@/utils/types.js';

const NOTE_TEMPLATE_PREFIX = '1click:address-note:v1\n';

function utcDate(value: number | undefined): string {
  const ms = toMs(value ?? 0);
  return ms > 0 && ms <= 8.64e15 ? new Date(ms).toISOString().slice(0, 10) : '';
}

/** Activity is plaintext. Interpolation never copies sender text, bodies, or codes. */
export function renderActivityText(template: string, message: Email): string {
  return template.replace(/\{date\}/g, utcDate(message.received_at)).trim();
}

/** Interpolate once. A message value never becomes a template or a recipient header. */
export function renderForwardTemplate(template: string, message: Email): string {
  const values = {
    sender: message.from || '',
    subject: message.subject || '',
    date: utcDate(message.received_at),
  };
  return template.replace(/\{(sender|subject|date)\}/g, (_, key: keyof typeof values) =>
    values[key].replace(/[\r\n]+/g, ' ').slice(0, 512)
  );
}

export function encodeAddressNoteTemplate(note: string): string {
  return /\{(?:address|domain|provider|date)\}/.test(note) ? NOTE_TEMPLATE_PREFIX + note : note;
}

export function addressNoteSource(note: string): string {
  return note.startsWith(NOTE_TEMPLATE_PREFIX) ? note.slice(NOTE_TEMPLATE_PREFIX.length) : note;
}

export function renderAddressNote(note: string, address: Address): string {
  if (!note.startsWith(NOTE_TEMPLATE_PREFIX)) return note;
  const values = {
    address: address.address,
    domain: address.address.split('@')[1] || '',
    provider: address.provider,
    date: utcDate(address.createdAt),
  };
  return addressNoteSource(note).replace(
    /\{(address|domain|provider|date)\}/g,
    (_, key: keyof typeof values) => values[key]
  );
}
