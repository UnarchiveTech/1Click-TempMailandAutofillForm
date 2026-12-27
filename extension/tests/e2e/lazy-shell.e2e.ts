import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

async function observeScriptRequests(page: import('@playwright/test').Page, browserName: string) {
  const requests = new Set<string>();
  page.on('request', (request) => requests.add(request.url()));
  // Extension pages can omit module requests from Resource Timing. Observe
  // actual requests so an empty performance list cannot pass this assertion.
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    session.on('Network.requestWillBeSent', (event) => requests.add(event.request.url));
  }
  return requests;
}

test('returning-user boot defers optional overlays and keyboard opening still focuses and dismisses them', async ({
  extensionPage: page,
  browserName,
}) => {
  const requests = await observeScriptRequests(page, browserName);
  await page.reload();
  await expect(page.locator('[id^="email-button-"]').first()).toBeVisible();
  const resources = [...requests];
  // Proves script requests are being observed, so the absences below mean something.
  expect(resources.some((name) => /\/chunks\/.+\.js$/.test(name))).toBe(true);
  for (const chunk of [
    'CommandPalette-',
    'KeyboardShortcutsCheatSheet-',
    'Onboarding-',
    'ProviderCreateMenu-',
    'AddressesSplitView-',
    'AutofillSplitView-',
    'SettingsView-',
    'SettingsSplitView-',
    'SecondaryViews-',
  ])
    expect(resources.some((name) => name.includes(chunk))).toBe(false);

  const opener = page.getByRole('button', { name: 'Open full page', exact: true });
  await opener.focus();
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette', exact: true });
  await expect(palette).toBeVisible();
  await expect(palette.getByRole('searchbox')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(opener).toBeFocused();

  await page.keyboard.press('?');
  const shortcuts = page.getByRole('dialog', { name: 'Keyboard Shortcuts', exact: true });
  await expect(shortcuts).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(shortcuts).toBeHidden();
});

test('deferred route wrappers load on first and repeated direct entry', async ({
  extensionPage: page,
  extensionId,
  browserName,
}) => {
  // Exercise twelve cold navigations without sharing time with a parallel worker.
  test.setTimeout(120_000);
  const requests = await observeScriptRequests(page, browserName);
  for (const [view, chunk, control] of [
    ['addresses', 'AddressesSplitView-', '[data-tour="manage-tabs"]'],
    ['autofill', 'AutofillSplitView-', '[data-tour="autofill-hub"]'],
    ['settings', 'SettingsView-', '[data-tour="settings-search"] input'],
    ['analytics', 'SecondaryViews-', '[data-activity-grid="totals"]'],
  ]) {
    await page.goto(extensionUrl(extensionId, `popup.html?view=${view}`));
    await expect(page.locator(control).first()).toBeVisible();
    expect([...requests].some((url) => url.includes(chunk))).toBe(true);
    // The startup view query is consumed by the shell. A bare popup reload
    // returns to mailbox; request the route explicitly when reopening it.
    await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
    await expect(page.locator('[data-mailbox-open-search]')).toBeVisible();
    await page.goto(extensionUrl(extensionId, `popup.html?view=${view}`));
    await expect(page.locator(control).first()).toBeVisible();
  }
});

test('a failed deferred route reports an error and leaves navigation usable', async ({
  extensionPage: page,
  extensionId,
  browserName,
}) => {
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setBlockedURLs', { urls: ['*AddressesSplitView-*.js'] });
  } else {
    await page.route('**/chunks/AddressesSplitView-*.js', (route) => route.abort());
  }
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  await expect(page.getByRole('alert').filter({ hasText: 'Failed to load view' })).toBeVisible();
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await expect(page.locator('[data-mailbox-open-search]')).toBeVisible();
});

test('a failed deferred overlay can be dismissed instead of trapping the shell', async ({
  extensionPage: page,
  browserName,
}) => {
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setBlockedURLs', { urls: ['*CommandPalette-*.js'] });
  } else {
    await page.route('**/chunks/CommandPalette-*.js', (route) => route.abort());
  }
  await page.getByRole('button', { name: 'Open full page', exact: true }).focus();
  await page.keyboard.press('Control+k');
  const failure = page.getByRole('dialog', { name: 'Failed to load view', exact: true });
  await expect(failure).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(failure).toBeHidden();
  await expect(page.locator('[data-mailbox-open-search]')).toBeVisible();
});
