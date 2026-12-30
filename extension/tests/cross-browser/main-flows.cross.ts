/**
 * Main flows, one test body for both browsers. The deep coverage is still the
 * Playwright suite in `tests/e2e`; move a flow here when both browsers can run it.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, openPopup } from './launch';

const ORDER = [
  'Mailbox',
  'Addresses',
  'Autofill',
  'Organize',
  'Automation',
  'Activity',
  'Settings',
  'About',
];

// Bun's default 5 s is less than a browser step may take.
setDefaultTimeout(30_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const labels = (page: TestExtensionPage, selector: string) =>
  page.evaluate<string[]>(
    `[...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => e.textContent.trim())`
  );

/** The footer's own items, then the More menu's. */
async function footer(page: TestExtensionPage) {
  const primary = await labels(page, '.floating-nav .nav-item .nav-label');
  // With the keyboard, as the Playwright specs open it.
  await page.evaluate(`document.querySelector('.floating-nav button[aria-label="More"]').focus()`);
  await page.keyboard.press('Enter');
  await page.waitFor('.more-menu-nav');
  return { primary, more: await labels(page, '[role="group"].more-menu-nav button .nav-label') };
}

test(`${BROWSER}: the footer and More menu follow the saved order`, async () => {
  const page = await openPopup(ext, { minPrimaryItems: 3, autoArrangeMore: false });
  const { primary, more } = await footer(page);
  expect([...primary.filter((label) => label !== 'More'), ...more]).toEqual(ORDER);
  await page.close();
});

test(`${BROWSER}: a forced two-item footer moves the rest into More`, async () => {
  const page = await openPopup(ext, { minPrimaryItems: 2, autoArrangeMore: false });
  const { primary, more } = await footer(page);
  expect(primary).toEqual(['Mailbox', 'Addresses', 'More']);
  expect(more).toEqual(['Autofill', 'Organize', 'Automation', 'Activity', 'Settings', 'About']);
  await page.close();
});

test(`${BROWSER}: a real click on the navbar changes the view`, async () => {
  const page = await openPopup(ext, { minPrimaryItems: 2, autoArrangeMore: false });
  const current = '.floating-nav .nav-item[aria-current="page"] .nav-label';
  await page.click({ role: 'button', name: 'Addresses' }, { real: true });
  await page.waitFor({ text: 'demo.user@example.com' });
  expect(await labels(page, current)).toEqual(['Addresses']);
  await page.close();
});

test(`${BROWSER}: the content script marks the email field on a web page`, async () => {
  const site = Bun.serve({
    port: 0,
    fetch: () =>
      new Response(
        '<!doctype html><title>Sign up</title><form><input id="email" type="email" name="email" autocomplete="email"><input type="password" name="password"><button>Sign up</button></form>',
        { headers: { 'content-type': 'text/html' } }
      ),
  });
  try {
    const setup = await openPopup(ext);
    if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
    await setup.close();
    const page = await ext.openPage(`http://localhost:${site.port}/`);
    expect(await ext.waitForContentScript(page, '#email[data-oc-pad-end]', 10_000)).toBe(true);
    await page.close();
  } finally {
    site.stop(true);
  }
});
