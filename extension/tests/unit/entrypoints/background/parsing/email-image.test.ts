import { afterAll, beforeEach, expect, mock, spyOn, test } from 'bun:test';

let permitted = true,
  safe = true;
let type = 'image/png';
let content = new Uint8Array([137, 80, 78, 71]);
let declared = '';
const calls: RequestInit[] = [];
mock.module('wxt/browser', () => ({
  browser: { permissions: { contains: async () => permitted } },
}));
mock.module('@/utils/provider/instance-validation.js', () => ({
  isSafeFetchUrlWithDns: async () => ({ ok: safe }),
  isSafeFetchUrl: () => ({ ok: safe }),
}));
spyOn(globalThis, 'fetch').mockImplementation(
  Object.assign(
    async (_input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(init || {});
      const response = new Response(content, {
        headers: { 'content-type': type, ...(declared ? { 'content-length': declared } : {}) },
      });
      Object.defineProperty(response, 'url', { value: 'https://images.example/a.png' });
      return response;
    },
    { preconnect: globalThis.fetch.preconnect }
  )
);
afterAll(() => mock.restore());
beforeEach(() => {
  permitted = true;
  safe = true;
  type = 'image/png';
  content = new Uint8Array([137, 80, 78, 71]);
  declared = '';
  calls.length = 0;
});
const { fetchEmailImage } = await import('@/entrypoints/background/parsing/email-image.js');

test('background raster fetch omits credentials and referrer, refuses redirects and bounds time', async () => {
  expect(await fetchEmailImage('https://images.example/a.png')).toBe(
    'data:image/png;base64,iVBORw=='
  );
  expect(calls).toHaveLength(1);
  expect(calls[0]).toMatchObject({
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  });
  expect(calls[0].signal).toBeInstanceOf(AbortSignal);
});
test('missing host grants, unsafe DNS and HTTP refuse before the image fetch', async () => {
  permitted = false;
  await expect(fetchEmailImage('https://images.example/a.png')).rejects.toThrow();
  permitted = true;
  safe = false;
  await expect(fetchEmailImage('https://images.example/a.png')).rejects.toThrow();
  safe = true;
  await expect(fetchEmailImage('http://images.example/a.png')).rejects.toThrow();
  expect(calls).toHaveLength(0);
});
test('active document types and oversized declared or actual bodies refuse', async () => {
  for (const mime of ['text/html', 'image/svg+xml', 'application/javascript']) {
    type = mime;
    await expect(fetchEmailImage('https://images.example/a.png')).rejects.toThrow();
  }
  type = 'image/png';
  declared = String(6 * 1024 * 1024);
  await expect(fetchEmailImage('https://images.example/a.png')).rejects.toThrow();
  declared = '';
  content = new Uint8Array(5 * 1024 * 1024 + 1);
  await expect(fetchEmailImage('https://images.example/a.png')).rejects.toThrow();
});
