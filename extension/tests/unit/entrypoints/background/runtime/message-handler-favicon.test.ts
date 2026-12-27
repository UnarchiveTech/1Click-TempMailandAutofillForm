import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { getFaviconCandidates } from '@/utils/ui/favicon.js';

afterAll(() => mock.restore());

mock.module('wxt/browser', () => ({
  browser: {
    permissions: {
      contains: async ({ origins }: { origins: string[] }) =>
        origins.every((origin) => origin === 'https://t0.gstatic.com/*'),
    },
  },
}));

const { handlers } = await import('@/entrypoints/background/runtime/message-handler.js');

test('ungranted Google API icon hosts are skipped before DNS and the allowed proxy can load', async () => {
  const fetchMock = spyOn(globalThis, 'fetch').mockImplementation(
    Object.assign(
      async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith('https://dns.google/resolve?')) {
          return Response.json({ Answer: [{ type: 1, data: '142.250.1.1' }] });
        }
        const response = new Response(new Uint8Array([1, 2, 3]), {
          headers: { 'Content-Type': 'image/png' },
        });
        Object.defineProperty(response, 'url', { value: url });
        return response;
      },
      { preconnect: fetch.preconnect }
    )
  );
  const request = async (url: string) => {
    const respond = mock();
    await handlers.fetchFavicon?.({ type: 'fetchFavicon', url }, {}, respond);
    return respond.mock.calls[0]?.[0];
  };
  try {
    const candidates = getFaviconCandidates('fonts.googleapis.com');
    for (const host of ['fonts.googleapis.com', 'googleapis.com', 'www.googleapis.com']) {
      const direct = candidates.find(({ url }) => new URL(url).hostname === host);
      expect(direct).toBeDefined();
      expect(await request(direct?.url ?? '')).toMatchObject({ success: false });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    const proxyUrl = candidates.find((candidate) => candidate.attempt === 'google')?.url ?? '';
    expect(await request(proxyUrl)).toMatchObject({ success: true, contentType: 'image/png' });
    expect(fetchMock.mock.calls[fetchMock.mock.calls.length - 1]?.[0]).toBe(proxyUrl);
  } finally {
    fetchMock.mockRestore();
  }
});
