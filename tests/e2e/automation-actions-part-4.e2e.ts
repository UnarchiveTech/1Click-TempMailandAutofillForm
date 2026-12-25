import { readRuleScope } from './automation-rule-storage';
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('the Site rules list shows an action cap without hiding the saved privacy policy', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(async () => {
    const updatedAt = Date.now();
    await chrome.storage.local.set({
      automationRules_v1: {
        siteRules: [
          {
            id: 'limited-example',
            name: 'Limited',
            domainPattern: 'limited.example.com',
            enabled: true,
            identityId: 'sample',
            autofill: 'off',
            updatedAt,
          },
        ],
      },
      automationRuleControls: [
        ['site:limited-example', { revision: updatedAt, until: null, reason: 'budget' }],
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('tab', { name: /^Site rules/ }).click();
  await expect(page.getByText('limited.example.com', { exact: true })).toBeVisible();
  await expect(page.getByText('Stopped after reaching the automation action limit')).toBeVisible();
  await expect(page.getByText(/Site autofill Off/)).toBeVisible();
});

test('site action editor saves a nested host condition', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('tab', { name: /^Site rules/ }).click();
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Domain pattern' }).fill('example.com');
  await editor.getByRole('combobox', { name: 'OTP autofill' }).click();
  await page.getByRole('option', { name: 'Disable for this site' }).click();
  await editor.getByRole('checkbox', { name: 'Only if', exact: true }).check();
  const guards = editor.getByRole('group', { name: 'Action conditions', exact: true });
  await guards.getByRole('textbox', { name: 'Value', exact: true }).fill('example.com');
  await guards.getByRole('button', { name: 'Add condition group', exact: true }).click();
  await guards.getByRole('combobox', { name: 'Condition group', exact: true }).last().click();
  await page.getByRole('option', { name: 'Match none', exact: true }).click();
  await guards.getByRole('textbox', { name: 'Value', exact: true }).last().fill('pay.example.com');
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'siteRules').then((rules) => rules[0]))
    .toMatchObject({
      actionGuards: {
        otpAutofill: {
          if: {
            join: 'all',
            children: [
              { field: 'domain', text: 'example.com' },
              { join: 'none', children: [{ field: 'domain', text: 'pay.example.com' }] },
            ],
          },
        },
      },
    });
});

test('a backup restores nested address guards disabled and lets the user enable the rule', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.goto(extensionUrl(extensionId, 'app.html?openImportBackup=1'));
  const imported = page.getByRole('dialog', { name: 'Import backup', exact: true });
  const addressRule = {
    tag: 'Restored receipts',
    color: '#123456',
    terms: 'demo.user',
    pinned: true,
    actionGuards: {
      pinned: {
        if: { join: 'all', children: ['demo.user', { join: 'none', children: ['blocked@'] }] },
      },
    },
  };
  await imported.locator('input[type="file"]').setInputFiles({
    name: 'rules.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: '3.0',
        exportDate: new Date().toISOString(),
        data: { addressTagRules: [addressRule] },
      })
    ),
  });
  await expect(imported.getByText('Address rules', { exact: true })).toBeVisible();
  await imported.getByRole('button', { name: 'Continue', exact: true }).click();
  await imported.getByRole('button', { name: 'Import', exact: true }).click();
  const getRule = () => readRuleScope(page, 'addressTagRules').then((rules) => rules[0]);
  await expect.poll(getRule).toMatchObject({ ...addressRule, enabled: false });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').click();
  const editor = page.getByRole('dialog', { name: 'Organize', exact: true });
  await editor.getByRole('tab', { name: /^Tags/ }).click();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect(editor.getByRole('checkbox', { name: 'Enable address rule' })).not.toBeChecked();
  await editor.getByRole('combobox', { name: 'Action to condition' }).click();
  await page.getByRole('option', { name: 'Pin inbox', exact: true }).click();
  await expect(
    editor.getByRole('textbox', { name: 'Email address', exact: true }).last()
  ).toHaveValue('blocked@');
  await editor.getByRole('checkbox', { name: 'Enable address rule' }).check();
  await editor.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(getRule).toMatchObject({ ...addressRule, enabled: true });
});

test('gallery 41 stores the OTP-detected verification page and clipboard opt-in at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(() => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('combobox', { name: 'Trigger', exact: true }).click();
  await page.getByRole('option', { name: 'Verification code detected', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Match text' }).fill('verification');
  await editor
    .getByRole('textbox', { name: 'Open trusted verification URL' })
    .fill('https://shop.example.com/verify');
  await editor.getByRole('checkbox', { name: /copy.*(otp|code)/i }).check();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        trigger: 'otp.detected',
        openVerificationSite: 'https://shop.example.com/verify',
        autoCopyOtp: true,
      },
    ]);
});

test('gallery 52 sets an address creation backup threshold from the Organize dialog', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.evaluate(() =>
    chrome.storage.local.set({
      mailboxTagCatalog: [{ tag: 'Maintenance', color: '#123456', createdAt: Date.now() }],
    })
  );
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').click();
  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  await dialog.getByRole('tab', { name: /^Tags/ }).click();
  await dialog.getByRole('button', { name: 'Add rule', exact: true }).click();
  await dialog
    .getByRole('spinbutton', { name: 'Back up after this many matching address creations' })
    .fill('5');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'addressTagRules'))
    .toMatchObject([{ backupEvery: 5 }]);
  expect(
    await page.evaluate(
      async () =>
        (await chrome.storage.local.get('automationAddressBackups_v1')).automationAddressBackups_v1
    )
  ).toBeUndefined();
});

test('gallery 44 saves a recorded sender match window at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(() => chrome.storage.session.set({ automationActiveTab: 'mailbox' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('button', { name: 'Add condition group', exact: true }).click();
  await editor.getByRole('button', { name: 'Numeric condition', exact: true }).click();
  await editor.getByRole('button', { name: 'Remove', exact: true }).first().click();
  await editor.getByRole('combobox', { name: 'Numeric condition', exact: true }).click();
  await page
    .getByRole('option', { name: 'Messages from this sender in the selected window', exact: true })
    .click();
  await editor.getByRole('spinbutton', { name: 'Sender match window in minutes' }).fill('25');
  await editor.getByRole('checkbox', { name: 'Count recorded rule matches only' }).check();
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('Repeat sender');
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toMatchObject([
      {
        conditionTree: {
          children: [{ field: 'senderMessagesHour', windowMinutes: 25, recordedMatches: true }],
        },
      },
    ]);
});

test('gallery 56 toggles sender protection from message details at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.getByText('Your verification code', { exact: true }).first().click();
  const action = page.getByRole('button', { name: 'Not spam', exact: true });
  await expect(action).toHaveAttribute('aria-pressed', 'false');
  await action.click();
  await expect(action).toHaveAttribute('aria-pressed', 'true');
  await action.click();
  await expect(action).toHaveAttribute('aria-pressed', 'false');
});
