/**
 * Captures the screenshots the documentation publishes, from the built Chrome extension.
 * `bun run docs:screenshots` writes the committed images; without `DOCS_SCREENSHOT_DIR` they go to
 * `.output/docs-screenshots`. Not part of the shared suite: it uses the real network, so that the
 * images show real site icons.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchTestExtension, type TestExtensionHandle, type TestExtensionPage } from 'extkitjs';
import { PAGE_TOUR_VERSION, pageTour } from '../../src/features/product-tour/page-tours';
import { KNOWN_VIEWS } from '../../src/features/types/view-types';
import { demoSeedStorage } from '../e2e/seed';
import { RICH_SEED } from './seed';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = resolve(ROOT, process.env.DOCS_SCREENSHOT_DIR ?? '.output/docs-screenshots');
const WAIT = { timeoutMs: 10_000 };
const TOURS = [
  ...KNOWN_VIEWS,
  ...(['profiles', 'credentials', 'sites'] as const).map((tab) => pageTour('autofill', tab).id),
  ...(['tags', 'labels', 'filters'] as const).map((tab) => pageTour('organize', tab).id),
];

setDefaultTimeout(300_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  await mkdir(OUT, { recursive: true });
  ext = await launchTestExtension({
    browser: 'chrome',
    rootDir: ROOT,
    outDir: '.output/chrome-mv3',
    grantHostPermissions: true,
    headless: true,
    windowSize: { width: 900, height: 700 },
  });
});
afterAll(async () => {
  await ext?.close();
});

test('captures every documented view in light and dark themes', async () => {
  await ext.storage.set({
    ...demoSeedStorage(),
    productTourCompleted: true,
    pageTourHistory: Object.fromEntries(TOURS.map((id) => [id, PAGE_TOUR_VERSION])),
    ...RICH_SEED,
  });
  const page = await ext.openPage('popup.html');
  await page.setViewportSize(360, 600);

  const crashed: string[] = [];
  const shot = async (name: string) => {
    await page.expect({ css: '#app > *', nth: 0 }, WAIT).toBeVisible();
    // No focus outline or hover tooltip left over from the click that led here.
    await page.mouse.move(1, 599);
    await page.evaluate('document.activeElement?.blur()');
    await Bun.sleep(700);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    if (await page.find({ text: 'Something went wrong', nth: 0 })) crashed.push(name);
  };
  // Site icons come from the network. Without one the letter avatar stays, which is still a picture.
  const siteIcons = async () => {
    const loaded = `['demo-seed-1', 'demo-seed-2'].every((id) =>
      document.querySelector('#email-button-' + id + ' img')?.naturalWidth > 0)`;
    for (let i = 0; i < 100 && !(await page.evaluate<boolean>(loaded)); i++) await Bun.sleep(100);
  };
  const view = async (name: string) => {
    await page.goto(`popup.html?view=${name}`);
    await page.expect({ css: '#app > *', nth: 0 }, WAIT).toBeVisible();
  };
  const click = (target: Parameters<TestExtensionPage['click']>[0]) => page.click(target, WAIT);
  const nav = { role: 'navigation', name: 'Main navigation' };
  const go = async (name: string) => {
    const direct = { role: 'button', name: new RegExp(name, 'i'), within: nav, nth: 0 };
    if (await page.find(direct)) return click(direct);
    await page.evaluate(`[...document.querySelectorAll('nav button')]
      .find((b) => b.textContent.trim() === 'More').focus()`);
    await page.keyboard.press('Enter');
    await click({ role: 'menuitem', name: new RegExp(name, 'i') });
  };
  const tab = (name: RegExp) => click({ role: 'tab', name, nth: 0 });
  const spy = (section: string) => click({ css: `[data-spy-id="${section}"]`, nth: 0 });
  const back = { role: 'button', name: 'Back', nth: 0 };

  for (const theme of ['light', 'dark']) {
    await ext.storage.set({ themeMode: theme, contrastLevel: 'standard' });
    await view('mailbox');
    await page.expect('#email-button-demo-seed-1', WAIT).toBeVisible();
    await siteIcons();
    await shot(`mailbox-overview-${theme}`);
    await click('#email-button-demo-seed-1 [data-row-primary]');
    await page.expect(back, WAIT).toBeVisible();
    await shot(`mailbox-detail-${theme}`);
    await click(back);
    await go('Addresses');
    await shot(`addresses-${theme}`);
    await go('Autofill');
    await shot(`autofill-${theme}`);
    await tab(/Saved Logins/i);
    await shot(`autofill-credentials-${theme}`);

    await view('organize');
    await shot(`organize-${theme}`);
    await tab(/^Labels/);
    await shot(`organize-labels-${theme}`);
    await tab(/^Filters/);
    await shot(`organize-filters-${theme}`);

    await view('automation');
    await shot(`automation-${theme}`);
    await tab(/Site rules/i);
    await shot(`automation-sites-${theme}`);

    await view('analytics');
    await shot(`activity-${theme}`);
    for (const [section, name] of [
      ['performance', 'performance'],
      ['storage', 'storage'],
      ['feed', 'recent'],
    ] as const) {
      await spy(section);
      await shot(`activity-${name}-${theme}`);
    }

    await view('settings');
    await shot(`settings-${theme}`);
    for (const section of ['appearance', 'autofill']) {
      await spy(section);
      await shot(`settings-${section}-${theme}`);
    }
    // Data shares the "Privacy & data" tab, below the privacy cards.
    await spy('privacy');
    await page.evaluate(`document.querySelector('#settings-section-data')
      .scrollIntoView({ block: 'start', behavior: 'instant' })`);
    await shot(`settings-data-${theme}`);

    await view('about');
    await shot(`about-${theme}`);
  }
  expect(crashed).toEqual([]);
  await page.close();
});
