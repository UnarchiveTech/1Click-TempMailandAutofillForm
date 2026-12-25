import { browser } from 'wxt/browser';
import { decryptSecret } from '@/utils/security/crypto.js';
import { setAiConfig } from './ai-detection.js';

let generation = 0;

/** Drop the prior key immediately and ignore reads superseded by a vault change. */
export async function refreshAiConfig(): Promise<void> {
  const current = ++generation;
  setAiConfig('', '', '');
  const stored = await browser.storage.local.get(['aiBaseUrl', 'aiApiKey', 'aiModel']);
  const key = typeof stored.aiApiKey === 'string' ? await decryptSecret(stored.aiApiKey) : '';
  if (current !== generation) return;
  setAiConfig(
    typeof stored.aiBaseUrl === 'string' ? stored.aiBaseUrl : '',
    key,
    typeof stored.aiModel === 'string' ? stored.aiModel : ''
  );
}
