import en from '../../src/locales/en.json' with { type: 'json' };
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('the message label dialog selects each catalog label only once', async ({
  extensionPage: page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(() =>
    chrome.storage.local.set({
      emailLabelCatalog: [{ name: 'Receipts', color: '#6750a4', icon: 'label' }],
    })
  );
  await page.reload();
  await page.locator('#email-button-demo-seed-1').click();
  await page.locator('.add-label-pill').click();
  const dialog = page.getByRole('dialog');
  const label = dialog.getByRole('button', { name: 'Receipts', exact: true });
  const input = dialog.getByPlaceholder(en.inbox.labelDialogPlaceholder);
  await label.click();
  await expect(input).toHaveValue('Receipts');
  await expect(label).toBeDisabled();
  await input.fill('receipts');
  await expect(label).toBeDisabled();
  await input.clear();
  await expect(label).toBeEnabled();
});

test('mailbox label right-click opens the shared editor in tabs and sidebar', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.evaluate(async () =>
    chrome.storage.local.set({
      emailLabels: { 'demo.user@example.com_demo-seed-1': ['Receipts'] },
      emailLabelCatalog: [{ name: 'Receipts', color: '#6750a4', icon: 'label' }],
    })
  );
  await page.setViewportSize({ width: 360, height: 600 });
  await page.reload();
  const chip = page.locator('#email-button-demo-seed-1').getByRole('button', {
    name: en.inbox.filterByLabel.replace('{label}', 'Receipts'),
  });
  await chip.press('Space');
  const clearFilter = page.getByRole('button', { name: en.inbox.clearLabelFilter, exact: true });
  await expect(clearFilter).toBeVisible();
  await clearFilter.press('Enter');
  await expect(clearFilter).toBeHidden();
  await page
    .locator('[data-tour="email-list-tabs"] button[data-drag-target="Receipts"]')
    .click({ button: 'right' });
  const dialog = page.getByRole('dialog', { name: en.labelManagement.rename });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('textbox', { name: en.labelManagement.rename }).fill('Bills');
  await dialog.getByRole('button', { name: en.common.save, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await page.evaluate(async () => chrome.storage.local.get('emailLabelCatalog')))
          .emailLabelCatalog
    )
    .toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Bills' })]));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => chrome.storage.local.set({ uiDensity: 'expanded' }));
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const submenu = page.locator('[data-sidebar-submenu="mailbox"]');
  await submenu.getByRole('button', { name: /Bills/ }).click({ button: 'right' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('textbox', { name: en.labelManagement.rename })).toHaveValue(
    'Bills'
  );
  await dialog.getByRole('button', { name: en.common.cancel, exact: true }).click();
});

test('mailbox selection offers both read actions and applies them to every selected message', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () =>
    chrome.storage.local.set({
      'storedEmailsByAddress_demo-inbox-1': ['first', 'second'].map((id) => ({
        id,
        from: 'sender@example.test',
        subject: id,
        body_plain: 'Fixture body',
        received_at: Date.now() - 120000,
        original_inbox: 'demo.user@example.com',
      })),
      readEmails: {},
    })
  );
  await page.reload();
  await expect(page.locator('[data-mail-unread-dot]')).toHaveCount(2);
  const strip = page.locator('[data-selection-strip]');
  await page.locator('#email-button-first').click({ button: 'right' });
  await page.locator('#email-button-second').click();
  await expect(
    strip.getByRole('button', { name: en.mailActions.markRead, exact: true })
  ).toBeVisible();
  await expect(
    strip.getByRole('button', { name: en.inbox.emailActions.markUnread, exact: true })
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath('mail-selection-read-actions.png'),
    animations: 'disabled',
  });
  await strip.getByRole('button', { name: en.mailActions.markRead, exact: true }).click();
  await expect(page.locator('[data-mail-unread-dot]')).toHaveCount(0);
  await expect(strip).toHaveCount(0);
  await page.locator('#email-button-first').click({ button: 'right' });
  await page.locator('#email-button-second').click();
  await strip.getByRole('button', { name: en.inbox.emailActions.markUnread, exact: true }).click();
  await expect(page.locator('[data-mail-unread-dot]')).toHaveCount(2);
});

test('each new message label can pick its own icon and Organize can change it', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.locator('#email-button-demo-seed-1').click({ button: 'right' });
  await page
    .locator('[data-selection-strip]')
    .getByRole('button', { name: en.inbox.emailActions.label, exact: true })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder(en.inbox.labelDialogPlaceholder).fill('Receipts, Travel');
  await dialog
    .getByRole('group', { name: 'Icon for Receipts', exact: true })
    .getByRole('button', { name: en.labelIcons.document, exact: true })
    .click();
  await dialog
    .getByRole('group', { name: 'Icon for Travel', exact: true })
    .getByRole('button', { name: en.labelIcons.ticket, exact: true })
    .click();
  await dialog.getByRole('button', { name: en.common.save, exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await page.evaluate(async () => chrome.storage.local.get('emailLabelCatalog')))
          .emailLabelCatalog
    )
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'Receipts', icon: 'description' }),
        expect.objectContaining({ name: 'Travel', icon: 'localActivity' }),
      ])
    );
  await page.goto(extensionUrl(extensionId, 'app.html?view=organize'));
  await page.getByRole('tab', { name: new RegExp(en.nav.labelManagement) }).click();
  const row = page.locator('article.label-card').filter({ hasText: 'Receipts' });
  await row.getByRole('button', { name: en.labelManagement.rename, exact: true }).click();
  const edit = page.getByRole('dialog');
  await edit.getByRole('button', { name: en.labelIcons.star, exact: true }).click();
  await page.screenshot({
    path: info.outputPath('label-icon-library.png'),
    animations: 'disabled',
  });
  await edit.getByRole('button', { name: en.common.save, exact: true }).click();
  await expect(edit).toHaveCount(0);
  await expect
    .poll(
      async () =>
        (await page.evaluate(async () => chrome.storage.local.get('emailLabelCatalog')))
          .emailLabelCatalog
    )
    .toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Receipts', icon: 'star' })]));
});
