import { afterAll, expect, mock, test } from 'bun:test';

mock.module('wxt/browser', () => ({ browser: {} }));
afterAll(() => mock.restore());

test('extension links use stable site roots independent of deployment slug', async () => {
  const { DEFAULT_CONSTANTS } = await import('@/utils/constants.js');
  expect(DEFAULT_CONSTANTS.DOCS_URL).toBe('https://docs.unarchive.tech/');
  expect(DEFAULT_CONSTANTS.DEMO_URL).toBe('https://demo.unarchive.tech/');
});
