/**
 * Real Safari accepts the extension. That is all ExtKitJS can prove in Safari
 * today: a test cannot allow the extension onto a site, so nothing it does on a
 * page is covered here. The WebKit suite covers the engine.
 *
 * `bun run build:safari`, then `bun run test:e2e:safari`, on macOS with Safari 26 or later and remote
 * automation allowed. It opens a Safari window for a few seconds.
 */
import { expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import { launchSafariExtension } from 'extkitjs/safari';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

test('safari: the extension installs', async () => {
  const safari = await launchSafariExtension({
    rootDir: ROOT,
    outDir: '.output/safari-mv3',
    attended: false,
  });
  try {
    expect(safari.extensionId).toStartWith('com.apple.Safari.UnpackedExtensions.');
  } finally {
    await safari.close();
  }
}, 240_000);
