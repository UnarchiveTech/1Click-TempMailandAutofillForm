import ar from '../../src/locales/ar.json' with { type: 'json' };
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';
import { demoSeedStorage } from './seed';

test('fresh Minimal users can opt into selected Extended features and switch back', async ({
  context,
  extensionId,
  previewBase,
}) => {
  test.skip(!!previewBase, 'Requires a fresh installed extension profile');
  const page = await context.newPage();
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto(extensionUrl(extensionId, 'popup.html'));
  const { featureMode: _mode, ...seed } = demoSeedStorage(true);
  await page.evaluate((storage) => chrome.storage.local.set(storage), seed);
  await page.reload();

  await expect(page.getByText('Your verification code', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => chrome.scripting.getRegisteredContentScripts())).toEqual([]);
  await expect(page.getByRole('button', { name: 'Activity', exact: true })).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('button', { name: 'About', exact: true })).toBeVisible();
  await expect(nav.getByRole('button', { name: 'More', exact: true })).toHaveCount(0);
  const dock = page.locator('[data-strip-dock]');
  await dock.getByRole('tab', { name: 'Extended', exact: true }).click();
  await expect(dock.getByText('Want to explore extended features?')).toBeVisible();
  const preview = dock.getByRole('button', { name: 'Organize', exact: true });
  await preview.click();
  const previewDialog = page.getByRole('dialog', { name: 'Organize' });
  await previewDialog.getByRole('button', { name: 'Close', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(previewDialog.getByRole('region', { name: 'Organize' })).toBeFocused();
  await previewDialog.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'No, continue using Minimal Mode' }).click();
  await preview.click();
  await page.reload();
  await page.getByRole('button', { name: 'Enable Organize', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(async () => (await chrome.storage.local.get('featureMode')).featureMode)
    )
    .toMatchObject({ mode: 'minimal', minimalFeatures: { organize: true } });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=settings'));
  const minimal = page.getByRole('radio', { name: /^Minimal/ });
  const extended = page.getByRole('radio', { name: /^Extended/ });
  await expect(minimal).toBeChecked();
  await extended.check();
  const features = page.getByRole('group', { name: 'Extended features' }).getByRole('checkbox');
  await expect(features).toHaveCount(5);
  for (const checkbox of await features.all()) await expect(checkbox).toBeChecked();
  await page.getByRole('checkbox', { name: /Activity timeline/ }).uncheck();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Allow website access' })).toBeVisible();
  expect(await page.evaluate(() => chrome.scripting.getRegisteredContentScripts())).toEqual([]);
  expect(await page.evaluate(() => chrome.permissions.contains({ origins: ['<all_urls>'] }))).toBe(
    false
  );

  await minimal.check();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Allow website access' })).toHaveCount(0);
  await extended.check();
  await expect(page.getByRole('checkbox', { name: /Activity timeline/ })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: /Mailbox and site automation/ })).toBeChecked();
  expect(
    await page.evaluate(async () => {
      const stored = await chrome.storage.local.get('storedEmailsByAddress_demo-inbox-1');
      return stored['storedEmailsByAddress_demo-inbox-1']?.some(
        (email: { id: string }) => email.id === 'demo-seed-1'
      );
    })
  ).toBe(true);
});

test('the popup logo follows the chosen interface language and keeps the brand', async ({
  extensionPage: page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(() =>
    chrome.storage.local.set({ language: 'ar', locale: 'ar', preferredLanguage: 'ar' })
  );
  await page.reload();
  const logo = page.getByRole('button', { name: ar.nav.about, exact: true }).filter({
    hasText: '1Click',
  });
  await expect(logo.getByText(ar.actionTitle.logoTempMail, { exact: true })).toBeVisible();
  await expect(logo.getByText(ar.actionTitle.logoFormAutofill, { exact: true })).toBeVisible();
  await expect(logo.getByText('1Click', { exact: true })).toBeVisible();
});

test('two Settings windows save independent feature choices', async ({
  extensionPage: first,
  context,
  extensionId,
}) => {
  const settings = extensionUrl(extensionId, 'popup.html?view=settings');
  await dismissFirstRunTour(first);
  await first.goto(settings);
  const second = await context.newPage();
  await dismissFirstRunTour(second);
  await second.goto(settings);
  const activity = /Activity timeline/;
  const automation = /Mailbox and site automation/;
  await first.getByRole('checkbox', { name: activity }).uncheck();
  await second.getByRole('checkbox', { name: automation }).uncheck();
  await first.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(second.getByRole('checkbox', { name: activity })).not.toBeChecked();
  await second.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(first.getByRole('checkbox', { name: automation })).not.toBeChecked();
  await expect(first.getByRole('checkbox', { name: activity })).not.toBeChecked();
});

test('animation and language settings update an already-open extension window', async ({
  extensionPage: first,
  context,
  extensionId,
}) => {
  await dismissFirstRunTour(first);
  await first.evaluate(() => chrome.storage.local.set({ uiDensity: 'expanded' }));
  await first.goto(extensionUrl(extensionId, 'popup.html?view=settings'));
  const second = await context.newPage();
  await dismissFirstRunTour(second);
  await second.goto(extensionUrl(extensionId, 'app.html'));
  await expect(second.locator('html')).toHaveAttribute('lang', 'en');
  const sidebar = await context.newPage();
  await sidebar.setViewportSize({ width: 1100, height: 760 });
  await dismissFirstRunTour(sidebar);
  await sidebar.goto(extensionUrl(extensionId, 'sidepanel.html'));

  await first.getByRole('switch', { name: 'UI animations', exact: true }).click();
  await expect(second.locator('html')).toHaveAttribute('data-ui-motion-off', '');
  await expect(sidebar.locator('html')).toHaveAttribute('data-ui-motion-off', '');
  const language = sidebar
    .locator('[data-workspace-header]')
    .getByRole('button', { name: 'Language' });
  await language.click();
  await sidebar.getByRole('option', { name: /العربية/ }).click();
  await expect(sidebar.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(first.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(second.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(second.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('an open signup page removes its autofill controls when the site grant is revoked', async ({
  demoSignupPage,
  extensionPage,
  previewBase,
}) => {
  test.skip(!!previewBase, 'Uses the installed content script and the browser storage event');
  const { page, cdp } = demoSignupPage;
  if (!('send' in cdp)) throw new Error('Expected native Chromium DevTools');
  const email = page.locator('#email');
  const hasToolbar = async () => {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
    return JSON.stringify(root).includes('fill-all-button');
  };
  await expect.poll(() => email.getAttribute('data-oc-pad-end')).not.toBeNull();
  await expect.poll(hasToolbar).toBe(true);
  // The fixture grants only its signup origin. Publish the same all-site
  // grant transition that the background reports without opening a prompt.
  await extensionPage.evaluate(async () => {
    await chrome.storage.local.set({ websiteAccessGranted: true });
    await chrome.storage.local.set({ websiteAccessGranted: false });
  });
  await expect.poll(() => email.getAttribute('data-oc-pad-end')).toBeNull();
  expect(await email.evaluate((el: HTMLInputElement) => el.style.paddingInlineEnd)).toBe('');
  await expect.poll(hasToolbar).toBe(false);
});
