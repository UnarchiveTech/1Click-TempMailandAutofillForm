import { expect, test } from './fixtures';

test('settings children have their own tabs, preserve the hub and return to it on close', async ({
  extensionPage: page,
}, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      sidebarCollapsed: false,
      splitPaneCollapsed: false,
      uiDensity: 'expanded',
    });
  });
  await page.goto(page.url().replace('popup.html', 'app.html'));
  const nav = (view: string) =>
    page.locator(`[data-sidebar-nav-item="${view}"] [data-sidebar-destination]`).first();
  const sidebar = page.locator('aside.sidebar-nav');
  await expect(sidebar).toBeVisible();
  expect((await sidebar.boundingBox())?.x).toBeLessThan(20);
  await page.locator('[data-sidebar-nav-item="autofill"] [data-sidebar-disclosure]').click();
  const submenu = page.locator('[data-sidebar-submenu="autofill"]');
  await expect(submenu).toBeVisible();
  await expect(submenu.locator('button svg')).toHaveCount(3);
  await nav('settings').click();
  const settings = page.locator('[data-utility-page="settings"]');
  const search = settings.locator('[data-tour="settings-search"] input');
  await search.fill('Customize Navigation Bar');
  await settings
    .getByRole('button', { name: /Customize Navigation Bar/ })
    .first()
    .click();
  const tabs = page.locator('[data-message-tabs]');
  await expect(
    tabs.getByRole('tab', { name: 'Customize Navigation Bar', exact: true })
  ).toHaveAttribute('aria-selected', 'true');
  await tabs.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(search).toHaveValue('Customize Navigation Bar');
  await tabs.getByRole('tab', { name: 'Customize Navigation Bar', exact: true }).click();
  await tabs
    .getByRole('button', { name: 'Close tab: Customize Navigation Bar', exact: true })
    .click();
  await expect(tabs.getByRole('tab', { name: 'Settings', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await search.fill('Keyboard Shortcuts');
  await settings
    .getByRole('button', { name: /Keyboard Shortcuts/ })
    .first()
    .click();
  const keys = page.locator('[data-utility-page="keybindings"]');
  await expect(keys.locator('[data-shortcut-action]')).toHaveCount(23);
  await expect(keys.getByText('Browser shortcuts', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('shortcut-grid-and-settings-tabs.png') });
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(keys.locator('[data-shortcut-action]').first()).toBeVisible();
});

test('inactive navbar badges anchor to labels while active badges anchor to icons', async ({
  extensionPage: page,
}, info) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      minPrimaryItems: 3,
      navIndicatorModes: { mailbox: 'count' },
      customNavOrder: [
        'mailbox',
        'addresses',
        'autofill',
        'organize',
        'automation',
        'activity',
        'settings',
        'about',
      ],
    });
  });
  await page.reload();
  const mailbox = page.locator('.floating-nav .nav-item').filter({ hasText: 'Mailbox' });
  await expect(mailbox.locator('.nav-icon .nav-badge')).toBeVisible();
  await page.goto(new URL('popup.html?view=addresses', page.url()).href);
  await expect(mailbox.locator('.nav-label .nav-badge')).toBeVisible();
  await expect(mailbox.locator('.nav-icon .nav-badge')).toHaveCount(0);
  await expect
    .poll(() => mailbox.locator('.nav-icon').evaluate((node) => node.getBoundingClientRect().width))
    .toBe(0);
  await page.screenshot({ path: info.outputPath('inactive-mailbox-count.png') });
});
