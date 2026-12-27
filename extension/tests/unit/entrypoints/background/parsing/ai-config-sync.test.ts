import { afterAll, expect, mock, test } from 'bun:test';

let secret = 'unlocked-key';
let release: (() => void) | undefined;
const browser = {
  storage: {
    local: {
      get: async () => ({
        aiBaseUrl: 'https://example.com/v1',
        aiApiKey: 'encrypted',
        aiModel: 'model',
      }),
    },
  },
};
mock.module('wxt/browser', () => ({ browser }));
mock.module('@/utils/security/crypto.js', () => ({
  decryptSecret: async () => {
    const value = secret;
    if (release)
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    return value;
  },
}));
let config = { baseUrl: '', apiKey: '', model: '' };
mock.module('@/entrypoints/background/parsing/ai-detection.js', () => ({
  setAiConfig: (baseUrl: string, apiKey: string, model: string) => {
    config = { baseUrl, apiKey, model };
  },
}));
const { refreshAiConfig } = await import('@/entrypoints/background/parsing/ai-config-sync.js');
afterAll(() => mock.restore());

test('clears a key on lock, restores it on unlock, and ignores stale decryptions', async () => {
  await refreshAiConfig();
  expect(config.apiKey).toBe('unlocked-key');
  release = () => {};
  const stale = refreshAiConfig();
  await Promise.resolve();
  await Promise.resolve();
  const unblock = release;
  release = undefined;
  secret = '';
  await refreshAiConfig();
  expect(config.apiKey).toBe('');
  unblock?.();
  await stale;
  expect(config.apiKey).toBe('');
  secret = 'unlocked-key';
  await refreshAiConfig();
  expect(config.apiKey).toBe('unlocked-key');
});
