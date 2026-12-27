/**
 * The newest Chromium Playwright has downloaded, for the local probe scripts.
 * `chromium.launch()` looks for the revision the package pins, which is not
 * necessarily what is on disk.
 */
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Executable layouts inside a `chromium-<rev>` directory, per platform. */
const LAYOUTS: Partial<Record<NodeJS.Platform, readonly string[]>> = {
  win32: ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe'],
  linux: ['chrome-linux64/chrome', 'chrome-linux/chrome'],
  darwin: [
    'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing',
    'chrome-mac/Chromium.app/Contents/MacOS/Chromium',
  ],
};

function cacheRoot(platform: NodeJS.Platform, home: string): string {
  if (platform === 'win32') {
    return join(process.env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'), 'ms-playwright');
  }
  if (platform === 'darwin') return join(home, 'Library', 'Caches', 'ms-playwright');
  return join(home, '.cache', 'ms-playwright');
}

export function chromiumExecutable(
  platform: NodeJS.Platform = process.platform,
  root: string = cacheRoot(platform, homedir())
): string | undefined {
  if (!existsSync(root)) return undefined;
  const newestFirst = readdirSync(root)
    .filter((name) => name.startsWith('chromium-'))
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  for (const dir of newestFirst) {
    for (const layout of LAYOUTS[platform] ?? []) {
      const executable = join(root, dir, layout);
      if (existsSync(executable)) return executable;
    }
  }
  return undefined;
}

/** Chromium's sandbox stays on except where CI containers cannot provide it. */
export const SANDBOX_ARGS: readonly string[] =
  process.platform === 'linux' ? ['--no-sandbox', '--disable-setuid-sandbox'] : [];
