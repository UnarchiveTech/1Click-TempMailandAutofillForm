/**
 * One setup for the shared suite: the shipped WXT build, installed in Chrome or
 * in real Firefox. `E2E_BROWSER` picks the browser; `scripts/e2e/e2e-cross.ts`
 * builds both and runs the suite once for each.
 */
import { fileURLToPath } from 'node:url';
import { launchTestExtension, type TestExtensionHandle, type TestExtensionPage } from 'extkitjs';
import { PAGE_TOUR_VERSION, pageTour } from '../../src/features/product-tour/page-tours';
import { KNOWN_VIEWS } from '../../src/features/types/view-types';
import { offlineReply } from '../e2e/offline-server';
import { demoSeedStorage } from '../e2e/seed';

// The runner sets the first; the second picks the browser for one file run by hand.
export const BROWSER =
  (process.env.EXTKIT_TEST_BROWSER ?? process.env.E2E_BROWSER) === 'firefox' ? 'firefox' : 'chrome';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Chrome asks the user before granting website access, which no test can answer,
 * so Chrome's throwaway copy of the build has it from the start. Firefox runs the
 * build as shipped and grants it during the test.
 */
export async function launch(): Promise<TestExtensionHandle> {
  const ext = await launchTestExtension({
    browser: BROWSER,
    rootDir: ROOT,
    outDir: `.output/${BROWSER}-mv3`,
    grantHostPermissions: true,
    // Headless Chrome on Linux reports no mouse, which turns every hover style off. CI sets this
    // and gives the run a virtual display.
    headless: process.env.E2E_HEADED !== '1',
    windowSize: { width: 900, height: 700 },
    // Firefox's sidebar saves the browser's language over one a test has just seeded.
    closeSidebar: true,
  });
  // Provider requests get fixed replies, as in the Playwright suite. A test's own route wins.
  await ext.route('https://*', ({ url }) => {
    const target = new URL(url);
    const reply = offlineReply(target.hostname, target);
    return { status: reply.status, json: reply.body };
  });
  if (BROWSER === 'chrome') {
    const openPage = ext.openPage.bind(ext);
    ext.openPage = async (target) => {
      const page = await openPage(target);
      // A website has no extension API to move itself with; see activateTab for those.
      if (typeof target === 'string' && /^https?:/.test(target)) return page;
      await shareWindow(page);
      return page;
    };
  }
  return ext;
}

/**
 * ExtKitJS opens each page in a window of its own, stacked on the others, and Chrome can then call
 * a page hidden: no animation frames, slowed timers. As a tab of the first window it stays visible.
 */
async function shareWindow(page: TestExtensionPage) {
  await page.evaluate(`(async () => {
    const own = await chrome.tabs.getCurrent();
    const first = (await chrome.tabs.query({})).find((t) => (t.url ?? '').includes('extkit-test-bridge'));
    if (first && first.windowId !== own.windowId)
      await chrome.tabs.move(own.id, { windowId: first.windowId, index: -1 });
    await chrome.tabs.update(own.id, { active: true });
  })()`);
}

/** Views whose first-visit tour is marked as seen. */
const TOURS = [
  ...KNOWN_VIEWS,
  pageTour('autofill', 'profiles').id,
  pageTour('autofill', 'credentials').id,
  pageTour('autofill', 'sites').id,
  pageTour('organize', 'tags').id,
  pageTour('organize', 'labels').id,
  pageTour('organize', 'filters').id,
];

/**
 * Resets storage to the seed and opens an extension page at a size: what the
 * Playwright fixtures give each test.
 */
export async function open(
  ext: TestExtensionHandle,
  path: string,
  {
    width = 360,
    height = 600,
    settings = {},
    legacyDemo = false,
  }: { width?: number; height?: number; settings?: object; legacyDemo?: boolean } = {}
) {
  await ext.storage.clear();
  await ext.storage.clear('session');
  await ext.storage.set({
    ...demoSeedStorage(legacyDemo),
    pageTourHistory: Object.fromEntries(TOURS.map((id) => [id, PAGE_TOUR_VERSION])),
    ...settings,
  });
  const page = await ext.openPage(path);
  await page.setViewportSize(width, height);
  // Chrome only: a page used the moment it is resized keeps stopBackground() from
  // stopping the service worker. ExtKitJS already waits for Firefox.
  if (BROWSER === 'chrome') {
    const settled = `innerWidth === ${width} && !document.body.innerText.includes('Make the window larger')`;
    const deadline = Date.now() + 5000;
    for (let held = 0; held < 4; held = (await page.evaluate<boolean>(settled)) ? held + 1 : 0) {
      if (Date.now() > deadline) throw new Error(`The page did not settle at ${width}px`);
      await Bun.sleep(100);
    }
  }
  return page;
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
