import { afterAll, expect, mock, test } from 'bun:test';

let allowed = false;
const calls: Array<{ url: string; init: RequestInit }> = [];
mock.module('wxt/browser', () => ({ browser: { permissions: { contains: async () => allowed } } }));
mock.module('@/utils/provider/instance-validation.js', () => ({
  isSafeFetchUrlWithDns: async () => ({ ok: true }),
}));
mock.module('@/utils/security/safe-fetch.js', () => ({
  fetchWithValidatedRedirects: async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response('<head><meta property="og:site_name" content="Digital Pat"></head>', {
      headers: { 'Content-Type': 'text/html' },
    });
  },
}));
afterAll(() => mock.restore());
const { resolveEmailWebsiteName } = await import(
  '@/entrypoints/background/parsing/website-name.js'
);

test('metadata never fetches without a host grant', async () => {
  expect(await resolveEmailWebsiteName('blocked.example')).toBeNull();
  expect(calls).toHaveLength(0);
});
test('granted metadata is bounded, credential-free and coalesced by domain', async () => {
  allowed = true;
  const results = await Promise.all([
    resolveEmailWebsiteName('digitalpat.org'),
    resolveEmailWebsiteName('digitalpat.org'),
  ]);
  expect(results).toEqual(['Digital Pat', 'Digital Pat']);
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe('https://digitalpat.org/');
  expect(calls[0].init.credentials).toBe('omit');
  expect(calls[0].init.referrerPolicy).toBe('no-referrer');
  expect(calls[0].init.signal).toBeInstanceOf(AbortSignal);
});
test('a domain argument cannot inject a path or credentials', async () => {
  allowed = true;
  const before = calls.length;
  expect(await resolveEmailWebsiteName('digitalpat.org/path')).toBeNull();
  expect(await resolveEmailWebsiteName('user@digitalpat.org')).toBeNull();
  expect(calls).toHaveLength(before);
});
