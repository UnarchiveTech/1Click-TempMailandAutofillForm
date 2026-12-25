import { readable } from 'svelte/store';
import { browser } from 'wxt/browser';
import { logError } from '@/utils/logger.js';
import { type MailTimeFormat, normalizeMailTimeFormat } from './mail-timestamp.js';

/** One listener per subscribed UI context; discarded with its last subscriber. */
export const mailTimeFormat = readable<MailTimeFormat>('24', (set) => {
  let current = true;
  let revision = 0;
  const changed = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && changes.mailTimeFormat) {
      revision++;
      set(normalizeMailTimeFormat(changes.mailTimeFormat.newValue));
    }
  };
  browser.storage.onChanged.addListener(changed);
  void browser.storage.local
    .get('mailTimeFormat')
    .then((value) => {
      if (current && revision === 0) set(normalizeMailTimeFormat(value.mailTimeFormat));
    })
    .catch((error) => logError('Mail time preference load failed', error));
  return () => {
    current = false;
    browser.storage.onChanged.removeListener(changed);
  };
});
