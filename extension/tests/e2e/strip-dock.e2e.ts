import ar from '../../src/locales/ar.json' with { type: 'json' };
import { expect, readStoredTestMail, test } from './fixtures';
import { extensionUrl } from './preview-harness';
import { restartBackground } from './shared-browser';

test('the floating bell opens the notification dock on first use and closes it again', async ({
  extensionPage: page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(() => chrome.storage.local.remove('stripsEdgeCollapsed'));
  await page.reload();
  const bell = page.locator('[data-mailbox-strip-toggle]');
  const dock = page.locator('[data-strip-dock]');
  await expect(bell).toBeEnabled();
  await expect(bell).toHaveAttribute('aria-expanded', 'false');
  await expect(dock).toBeHidden();
  await bell.click();
  await expect(dock).toBeVisible();
  await expect(bell).toHaveAttribute('aria-expanded', 'true');
  await bell.click();
  await expect(dock).toBeHidden();
});

test('website context controls ignore extension pages and return for a real web tab', async ({
  extensionPage: page,
  context,
}) => {
  const siteAccess = page
    .locator('[data-strip-dock]')
    .getByRole('tab', { name: 'Site access', exact: true });
  await expect(siteAccess).toHaveCount(0);
  const website = await context.newPage();
  const url = 'https://api.guerrillamail.com/__e2e__/website-context';
  await website.route(url, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body>Website context fixture</body></html>',
    })
  );
  await website.goto(url);
  await website.bringToFront();
  await page.reload();
  await expect(siteAccess).toBeVisible();
  await website.close();
  await page.bringToFront();
  await page.reload();
  await expect(siteAccess).toHaveCount(0);
});

for (const shell of ['popup', 'sidepanel', 'app']) {
  test(`${shell}: compact dock, explicit verification browsing and stable selection`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await page.setViewportSize({
      width: shell === 'app' ? 1100 : 360,
      height: shell === 'app' ? 800 : 640,
    });
    await page.evaluate(async () => {
      const now = Date.now();
      await chrome.storage.local.set({
        locale: 'en',
        preferredLanguage: 'en',
        stripsEdgeCollapsed: false,
        'storedEmailsByAddress_demo-inbox-1': [0, 1, 2].map((offset) => ({
          id: `dock-${offset}`,
          from: 'security@github.com',
          from_name: 'GitHub',
          subject: 'Verification',
          received_at: now - (offset + 1) * 60_000,
          body_plain: `Your verification code is 12345${offset}.`,
          otp: `12345${offset}`,
          isOtp: true,
          original_inbox: 'demo.user@example.com',
        })),
      });
    });
    // The check made as the page opened still holds the demo mail.
    await restartBackground(page);
    await page.goto(extensionUrl(extensionId, `${shell}.html?view=mailbox`));
    const dock = page.locator('[data-strip-dock]');
    const controls = page.locator('[data-mailbox-controls]');
    const bell = controls.locator('[data-mailbox-strip-toggle]');
    const strip = page.locator('#verification-strip');
    await expect(dock).toBeVisible();
    await expect(controls.getByRole('button')).toHaveCount(4);
    await expect(bell).toHaveAttribute('aria-expanded', 'true');
    const toolbarBounds = await controls.boundingBox();
    const dockBounds = await dock.boundingBox();
    if (!toolbarBounds || !dockBounds)
      throw new Error('Mailbox controls or notification dock are hidden');
    expect(toolbarBounds.y + toolbarBounds.height).toBeLessThan(dockBounds.y);
    expect(toolbarBounds.x).toBeGreaterThanOrEqual(0);
    expect(toolbarBounds.x + toolbarBounds.width).toBeLessThanOrEqual(shell === 'app' ? 1100 : 360);
    // One category has a heading, not a redundant tab selector.
    await expect(dock.getByRole('tablist')).toHaveCount(0);
    const code = strip.locator('#button-copy-current-otp');
    await expect(code).toHaveText('123450');
    await expect(code.locator('svg')).toHaveCount(1);
    const copyWidth = await code.evaluate((node) => node.getBoundingClientRect().width);
    await code.click();
    await expect(code).toHaveAttribute('aria-label', 'Copied!');
    expect(
      Math.abs((await code.evaluate((node) => node.getBoundingClientRect().width)) - copyWidth)
    ).toBeLessThanOrEqual(2);
    await expect(
      strip.getByRole('button', { name: 'Previous verification item', exact: true })
    ).toBeDisabled();
    await strip.getByRole('button', { name: 'Next verification item', exact: true }).click();
    const arrow = strip
      .getByRole('button', { name: 'Previous verification item', exact: true })
      .locator('svg');
    await expect(arrow).toBeVisible();
    expect(await arrow.evaluate((node) => node.getBoundingClientRect().width)).toBe(16);
    await expect(strip.locator('#button-copy-verification')).toHaveText('123451');
    await expect(strip.locator('[data-verification-status]')).toHaveAttribute(
      'data-verification-status',
      'earlier'
    );
    const historyButton = strip.getByRole('button', { name: 'Verification history', exact: true });
    await expect(historyButton).toHaveText('See all');
    // New arrivals change the count without replacing the selected item.
    await page.evaluate(
      async (messages) => {
        const key = 'storedEmailsByAddress_demo-inbox-1';
        await chrome.storage.local.set({
          [key]: [
            {
              ...messages[0],
              id: 'dock-new',
              body_plain: 'Your verification code is 999999.',
              otp: '999999',
              received_at: Date.now(),
            },
            ...messages,
          ],
        });
      },
      await readStoredTestMail(page)
    );
    await expect(strip.locator('#button-copy-verification')).toHaveText('123451');
    await historyButton.click();
    await expect(strip.locator('[data-verification-history]')).toBeVisible();
    await strip
      .getByRole('button', { name: 'Show earlier and expired items', exact: true })
      .click();
    await expect(strip.locator('[data-verification-item]')).toHaveCount(4);
    await expect(strip.getByRole('button', { name: '999999', exact: true })).toBeVisible();
    await strip
      .locator('[data-verification-history]')
      .getByRole('button', { name: '123452', exact: true })
      .click();
    await expect(strip.locator('[data-verification-history]')).toHaveCount(0);
    await expect(strip.locator('#button-copy-verification')).toHaveText('123452');
    await bell.click();
    await expect(dock).toBeHidden();
    await expect(bell).toHaveAttribute('aria-expanded', 'false');
    await expect(controls).toBeVisible();
    await bell.press('Enter');
    await expect(strip.locator('#button-copy-verification')).toHaveText('123452');

    // Sorting creates a second contextual category without opening the search view.
    await controls.getByRole('button', { name: 'Filters', exact: true }).click();
    const sort = page.getByRole('menuitem', { name: 'Sort', exact: true });
    if (shell === 'app') await sort.hover();
    else await sort.click();
    await page.getByRole('button', { name: 'Oldest (date)', exact: true }).click();
    const filters = dock.getByRole('tab', { name: 'Filters applied', exact: true });
    await expect(filters).toBeVisible();
    await filters.click();
    await expect(dock.locator('[role="tabpanel"]:visible')).toHaveCount(1);
    await expect(strip).toHaveCount(0);
    const verification = dock.locator('#strip-tab-verification');
    await verification.press('Enter');
    await expect(verification).toHaveAttribute('aria-selected', 'true');
    await expect(strip).toBeVisible();
    await expect(strip.locator('#button-copy-verification')).toHaveText('123452');
    await page.screenshot({ path: info.outputPath('strip-dock.png'), animations: 'disabled' });
    const height = await dock.evaluate((node) => node.getBoundingClientRect().height);
    await dock.hover();
    expect(await dock.evaluate((node) => node.getBoundingClientRect().height)).toBe(height);
    expect(await dock.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await bell.click();
    await expect(filters).toBeHidden();
    await bell.click();
    await filters.click();
    await expect(dock.locator('[data-strip-dock-content]')).toBeVisible();
    await expect(filters).toHaveAttribute('aria-selected', 'true');
    await page.screenshot({
      path: info.outputPath('strip-dock-filters.png'),
      animations: 'disabled',
    });
    await bell.click();
    await page.evaluate(
      async (messages) => {
        const key = 'storedEmailsByAddress_demo-inbox-1';
        await chrome.storage.local.set({
          [key]: [
            {
              ...messages[0],
              id: 'dock-collapsed',
              body_plain: 'Your verification code is 777777.',
              otp: '777777',
              received_at: Date.now(),
            },
            ...messages,
          ],
        });
      },
      await readStoredTestMail(page)
    );
    await expect(dock.locator('#strip-tab-filter')).toHaveAttribute('aria-selected', 'true');
    await expect(dock).toBeHidden();
    await page.reload();
    await expect(controls).toBeVisible();
    await expect(dock).toBeHidden();
    await expect(bell).toHaveAttribute('aria-expanded', 'false');
  });
}

test('dark RTL verification browsing includes marked expired items and magic links', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    const now = Date.now();
    await chrome.storage.local.set({
      locale: 'ar',
      preferredLanguage: 'ar',
      language: 'ar',
      themeMode: 'dark',
      stripsEdgeCollapsed: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'expired',
          from: 'security@github.com',
          subject: 'Verification',
          body_plain: 'Your verification code is 100000.',
          otp: '100000',
          received_at: now - 60 * 60_000,
        },
        {
          id: 'magic',
          from: 'login@example.org',
          received_at: now - 60_000,
          magicLinks: [
            { url: 'https://example.org/verify?token=test', host: 'example.org', score: 1 },
          ],
        },
      ],
    });
  });
  // The check made as the page opened still holds the demo mail.
  await restartBackground(page);
  await page.reload();
  const strip = page.locator('#verification-strip');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const controls = page.locator('[data-mailbox-controls]');
  const [searchBox, bellBox] = await Promise.all([
    controls.locator('[data-mailbox-open-search]').boundingBox(),
    controls.locator('[data-mailbox-strip-toggle]').boundingBox(),
  ]);
  if (!searchBox || !bellBox) throw new Error('Floating controls are hidden in RTL');
  expect(searchBox.x).toBeGreaterThan(bellBox.x);
  await expect(
    strip.getByRole('button', { name: ar.inbox.openMagicLink, exact: true })
  ).toBeVisible();
  await strip.getByRole('button', { name: ar.stripDock.next, exact: true }).click();
  await expect(strip.locator('#button-copy-verification')).toHaveText('100000');
  await expect(strip.locator('[data-verification-status]')).toHaveAttribute(
    'data-verification-status',
    'expired'
  );
  await page.screenshot({ path: info.outputPath('strip-dock-rtl.png'), animations: 'disabled' });
});
