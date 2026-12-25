import { expect, mock, test } from 'bun:test';
import { closePreviewContext } from '../../e2e/preview-cleanup';

const stalled = () => new Promise<void>(() => {});

test('normal preview context cleanup leaves the browser available for the next case', async () => {
  const closeBrowser = mock(async () => {});
  await closePreviewContext(async () => {}, closeBrowser);
  expect(closeBrowser).not.toHaveBeenCalled();
});

test('stalled preview context cleanup retires its browser', async () => {
  const closeBrowser = mock(async () => {});
  await closePreviewContext(stalled, closeBrowser, 5);
  expect(closeBrowser).toHaveBeenCalledTimes(1);
});

test('a browser that cannot retire fails with a teardown error', async () => {
  await expect(closePreviewContext(stalled, stalled, 5)).rejects.toThrow(
    'Preview browser did not close'
  );
});
