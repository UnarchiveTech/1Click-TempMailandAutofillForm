import type { Email } from '@/utils/types.js';
import { copyMessageEvidence, sameMessageEvidence } from './message-evidence.js';

// Lifetime follows the immutable message objects. Verify the serialized value
// before reuse because some callers enrich an existing record in place.
const revisions = new WeakMap<Email, { source: Email; revision: Promise<string> }>();

/** Small replies cost less than hashing every message. Keep their existing
 * full transport; this estimate allocates no serialized body or encoded bytes.
 */
export function shouldUseEmailPollDelta(messages: Email[]): boolean {
  let characters = 0;
  for (const message of messages) {
    characters +=
      (message.body?.length || 0) +
      (message.body_plain?.length || 0) +
      (message.body_html?.length || 0) +
      (message.raw_source?.length || 0);
    if (characters >= 1024 * 1024) return true;
  }
  return false;
}

/** Native storage may reorder object properties; that is not a content change.
 * Array/message order remains significant. JSON's normal wire normalization
 * (e.g. omitted undefined object properties) is preserved.
 */
export function canonicalMessageSource(message: Email): string {
  return JSON.stringify(message, (_key: string, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    );
  });
}

async function revisionFor(message: Email): Promise<string> {
  const cached = revisions.get(message);
  if (cached && sameMessageEvidence(cached.source, message)) return cached.revision;
  const source = canonicalMessageSource(message);
  const revision = crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(source))
    .then((bytes) =>
      Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
    );
  revisions.set(message, { source: copyMessageEvidence(message), revision });
  return revision;
}

/** Opt-in wire optimization only; never changes the persisted mailbox or caps. */
export async function emailPollRevisions(messages: Email[]): Promise<Record<string, string>> {
  const entries: Array<[string, string]> = [];
  const duplicates = new Set<string>();
  const seen = new Set<string>();
  for (const message of messages) {
    const id = String(message.id);
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  // Bound concurrent digest allocations for large imported histories.
  for (let i = 0; i < messages.length; i += 8) {
    entries.push(
      ...(await Promise.all(
        messages
          .slice(i, i + 8)
          .map(
            async (message): Promise<[string, string]> => [
              String(message.id),
              await revisionFor(message),
            ]
          )
      ))
    );
  }
  return Object.fromEntries(entries.filter(([id]) => !duplicates.has(id)));
}

/** Unknown/invalid/missing revisions fail open to sending the complete message. */
export async function emailPollDelta(messages: Email[], known: unknown): Promise<Email[]> {
  if (!known || typeof known !== 'object' || Array.isArray(known)) return messages;
  let current: Record<string, string>;
  try {
    current = await emailPollRevisions(messages);
  } catch {
    return messages; /* Optimization failure must not fail a successful poll. */
  }
  return messages.filter((message) => {
    const id = String(message.id);
    const previous = Object.getOwnPropertyDescriptor(known, id)?.value;
    return (
      Object.getOwnPropertyDescriptor(current, id) === undefined ||
      typeof previous !== 'string' ||
      !/^[a-f0-9]{64}$/.test(previous) ||
      previous !== current[id]
    );
  });
}
