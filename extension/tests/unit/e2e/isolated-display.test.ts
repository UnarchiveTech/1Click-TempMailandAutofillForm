import { expect, test } from 'bun:test';
import { startIsolatedDisplay } from '../../e2e/isolated-display';

test('display startup fails promptly when Xvfb is unavailable', async () => {
  const originalPath = process.env.PATH;
  // An empty PATH falls back to the system folders, where CI has Xvfb.
  process.env.PATH = '/nonexistent';
  try {
    await expect(startIsolatedDisplay()).rejects.toThrow();
  } finally {
    process.env.PATH = originalPath;
  }
});
