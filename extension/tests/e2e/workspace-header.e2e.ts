import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test.use({ legacyDemo: true });

test('workspace header spans the sidebar and keeps search and notifications usable in the rail', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 840, height: 740 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      sidebarCollapsed: false,
      sidebarPosition: 'left',
      uiDensity: 'expanded',
      notificationSettings: { enabled: false, soundEnabled: false, expiryWarningThreshold: 7 },
    });
  });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const header = page.locator('[data-workspace-header]');
  const sidebar = page.locator('.sidebar-nav');
  const bell = header.getByRole('button', { name: 'Notifications', exact: true });
  const search = header.locator('#inbox-search-input');
  const filter = header.locator('#button-filter');
  const language = header.getByRole('button', { name: 'Language', exact: true });
  const theme = header.getByRole('group', { name: 'Theme mode', exact: true });
  await expect(filter).toBeVisible();
  await expect
    .poll(() =>
      header
        .locator('[data-workspace-brand] img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth)
    )
    .toBeGreaterThan(0);
  const [top, rail] = await Promise.all([header.boundingBox(), sidebar.boundingBox()]);
  if (!top || !rail) throw new Error('Workspace header and sidebar must have bounds');
  const shellWidth = await header.evaluate((node) => node.parentElement?.clientWidth);
  // The shell scales in on load, so the first measurement can be mid-animation.
  await expect.poll(async () => (await header.boundingBox())?.width).toBe(shellWidth);
  expect(rail.y).toBeGreaterThanOrEqual(top.y + top.height);
  const controls = await Promise.all(
    [search, filter, language, theme, bell].map((node) => node.boundingBox())
  );
  const starts = controls.map((bounds) => bounds?.x ?? -1);
  expect(starts[0]).toBeGreaterThan(0);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));

  await filter.click();
  await expect(page.getByRole('menu', { name: 'Filters', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await search.fill('Your verification code');
  await expect(sidebar).toBeVisible();
  await expect(search).toBeFocused();
  await expect(
    page.locator('[data-mainview]').getByText('Your verification code', { exact: true }).first()
  ).toBeVisible();
  await search.press('Escape');
  await expect(search).toHaveValue('');

  await sidebar.locator('[data-sidebar-collapse]').click();
  await page.mouse.move(420, 40);
  await expect(sidebar).toHaveAttribute('data-icon-rail', 'true');
  await expect(header).toBeVisible();
  await expect(page.locator('#button-account-notifications')).toHaveCount(1);
  await bell.click();
  const panel = page.getByRole('dialog', { name: 'Notifications', exact: true });
  const receive = panel.getByRole('switch', { name: 'Receive notifications' });
  await expect(receive).toBeFocused();
  await expect(receive).not.toBeChecked();
  await receive.click();
  await expect(receive).toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('notificationSettings')).notificationSettings
      )
    )
    .toMatchObject({
      enabled: true,
      soundEnabled: false,
      expiryWarningThreshold: 7,
    });
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(bell).toBeFocused();
  await bell.click();
  await expect(panel).toBeVisible();
  await page.setViewportSize({ width: 680, height: 740 });
  await expect(header).toHaveCount(0);
  await expect(sidebar).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  await expect(page.locator('#button-account-notifications')).toHaveCount(0);
});

test('the filter menu saves and manages saved filters', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 840, height: 740 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const filter = page.locator('#button-filter');
  const menu = page.getByRole('menu', { name: 'Filters', exact: true });
  const savedEntry = menu.getByRole('menuitem', { name: 'Saved Filters' });

  await filter.click();
  await expect(savedEntry).toHaveCount(0);
  await menu.getByRole('menuitem', { name: /has OTP/i }).click();
  // Save is offered in the menu itself, without opening a submenu.
  await expect(page.locator('#button-menu-manage-filters')).toHaveCount(0);
  await page.screenshot({ path: 'test-output/filter-menu-save.png' });
  await page.locator('#button-menu-save-filter').click();
  await page.locator('#input-save-filter-name').fill('Codes only');
  await page.locator('#button-save-filter-confirm').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('savedSearchFilters')).savedSearchFilters
      )
    )
    .toMatchObject([{ name: 'Codes only', hasOTP: true }]);

  if ((await menu.count()) === 0) await filter.click();
  // A click after hovering keeps the submenu open.
  await savedEntry.click();
  await expect(page.getByRole('button', { name: 'Codes only', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-output/filter-menu-saved.png' });
  await expect(page.locator('#button-menu-save-filter')).toHaveCount(0);
  await page.locator('#button-menu-manage-filters').click();
  await expect(page.getByRole('dialog')).toContainText('Codes only');
});

for (const shell of ['popup', 'sidepanel']) {
  test(`${shell} shows the strip toggle without the workspace notification settings at 360px`, async ({
    extensionPage: page,
    extensionId,
  }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    await page.goto(extensionUrl(extensionId, `${shell}.html?view=mailbox`));
    await expect(page.locator('[data-mailbox-open-search]')).toBeVisible();
    await expect(page.locator('[data-mailbox-strip-toggle]')).toBeVisible();
    await expect(page.locator('[data-workspace-header]')).toHaveCount(0);
    await expect(page.locator('#button-account-notifications')).toHaveCount(0);
  });
}
