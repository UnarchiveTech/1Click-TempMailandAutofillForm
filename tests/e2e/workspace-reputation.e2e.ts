import { expect, test } from './fixtures';

test('a utility tab can expand into the main view', async ({ extensionPage: page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({ sidebarCollapsed: false, splitPaneCollapsed: false });
  });
  await page.goto(page.url().replace('popup.html', 'app.html'));
  await page
    .locator('[data-sidebar-nav-item="settings"] [data-sidebar-destination]')
    .first()
    .click();
  const settings = page.locator('[data-utility-page="settings"]');
  await expect(settings).toBeVisible();
  await settings.getByRole('button', { name: 'Expand', exact: true }).click();
  await expect(settings).toBeHidden();
  await expect(page.locator('[data-tour="settings-search"] input:visible')).toBeVisible();
  await expect(
    page.locator('[data-sidebar-nav-item="settings"] [aria-current="page"]')
  ).toBeVisible();
});

test('closable utility pages share message tabs and retain the mailbox and settings search', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({ sidebarCollapsed: false, splitPaneCollapsed: false });
  });
  await page.goto(page.url().replace('popup.html', 'app.html'));
  const row = page.locator('[id^="email-button-"]').first();
  await expect(row).toBeVisible();
  const rowId = await row.getAttribute('id');
  await row.click();
  await expect(page.locator('[data-message-tabs] [role="tab"]')).toHaveCount(1);
  const nav = (view: string) =>
    page.locator(`[data-sidebar-nav-item="${view}"] [data-sidebar-destination]`).first();
  await nav('settings').click();
  const tabs = page.locator('[data-message-tabs]');
  await expect(tabs.getByRole('tab', { name: 'Settings', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(nav('settings')).toHaveAttribute('aria-current', 'page');
  await expect(nav('mailbox')).not.toHaveAttribute('aria-current', 'page');
  await expect(page.locator(`#${rowId}`)).toBeVisible();
  const settings = page.locator('[data-utility-page="settings"]');
  const search = settings.locator('[data-tour="settings-search"] input');
  await search.fill('VirusTotal');
  await expect(settings.locator('[data-virus-total-settings]')).toBeVisible();
  await expect(settings.locator('[data-virus-total-settings] [role="switch"]')).toHaveAttribute(
    'aria-checked',
    'false'
  );
  await nav('about').click();
  await expect(tabs.getByRole('tab', { name: 'About', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await nav('analytics').click();
  await expect(tabs.getByRole('tab', { name: 'Activity', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await tabs.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(search).toHaveValue('VirusTotal');
  await settings
    .locator('[data-virus-total-settings]')
    .getByRole('button', { name: 'Edit' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'VirusTotal' });
  const key = dialog.getByLabel('VirusTotal API key', { exact: true });
  await expect(key).toBeVisible();
  await page.screenshot({
    path: info.outputPath('workspace-tabs-1440x900.png'),
    animations: 'disabled',
  });
  await key.fill('a'.repeat(64));
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('virusTotalApiKey')).virusTotalApiKey
      )
    )
    .toMatch(/^_enc_:/);
  await expect(dialog).toBeHidden();
  await settings
    .locator('[data-virus-total-settings]')
    .getByRole('button', { name: 'Edit' })
    .click();
  await dialog.getByRole('button', { name: 'Remove API key', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () => (await chrome.storage.local.get('virusTotalApiKey')).virusTotalApiKey
      )
    )
    .toBe('');
  await tabs.getByRole('tab', { name: 'Settings', exact: true }).click();
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await tabs.getByRole('button', { name: 'Close tab: Settings', exact: true }).click();
  await expect(tabs.getByRole('tab')).toHaveCount(3);
  await expect(settings).toHaveCount(0);
  await tabs.getByRole('tab').last().focus();
  await page.keyboard.press('Home');
  await expect(tabs.getByRole('tab').first()).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('[data-message-header]')).toBeVisible();
  await page.keyboard.press('End');
  await page.keyboard.press('Delete');
  await expect(tabs.getByRole('tab')).toHaveCount(2);
  // Closing a message while a utility is active must not revive that message.
  await tabs
    .getByRole('button', { name: /^Close tab:/ })
    .first()
    .click();
  await expect(tabs.getByRole('tab')).toHaveCount(1);
  await tabs.getByRole('button', { name: 'Close tab: About', exact: true }).click();
  await expect(page.locator('[data-message-header]')).toHaveCount(0);
});

test('brand and timestamp retain their own row while the lower star reveals on hover', async ({
  extensionPage: page,
}, info) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      emailPreviewMode: 'expanded',
      preferences: { emailPreviewStyle: 'expanded' },
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'reddit-hover',
          from: 'reply@redditmail.com',
          from_name: 'Reddit',
          subject: 'You got a reply to your post with a longer subject for the preview',
          body: 'Message preview body.',
          original_inbox: 'demo.user@example.com',
          received_at: Date.now(),
        },
      ],
    });
  });
  await page.reload();
  const row = page.locator('#email-button-reddit-hover');
  await expect(row).toBeVisible();
  await page.mouse.move(2, 2);
  const brand = row.locator('[data-mail-brand]');
  await expect(brand).toHaveText('Reddit');
  await expect(row.locator('.mail-subject-prefix')).toHaveCount(0);
  const before = await brand.boundingBox();
  await page.screenshot({
    path: info.outputPath('reddit-idle-360x600.png'),
    animations: 'disabled',
  });
  await row.hover();
  await expect(brand).toBeVisible();
  await expect(row.locator('.mail-subject')).toHaveCSS('text-align', 'justify');
  await expect(row.locator('[data-star-btn]')).toHaveCSS('opacity', '1');
  const [after, subject, star] = await Promise.all([
    brand.boundingBox(),
    row.locator('[data-mail-subject]').boundingBox(),
    row.locator('[data-star-btn]').boundingBox(),
  ]);
  if (!before || !after || !subject || !star) throw new Error('Expected visible row geometry');
  expect(after.width).toBeCloseTo(before.width, 0);
  expect(subject.y).toBeGreaterThanOrEqual(after.y + after.height);
  expect(star.y).toBeGreaterThanOrEqual(after.y + after.height);
  await page.screenshot({
    path: info.outputPath('reddit-hover-360x600.png'),
    animations: 'disabled',
  });
  await page.mouse.move(2, 2);
  await expect(brand).toBeVisible();
  const select = row.locator('button[aria-pressed]:not([data-star-btn])').first();
  await select.click();
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await select.click();
  await page.mouse.move(2, 2);
  await expect(row.locator('[data-star-btn]')).toHaveCSS('opacity', '0');
});

test('attachment checks stay absent while disabled and show an explicit hash action when enabled', async ({
  extensionPage: page,
}, info) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      virusTotalEnabled: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'vt-attachment',
          from: 'person@example.com',
          subject: 'A document',
          body: 'Attachment test.',
          original_inbox: 'demo.user@example.com',
          received_at: Date.now(),
          attachments: [{ filename: 'invoice.pdf', mimeType: 'application/pdf' }],
        },
      ],
    });
  });
  await page.reload();
  await page.locator('#email-button-vt-attachment').click();
  await expect(page.locator('[data-message-header]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Check hash', exact: true })).toHaveCount(0);
  await page.evaluate(async () => {
    await chrome.storage.local.set({ virusTotalEnabled: true });
  });
  await expect(page.getByRole('button', { name: 'Check hash', exact: true })).toBeVisible();
  const before = await page.evaluate(
    async () => (await chrome.storage.local.get('virusTotalQuota')).virusTotalQuota
  );
  expect(before).toBeUndefined();
  await page.screenshot({
    path: info.outputPath('attachment-hash-action-360x600.png'),
    animations: 'disabled',
  });
});
