/**
 * Message links, the autofill identity split button and archived-mailbox
 * details. Ported from mailbox-links-and-identity-controls.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { demoSeedStorage } from '../e2e/seed';
import { BROWSER, launch, open } from './launch';
import { activateTab } from './tabs';

setDefaultTimeout(90_000);

const KEY = 'storedEmailsByAddress_demo-inbox-1';

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

async function until<T>(read: () => Promise<T>, want: T) {
  const deadline = Date.now() + 10_000;
  let value = await read();
  while (value !== want && Date.now() < deadline) {
    await Bun.sleep(100);
    value = await read();
  }
  expect<unknown>(value).toBe(want);
}
const button = (name: string, within?: string | object) => ({
  role: 'button',
  name,
  exact: true,
  ...(within ? { within } : {}),
});

/** A background tab leaves the menu mid-animation; a screenshot draws the next frame. */
async function choose(page: TestExtensionPage, name: string) {
  const option = { role: 'option', name, exact: true };
  await until(async () => {
    await page.screenshot();
    const box = await page.boundingBox(option);
    return box.y + box.height <= (await page.evaluate<number>('innerHeight'));
  }, true);
  await page.click(option, { real: true });
}

test(`${BROWSER}: message links show a favicon or avatar, social ones grouped`, async () => {
  const seedMail = (demoSeedStorage() as unknown as Record<string, object[]>)[KEY] as object[];
  // A 32px square drawn by the page, as the cached favicon.
  const page = await open(ext, 'popup.html', { height: 640 });
  const icon = await page.evaluate<string>(`(() => { const c = document.createElement('canvas');
    c.width = c.height = 32; const x = c.getContext('2d'); x.fillStyle = '#6750a4';
    x.fillRect(0, 0, 32, 32); return c.toDataURL(); })()`);
  await ext.storage.set({
    [KEY]: [
      {
        ...seedMail[0],
        body_plain: '',
        body_html:
          '<a href="https://shop.example/receipt">Receipt</a><a href="https://www.instagram.com/shop">Instagram</a><a href="https://x.com/shop">Updates</a>',
      },
    ],
    favicon_success_cache: {
      'instagram.com': { timestamp: Date.now(), url: icon, resolutionVersion: 3 },
    },
    favicon_error_cache: {
      'shop.example': { timestamp: Date.now() },
      'x.com': { timestamp: Date.now() },
    },
  });
  await page.reload();
  await page.click(
    { css: '[data-selectable-row] [data-row-primary]', nth: 0 },
    { timeoutMs: 10_000 }
  );
  await page.click({ ...button('Links in this email (3)'), nth: 0 }, { timeoutMs: 10_000 });
  const dialog = { role: 'dialog' };
  const heading = (name: string) => ({ role: 'heading', name, within: dialog });
  await page.expect(heading('Website links (1)')).toBeVisible();
  await page.expect(heading('Social media (2)')).toBeVisible();
  await page.expect({ css: '[role="dialog"] [data-email-link]' }).toHaveCount(3);
  const image = `[...document.querySelectorAll('[role="dialog"] [data-email-link]')].find((el) => el.textContent.includes('Instagram'))?.querySelector('img')`;
  await until(() => page.evaluate<number>(`${image}?.naturalWidth ?? 0`), 32);
  await until(() => page.evaluate<string>(`getComputedStyle(${image}).opacity`), '1');
  await page
    .expect({
      css: '[aria-hidden="true"]',
      within: { css: '[role="dialog"] [data-email-link]', hasText: 'Receipt' },
      nth: 0,
    })
    .toBeVisible();
  await page.close();
});

test(`${BROWSER}: the autofill split control picks identities and opens the form`, async () => {
  const site = 'https://signup.example.com/demo/signup';
  await ext.route(site, {
    contentType: 'text/html',
    body: '<!doctype html><title>Sign up</title><form><input type="email" autocomplete="email"><input type="password" autocomplete="new-password"></form>',
  });
  const page = await open(ext, 'popup.html', {
    height: 640,
    settings: {
      identities: [
        { id: 'one', name: 'Personal', firstName: 'Alex', lastName: 'River' },
        { id: 'two', name: 'Work', firstName: 'Sam', lastName: 'Lake' },
      ],
      selectedIdentityId: 'one',
      stripsEdgeCollapsed: false,
    },
  });
  if (BROWSER === 'firefox') await ext.permissions.grant({ origins: ['<all_urls>'] });
  const signup = await ext.openPage(site);
  await page.reload();
  // This tab is behind the form's, so its animations can stall part-way.
  if (BROWSER === 'chrome') await page.setReducedMotion('reduce');
  await activateTab(page, site);
  const tab = { role: 'tab', name: 'Autofill', exact: true, within: '[data-strip-dock]' };
  await page.click(tab, { timeoutMs: 20_000 });
  await page.expect('#button-autofill').toHaveText('Autofill (Personal)');
  await page.click('#button-identity-selector', { real: true });
  await Bun.sleep(1000);
  await choose(page, 'Work');
  await page.expect('#button-autofill').toHaveText('Autofill (Work)');
  expect(
    await page.evaluate(
      `(() => { const n = document.querySelector('#button-autofill > span'); return n.scrollWidth <= n.clientWidth; })()`
    )
  ).toBe(true);
  await until(
    async () => (await ext.storage.get(['selectedIdentityId'])).selectedIdentityId,
    'two'
  );
  // The popup can be back in front by now, which takes the website's tab out of the dock.
  await activateTab(page, site);
  await page.click(tab, { timeoutMs: 20_000 });
  await page.click('#button-identity-selector', { real: true });
  await choose(page, 'Create new identity');
  await page.expect({ role: 'dialog' }).toBeVisible();
  await signup.close();
  await page.close();
});

test(`${BROWSER}: an archived renewable mailbox has its toggle and keeps every tag`, async () => {
  const address = (demoSeedStorage() as unknown as { addresses: object[] }).addresses[0];
  const page = await open(ext, 'popup.html?view=mailbox', {
    height: 640,
    settings: {
      addresses: [
        {
          ...address,
          provider: 'guerrilla',
          accountStatus: 'archived',
          status: 'archived',
          archiveReason: 'manual',
          autoExtend: false,
          expiresAt: Date.now() + 3600000,
          tags: [
            { name: 'Work', color: '#6750a4' },
            { name: 'Shopping', color: '#386a20' },
          ],
        },
      ],
    },
  });
  const renewal = { role: 'group', name: 'Auto-renew', exact: true };
  await page.expect(renewal, { timeoutMs: 10_000 }).toBeVisible();
  await page.click(button('On', renewal));
  await page.expect({ role: 'dialog' }).toBeVisible();
  await page.keyboard.press('Escape');
  await page.goto('popup.html?view=addresses');
  await page.click({ role: 'tab', hasText: /^\s*Inactive/ }, { timeoutMs: 10_000 });
  await page.click({
    role: 'button',
    hasText: 'demo.user@example.com',
    within: { css: '[data-address][data-selectable-row]', nth: 0 },
  });
  await page.expect('[data-address-stats="lifecycle"]').toBeVisible();
  await page.expect(button('Edit tag Shopping')).toBeVisible();
  await page.close();
});
