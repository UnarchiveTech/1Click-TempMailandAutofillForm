/**
 * One setup for the shared suite: the shipped WXT build, installed in Chrome or
 * in real Firefox. `E2E_BROWSER` picks the browser; `scripts/e2e/e2e-cross.ts`
 * builds both and runs the suite once for each.
 */
import { cp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchTestExtension, type TestExtensionHandle } from 'extkitjs';
import { PAGE_TOUR_VERSION } from '../../src/features/product-tour/page-tours';
import { demoSeedStorage } from '../e2e/seed';

export const BROWSER = process.env.E2E_BROWSER === 'firefox' ? 'firefox' : 'chrome';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Chrome asks the user before granting website access, which no test can answer,
 * so Chrome gets a copy of the build that has it from the start. Firefox runs the
 * build as shipped and grants it during the test.
 */
async function buildFolder(): Promise<string> {
  const shipped = `.output/${BROWSER}-mv3`;
  if (BROWSER === 'firefox') return shipped;
  const copy = '.wxt/cross-browser/chrome-mv3';
  await rm(join(ROOT, copy), { recursive: true, force: true });
  await cp(join(ROOT, shipped), join(ROOT, copy), { recursive: true });
  const path = join(ROOT, copy, 'manifest.json');
  const manifest = await Bun.file(path).json();
  manifest.host_permissions = [...manifest.host_permissions, '<all_urls>'];
  await Bun.write(path, JSON.stringify(manifest));
  return copy;
}

export async function launch(): Promise<TestExtensionHandle> {
  return launchTestExtension({
    browser: BROWSER,
    rootDir: ROOT,
    outDir: await buildFolder(),
    headless: true,
    windowSize: { width: 900, height: 700 },
  });
}

/** Seeds the demo data with the first-run and page tours already seen. */
export async function openPopup(ext: TestExtensionHandle, settings: object = {}) {
  await ext.storage.set({
    ...demoSeedStorage(),
    productTourCompleted: true,
    pageTourHistory: { mailbox: PAGE_TOUR_VERSION, addresses: PAGE_TOUR_VERSION },
    ...settings,
  });
  const page = await ext.openPage('popup.html');
  await page.waitFor('.floating-nav');
  return page;
}
