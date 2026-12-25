import { expect, test } from 'bun:test';
import { startIsolatedDisplay } from '../../e2e/isolated-display';

test('display startup fails promptly when Xvfb is unavailable', async () => {
  const originalPath = process.env.PATH;
  process.env.PATH = '';
  try {
    await expect(startIsolatedDisplay()).rejects.toThrow();
  } finally {
    process.env.PATH = originalPath;
  }
});
