import { expect, readStoredTestMail, test } from './fixtures';
import { tabKey } from './preview-harness';

test('currency and calendar prose are rejected, all coupons and original link labels survive rescan', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'magic',
          subject: 'Confirm your email',
          body_html: '<a href="https://example.com/verify?token=fixture-only">Confirm Email</a>',
        },
        {
          id: 'currency',
          subject: 'Verification information',
          body_html: '<p>€20 saving and £20 savings</p>',
          otp: '20saving',
        },
        {
          id: 'date',
          subject: 'Verification information',
          body_html: '<p>Oct 18</p>',
          otp: 'Oct18',
        },
        {
          id: 'coupons',
          subject: 'Special offers',
          body_html: '<p>Coupon codes: HELLO, SAVE and EXTRA20.</p>',
        },
      ].map((item, index) => ({
        ...item,
        from: 'auth@example.com',
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      })),
    });
    await chrome.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true });
  });
  await page.reload();
  for (const id of ['currency', 'date']) {
    const row = page.locator(`#email-button-${id}`);
    await expect(row).toBeVisible();
    await expect(row.locator('[data-otp-uncertain], [id^="otp-badge"]')).toHaveCount(0);
  }
  const coupons = page.locator('#email-button-coupons [data-coupon-badge]');
  await expect(coupons).toHaveCount(3);
  await expect(coupons.nth(0)).toContainText('HELLO');
  await expect(coupons.nth(1)).toContainText('SAVE');
  await expect(coupons.nth(2)).toContainText('EXTRA20');
  await expect(page.locator('#magic-link-badge-magic')).toContainText('Confirm Email');
  await page.screenshot({
    path: info.outputPath('mailbox-labels-360x600.png'),
    animations: 'disabled',
  });
  await page.locator('#email-button-magic').click();
  await expect(
    page.locator('[data-message-header]').getByRole('button', { name: 'Magic Link', exact: true })
  ).toBeVisible();
});

test('scrolling down collapses the selector without a search gap and up restores it', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': Array.from({ length: 80 }, (_, index) => ({
        id: `scroll-${index}`,
        from: 'updates@example.com',
        subject: `Message ${index}`,
        body_plain: 'A message for scrolling',
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      })),
    });
  });
  await page.reload();
  const selector = page.locator('.account-selector-container');
  const list = page.getByRole('region', { name: 'Email list', exact: true });
  await expect(selector).not.toHaveAttribute('inert');
  await list.hover();
  await page.mouse.wheel(0, 750);
  await expect(selector).toHaveAttribute('inert');
  await expect
    .poll(() => selector.evaluate((element) => element.getBoundingClientRect().height))
    .toBe(0);
  const search = page.locator('[data-tour="search-filter"]');
  await expect
    .poll(() => search.evaluate((element) => getComputedStyle(element).paddingTop))
    .toBe('0px');
  await page.screenshot({
    path: info.outputPath('selector-collapsed-360x600.png'),
    animations: 'disabled',
  });
  await list.hover();
  await page.mouse.wheel(0, -500);
  await expect(selector).not.toHaveAttribute('inert');
  await expect
    .poll(() => selector.evaluate((element) => element.getBoundingClientRect().height))
    .toBeGreaterThan(0);
});

test('a short list can restore its selector after collapse removes its scrollbar', async ({
  extensionPage: page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': Array.from({ length: 4 }, (_, index) => ({
        id: `short-${index}`,
        from: 'updates@example.com',
        subject: `Short-list message ${index}`,
        body_plain: 'A short-list message',
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      })),
    });
  });
  await page.reload();
  const list = page.getByRole('region', { name: 'Email list', exact: true });
  const selector = page.locator('.account-selector-container');
  await expect
    .poll(() => list.evaluate((element) => element.scrollHeight - element.clientHeight))
    .toBeGreaterThan(24);
  await list.hover();
  await page.mouse.wheel(0, 300);
  await expect(selector).toHaveAttribute('inert');
  await expect
    .poll(() => list.evaluate((element) => element.scrollHeight <= element.clientHeight))
    .toBe(true);
  await page.mouse.wheel(0, -100);
  await expect(selector).not.toHaveAttribute('inert');
});

test('cleanup choices and independent Bin retention persist through keyboard interaction', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({ openView: 'storagePerformance', openViewAt: Date.now() });
  });
  const action = page.getByRole('combobox', { name: 'Old mail action', exact: true });
  await expect(action).toContainText('Move to Bin');
  const retention = page.getByRole('combobox', {
    name: 'Select email retention period',
    exact: true,
  });
  await retention.press('Enter');
  const retentionMenu = page.getByRole('listbox', {
    name: 'Select email retention period',
    exact: true,
  });
  await retentionMenu.press('End');
  await retentionMenu.press('Enter');
  const age = page.getByRole('spinbutton', { name: 'Old Inbox mail age (days)', exact: true });
  await age.fill('21');
  await age.press(tabKey(page));
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('emailRetentionDays')).emailRetentionDays
      )
    )
    .toBe(21);
  await action.press('Enter');
  const actionMenu = page.getByRole('listbox', { name: 'Old mail action', exact: true });
  await actionMenu.press('ArrowDown');
  await actionMenu.press('Enter');
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('mailCleanupSettings')).mailCleanupSettings?.action
      )
    )
    .toBe('archive');
  const days = page.getByRole('spinbutton', { name: 'Bin retention (days)', exact: true });
  await expect(days).toHaveValue('30');
  await days.fill('14');
  await days.press('Tab');
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('mailCleanupSettings')).mailCleanupSettings?.binDays
      )
    )
    .toBe(14);
  await page.screenshot({
    path: info.outputPath('cleanup-settings-360x600.png'),
    animations: 'disabled',
  });
});

test('background cleanup applies the selected action and honors a separate 30-day Bin clock', async ({
  extensionPage: page,
}) => {
  const result = await page.evaluate(async () => {
    const now = Date.now();
    const day = 86400000;
    await chrome.storage.local.set({
      mailCleanupSettings: { action: 'bin', binDays: 30 },
      'storedEmailsByAddress_demo-inbox-1': [
        { id: 'old-inbox', received_at: now - 50 * day },
        {
          id: 'recent-bin',
          received_at: now - 100 * day,
          local_deleted: true,
          local_deleted_at: now - day,
        },
        {
          id: 'expired-bin',
          received_at: now - 100 * day,
          local_deleted: true,
          local_deleted_at: now - 31 * day,
        },
        { id: 'legacy-bin', received_at: now - 100 * day, local_deleted: true },
      ],
    });
    const response = await chrome.runtime.sendMessage({
      type: 'cleanupOldStoredEmails',
      activeRetentionDays: 30,
      archivedRetentionDays: 90,
    });
    return { response, now };
  });
  expect(result.response.success).toBe(true);
  const emails = await readStoredTestMail(page);
  expect(emails.map((email) => email.id)).toEqual(['old-inbox', 'recent-bin', 'legacy-bin']);
  expect(emails[0].local_deleted_at).toBeGreaterThanOrEqual(result.now);
  expect(emails[2].local_deleted_at).toBeUndefined();
  expect(emails[2].local_bin_retention_started_at).toBeGreaterThanOrEqual(result.now);
});
