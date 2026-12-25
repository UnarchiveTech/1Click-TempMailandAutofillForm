/**
 * Tell the background when one of the extension's addresses is put into a page,
 * however it got there (typed, pasted or filled), so it checks mail sooner.
 */
import { getStorageViaBg, sendMessageViaBg } from '@/utils/content/content-bg-bridge.js';

const DEBOUNCE_MS = 600;
const REPEAT_MS = 60_000;
const COMPLETE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Case and `+tag` do not change which inbox receives the message. */
function inboxOf(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\+[^@]*(?=@)/, '');
}

export function watchTypedAddresses(doc: Document = document): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastMatch = '';
  let lastSentAt = 0;

  const check = async (value: string) => {
    const typed = inboxOf(value);
    if (typed === lastMatch && Date.now() - lastSentAt < REPEAT_MS) return;
    const { addresses } = (await getStorageViaBg(['addresses'])) as {
      addresses?: Array<{ address?: string }>;
    };
    if (!Array.isArray(addresses) || !addresses.some((item) => inboxOf(item.address) === typed)) {
      return;
    }
    lastMatch = typed;
    lastSentAt = Date.now();
    await sendMessageViaBg({ type: 'mailExpected' });
  };

  const onEdit = (event: Event) => {
    // composedPath reaches fields inside open shadow roots.
    const field = event.composedPath()[0];
    if (!(field instanceof HTMLInputElement) || field.type === 'password') return;
    const value = field.value.trim();
    if (!COMPLETE_EMAIL.test(value)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void check(value).catch(() => {}), DEBOUNCE_MS);
  };

  doc.addEventListener('input', onEdit, true);
  doc.addEventListener('focusout', onEdit, true);
  return () => {
    if (timer) clearTimeout(timer);
    doc.removeEventListener('input', onEdit, true);
    doc.removeEventListener('focusout', onEdit, true);
  };
}
