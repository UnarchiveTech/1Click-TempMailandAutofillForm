/** Wide side panel split panes and tab deep links. Ported from split-deeplinks. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const wide = async () => {
  const page = await open(ext, 'sidepanel.html', { width: 1600, height: 1000 });
  await page.expect('.sidebar-nav', { timeoutMs: 10_000 }).toBeVisible();
  return page;
};
const tab = (name: string | RegExp) => ({ role: 'tab', name, exact: true });
const width = (page: TestExtensionPage, selector: string) =>
  page.evaluate<number>(
    `[...document.querySelectorAll('${selector}')].find((el) => el.getClientRects().length)?.getBoundingClientRect().width ?? 0`
  );
async function wider(page: TestExtensionPage, than: number) {
  const deadline = Date.now() + 15_000;
  while ((await width(page, '[data-mainview]')) <= than && Date.now() < deadline)
    await Bun.sleep(100);
  expect(await width(page, '[data-mainview]')).toBeGreaterThan(than);
}

test(`${BROWSER}: a settings subpage docks in the split pane and folds when narrowed`, async () => {
  const page = await wide();
  await page.goto('sidepanel.html?view=settings');
  const settings = '[data-splitview] [data-utility-page="settings"]';
  await page.expect(settings, { timeoutMs: 10_000 }).toBeVisible();
  await page.click(`${settings} #setting-keybindings`);
  await page.expect('[data-splitview] [data-utility-page="keybindings"]').toBeVisible();
  await page.expect('[data-mainview] [data-mailbox-open-search]').toBeVisible();
  const main = await page.boundingBox('[data-mainview]');
  const detail = await page.boundingBox('[data-splitview]');
  expect(main.x).toBeLessThan(detail.x);
  await page.click({ ...tab('Settings'), within: '[data-splitview]' });
  await page.click(`${settings} #setting-storage`);
  await page.expect('[data-splitview] [data-utility-page="storagePerformance"]').toBeVisible();
  await page.setViewportSize(640, 800);
  await page.expect({ css: '[data-splitview]' }, { timeoutMs: 10_000 }).toHaveCount(0);
  await page.expect({ css: '.sidebar-nav' }).toHaveCount(0);
  await page.expect({ text: 'Storage & Performance', nth: 0 }).toBeVisible();
  await page.expect({ role: 'button', name: 'Back', nth: 0 }).toBeVisible();
  await page.close();
});

test(`${BROWSER}: autofill deep links override the visible tab, cold and mid-session`, async () => {
  const page = await wide();
  await page.goto('sidepanel.html?view=autofill&tab=credentials');
  const logins = { role: 'tab', hasText: 'Saved Logins' };
  const identities = { role: 'tab', hasText: 'Identities' };
  await page.expect(logins, { timeoutMs: 15_000 }).toHaveAttribute('aria-selected', 'true');
  await page.click(identities);
  await page.expect(identities).toHaveAttribute('aria-selected', 'true');
  await ext.storage.set({
    openView: 'autofill',
    autofillTab: 'credentials',
    openViewAt: Date.now(),
  });
  await page.expect(logins, { timeoutMs: 10_000 }).toHaveAttribute('aria-selected', 'true');
  await page.close();
});

test(`${BROWSER}: the Organize manager switches tabs and create actions`, async () => {
  const page = await wide();
  await page.click('.sidebar-nav [data-sidebar-destination="organize"]');
  const manager = { role: 'dialog', name: 'Organize', exact: true };
  const action = (name: string) => ({ role: 'button', hasText: name, within: manager });
  await page.expect(action('New tag')).toBeVisible();
  for (const [name, create] of [
    ['Filters', 'New filter'],
    ['Labels', 'New label'],
    ['Tags', 'New tag'],
  ]) {
    const target = { role: 'tab', hasText: new RegExp(`^\\s*${name}`), within: manager };
    await page.click(target);
    await page.expect(target).toHaveAttribute('aria-selected', 'true');
    await page.expect(action(create as string)).toBeVisible();
  }
  await page.close();
});

test(`${BROWSER}: dragging the split divider resizes the list and persists`, async () => {
  const page = await wide();
  await page.click('#email-button-demo-seed-1');
  await page.expect('[data-message-header]').toBeVisible();
  const handle = { css: '.split-resize-handle', nth: 0 };
  await page.expect(handle).toBeVisible();
  const before = await width(page, '[data-mainview]');
  expect(before).toBeGreaterThan(0);
  // Grab near the top: the collapse button owns the divider's middle.
  const box = await page.boundingBox(handle);
  const x = box.x + box.width / 2;
  const y = box.y + 40;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 140, y, { steps: 6 });
  await page.mouse.up();
  await wider(page, before + 130);
  const stored = (await ext.storage.get(['splitListWidthPx'])).splitListWidthPx as number;
  expect(stored).toBeGreaterThan(before + 130);
  await page.goto('sidepanel.html');
  await page.expect('.sidebar-nav', { timeoutMs: 15_000 }).toBeVisible();
  await page.click('#email-button-demo-seed-1');
  await wider(page, before + 130);
  await page.close();
});
