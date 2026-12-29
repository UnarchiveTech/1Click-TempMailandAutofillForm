import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { cleanupDom, setupDom } from '../../helpers/svelte-harness.js';

const calls: string[] = [];
mock.module('wxt/browser', () => ({
  browser: {
    runtime: {
      sendMessage: async (message: { url: string }) => {
        calls.push(message.url);
        return {
          success: true,
          dataUrl: message.url.includes('bad')
            ? 'https://evil.example/bypass'
            : 'data:image/png;base64,aW1hZ2U=',
        };
      },
    },
  },
}));
afterAll(() => mock.restore());
afterEach(() => {
  cleanupDom();
  calls.length = 0;
});
const { prepareRemoteImages } = await import('@/utils/email/remote-images.js');

test('remote URLs are absent before load; repeated images share one guarded message', async () => {
  setupDom();
  const prepared = prepareRemoteImages(
    '<img src="https://cdn.example/a.png" srcset="https://evil.example/other 2x"><img src="https://cdn.example/a.png"><img src="data:image/png;base64,aW1hZ2U=">'
  );
  expect(prepared.html).not.toContain('https://');
  expect(calls).toHaveLength(0);
  const loaded = await prepared.load();
  expect(calls).toEqual(['https://cdn.example/a.png']);
  expect(loaded.blocked).toBe(false);
  expect(loaded.html.match(/data:image\/png/g)).toHaveLength(3);
});

test('remote streaming, HTTP and bad runtime responses cannot bypass guarded loading', async () => {
  setupDom();
  const loaded = await prepareRemoteImages(
    '<img src="http://host.example/a"><img src="https://cdn.example/bad"><video poster="https://evil.example/poster" src="https://evil.example/video"><source src="https://evil.example/audio"></video>'
  ).load();
  expect(loaded.html).not.toContain('https://');
  expect(loaded.html).not.toContain('http://');
  expect(loaded.blocked).toBe(true);
  expect(calls).toEqual(['https://cdn.example/bad']);
});

test('a superseded render starts no new requests', async () => {
  setupDom();
  await prepareRemoteImages('<img src="https://cdn.example/a">').load(() => false);
  expect(calls).toHaveLength(0);
});
