/** Resolve either physical format without importing browser bindings before
 * an isolated test has installed its mocks. Assertions still inspect full data.
 */
import type { Email } from '@/utils/types.js';

export async function readTestMailbox(
  store: Record<string, unknown>,
  key: string
): Promise<Array<Partial<Email>>> {
  const { mailboxFromSnapshot } = await import('@/utils/storage/mailbox-record-storage.js');
  return mailboxFromSnapshot(key, store[key], store);
}
