import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import en from '../../src/locales/en.json' with { type: 'json' };
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

async function seedAccount(page: Page) {
  await dismissFirstRunTour(page);
  await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    await chrome.storage.local.set({
      preferredLanguage: 'en',
      addresses: [
        ...addresses,
        {
          ...addresses[0],
          id: 'replacement',
          address: 'replacement@example.com',
          expiresAt: 0,
          accountStatus: 'active',
        },
      ],
      emailStorageAddressIndex: {
        'demo-inbox-1': 'demo.user@example.com',
        replacement: 'replacement@example.com',
      },
      loginInfo: [
        {
          id: 'account-login',
          domain: 'shop.example',
          email: 'demo.user@example.com',
          addressId: 'demo-inbox-1',
          identityId: 'account-identity',
          signupStatus: 'submitted',
          emailVerificationStatus: 'pending',
          timestamp: Date.now(),
          password: '',
        },
      ],
      identities: [
        {
          id: 'account-identity',
          name: 'Account Test',
          firstNames: 'Account',
          lastNames: 'Test',
          useRandomPassword: true,
          isDefault: false,
          createdAt: Date.now(),
          preferredEmail: 'demo.user@example.com',
        },
      ],
      accountWorkspace_v1: { version: 1, changes: [], workflows: [], notes: {} },
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'receipt',
          from: 'billing@shop.example',
          subject: 'Your order receipt',
          received_at: Math.floor(Date.now() / 1000),
          body_plain: 'Grand total: $42.50\nOrder #: AB-123\nDelivery date: Friday',
          original_inbox: 'demo.user@example.com',
          attachments: [{ filename: 'receipt.pdf', mimeType: 'application/pdf' }],
        },
      ],
    });
  });
}
async function workspace(page: Page, extensionId: string) {
  await page.goto(extensionUrl(extensionId, 'popup.html?view=autofill'));
  await page.getByRole('tab', { name: /^Sites/ }).click();
  await page
    .locator('[data-sites-view]')
    .getByRole('button', { name: /shop\.example/ })
    .click();
  await page.getByRole('button', { name: en.accountWorkspace.title, exact: true }).click();
  const dialog = page.getByRole('dialog').filter({ has: page.locator('[data-account-workspace]') });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('account workflow resumes after reopening the extension surface', async ({
  extensionPage: page,
  extensionId,
}) => {
  await seedAccount(page);
  await page.evaluate(() =>
    chrome.storage.local.set({
      accountWorkspace_v1: {
        version: 1,
        changes: [],
        notes: {},
        workflows: [
          {
            id: 'resume-playbook',
            name: 'Resume after reload',
            domain: 'shop.example',
            identityId: 'account-identity',
            provider: '',
            steps: ['select_identity', 'confirm_change'],
            updatedAt: Date.now(),
          },
        ],
      },
    })
  );
  await page.setViewportSize({ width: 360, height: 640 });
  const url = extensionUrl(extensionId, 'popup.html?view=automation');
  await page.goto(url);
  await page.getByRole('button', { name: en.accountWorkspace.workflows, exact: true }).click();
  await page
    .locator('[data-account-workflows]')
    .getByRole('button', { name: en.accountWorkspace.run, exact: true })
    .click();
  const run = page.getByRole('dialog', { name: 'Resume after reload', exact: true });
  await run.getByRole('button', { name: en.accountWorkspace.selectIdentity, exact: true }).click();
  await expect(run.locator('[aria-current="step"]')).toContainText(
    en.accountWorkspace.confirmChangeStep
  );
  await page.goto(url);
  await page.getByRole('button', { name: en.accountWorkspace.workflows, exact: true }).click();
  await page
    .locator('[data-account-workflows]')
    .getByRole('button', { name: en.accountWorkspace.workflowResume, exact: true })
    .click();
  await expect(run.locator('[aria-current="step"]')).toContainText(
    en.accountWorkspace.confirmChangeStep
  );
  await expect(
    run.getByRole('button', { name: en.accountWorkspace.confirmChangeStep, exact: true })
  ).toBeDisabled();
});

test('account health, recovery and explicit email changes preserve the original until confirmation', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedAccount(page);
  const dialog = await workspace(page, extensionId);
  await expect(
    dialog.getByText(en.savedLoginInfo.emailVerificationPending, { exact: true })
  ).toBeVisible();
  await expect(dialog.getByText(en.accountWorkspace.recoveryHint)).toBeVisible();
  await dialog.getByRole('combobox', { name: en.nav.credentials, exact: true }).click();
  await page.getByRole('option', { name: 'demo.user@example.com', exact: true }).click();
  await dialog
    .getByRole('combobox', { name: en.accountWorkspace.replacement, exact: true })
    .click();
  await page.getByRole('option', { name: 'replacement@example.com', exact: true }).click();
  await dialog.getByRole('button', { name: en.accountWorkspace.prepareChange }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('accountWorkspace_v1')).accountWorkspace_v1.changes.length
      )
    )
    .toBe(1);
  expect(
    await page.evaluate(
      async () => (await chrome.storage.local.get('loginInfo')).loginInfo[0].email
    )
  ).toBe('demo.user@example.com');
  const confirm = dialog.getByRole('button', { name: en.common.confirm, exact: true });
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('checkbox', { name: en.accountWorkspace.attestChange }).check();
  await page.screenshot({
    path: info.outputPath('account-email-change.png'),
    animations: 'disabled',
  });
  await confirm.click();
  await page
    .getByRole('dialog')
    .filter({ hasText: en.accountWorkspace.confirmChange })
    .getByRole('button', { name: en.common.confirm, exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(async () => (await chrome.storage.local.get('loginInfo')).loginInfo[0].email)
    )
    .toBe('replacement@example.com');
  expect(
    await page.evaluate(
      async () => (await chrome.storage.local.get('loginInfo')).loginInfo[0].previousEmails
    )
  ).toEqual(['demo.user@example.com']);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-account-workspace]')).toHaveCount(0);
});

test('message facts support keyboard editing, persistent corrections and resetting to source evidence', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedAccount(page);
  const resourceRequests: string[] = [];
  await page.route('https://analysis-tracker.invalid/**', async (route) => {
    resourceRequests.push(route.request().url());
    await route.fulfill({ body: '' });
  });
  await page.evaluate(async () => {
    const key = 'storedEmailsByAddress_demo-inbox-1';
    const values = await chrome.storage.local.get(key);
    await chrome.storage.local.set({
      showImages: false,
      [key]: values[key].map((message: Record<string, unknown>) => ({
        ...message,
        body_plain: '',
        body_html: `<p>Grand total: $42.50</p><p>Order #: AB-123</p><p>Delivery date: Friday</p><img src="https://analysis-tracker.invalid/image"><p style='background:image-set("https://analysis-tracker.invalid/css" 1x)'>Details</p><table background="https://analysis-tracker.invalid/background"><tr><td>Receipt</td></tr></table>`,
      })),
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('#email-button-receipt [data-row-primary]').press('Enter');
  const facts = page.locator('[data-message-facts]');
  await expect(facts).toContainText('$42.50');
  await expect(facts).toContainText('AB-123');
  await facts.getByRole('button', { name: en.common.edit, exact: true }).press('Enter');
  const editor = page.getByRole('dialog', { name: en.accountWorkspace.facts, exact: true });
  await editor.getByLabel(en.accountWorkspace.total, { exact: true }).fill('$24.00');
  await editor.getByRole('button', { name: en.common.save, exact: true }).press('Enter');
  await info.attach('stored message corrections', {
    body: JSON.stringify(
      await page.evaluate(
        async () => (await chrome.storage.local.get('messageFacts_v1')).messageFacts_v1
      )
    ),
    contentType: 'application/json',
  });
  await expect(facts).toContainText('$24.00');
  await expect(facts).toContainText('Grand total: $42.50');
  await page.screenshot({ path: info.outputPath('message-facts.png'), animations: 'disabled' });
  await facts.getByRole('button', { name: en.common.edit, exact: true }).click();
  await editor.getByRole('button', { name: en.common.reset, exact: true }).click();
  await expect(facts).toContainText('Receipt total: $42.50');
  expect(resourceRequests).toEqual([]);
  expect(
    await page.evaluate(
      async () => (await chrome.storage.local.get('messageFacts_v1')).messageFacts_v1
    )
  ).toEqual({});
});

test('workflow editor is keyboard usable and runs only the explicitly selected step', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 420, height: 820 });
  await seedAccount(page);
  await page.goto(extensionUrl(extensionId, 'sidepanel.html?view=automation'));
  await page
    .getByRole('button', { name: en.accountWorkspace.workflows, exact: true })
    .press('Enter');
  const workflowsDialog = page.getByRole('dialog', {
    name: en.accountWorkspace.workflows,
    exact: true,
  });
  await expect(page.locator('[data-account-workflows]')).toBeVisible();
  await expect(
    workflowsDialog.getByRole('heading', { name: en.accountWorkspace.workflows, exact: true })
  ).toHaveCount(1);
  await page
    .locator('[data-account-workflows]')
    .getByRole('button', { name: en.common.add, exact: true })
    .press('Enter');
  const editor = page
    .getByRole('dialog', { name: en.accountWorkspace.workflows, exact: true })
    .last();
  await editor
    .getByLabel(en.savedLoginInfo.name, { exact: true })
    .fill('Select my account identity');
  await editor
    .getByRole('textbox', { name: en.savedLoginInfo.website, exact: true })
    .fill('https://shop.example/signup');
  await editor
    .getByRole('combobox', { name: en.savedLoginInfo.identity, exact: true })
    .press('Space');
  await expect(page.getByRole('option', { name: 'Account Test', exact: true })).toBeVisible();
  await editor
    .getByRole('combobox', { name: en.savedLoginInfo.identity, exact: true })
    .press('ArrowDown');
  await editor
    .getByRole('combobox', { name: en.savedLoginInfo.identity, exact: true })
    .press('Enter');
  await expect(
    editor.getByRole('combobox', { name: en.savedLoginInfo.identity, exact: true })
  ).toHaveText(/Account Test/);
  for (const label of [
    en.accountWorkspace.openSite,
    en.accountWorkspace.prepareInbox,
    en.accountWorkspace.reviewAutofill,
  ])
    await editor.getByRole('checkbox', { name: label, exact: true }).uncheck();
  await editor.getByRole('button', { name: en.common.save, exact: true }).press('Enter');
  await expect(page.locator('[data-account-workflows]')).toContainText(
    'Select my account identity'
  );
  expect(
    await page.evaluate(
      async () => (await chrome.storage.local.get('selectedIdentityId')).selectedIdentityId
    )
  ).not.toBe('account-identity');
  await page
    .locator('[data-account-workflows]')
    .getByRole('button', { name: en.accountWorkspace.run })
    .press('Enter');
  const run = page.getByRole('dialog', { name: 'Select my account identity', exact: true });
  await page.screenshot({ path: info.outputPath('account-workflow.png'), animations: 'disabled' });
  await run
    .getByRole('button', { name: en.accountWorkspace.selectIdentity, exact: true })
    .press('Enter');
  await expect(run.getByRole('status')).toHaveText(en.accountWorkspace.workflowDone);
  await run.getByRole('button', { name: en.common.done, exact: true }).press('Enter');
  await expect(run).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: en.commandPalette.title, exact: true });
  await palette.getByRole('searchbox').fill('Select my account identity');
  await expect(palette.getByRole('button', { name: /Select my account identity/ })).toBeVisible();
  await expect(palette.locator('[aria-live="polite"]')).toContainText('Select my account identity');
  await palette.getByRole('searchbox').press('Enter');
  await expect(
    page.getByRole('dialog', { name: 'Select my account identity', exact: true })
  ).toBeVisible();
  expect(
    await page.evaluate(
      async () => (await chrome.storage.local.get('selectedIdentityId')).selectedIdentityId
    )
  ).toBe('account-identity');
  expect(
    await page.evaluate(async () => (await chrome.storage.local.get('addresses')).addresses.length)
  ).toBe(2);
});

test('private notes and a portable encrypted account archive round-trip through the real UI', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await seedAccount(page);
  // Start narrow for the Autofill tab strip, then verify a wide dialog.
  await page.setViewportSize({ width: 420, height: 820 });
  let dialog = await workspace(page, extensionId);
  await expect(
    dialog.getByRole('heading', { name: en.accountWorkspace.notes, exact: true })
  ).toHaveCount(1);
  await dialog
    .getByLabel(en.accountWorkspace.notes, { exact: true })
    .fill('Keep my original receipt.');
  await dialog.getByRole('button', { name: en.common.save, exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('accountWorkspace_v1')).accountWorkspace_v1.notes[
            'shop.example'
          ] || ''
      )
    )
    .toMatch(/^_enc_:/);
  const password = 'This account archive password';
  await dialog.getByLabel(en.accountWorkspace.password, { exact: true }).fill(password);
  await dialog.getByLabel(en.accountWorkspace.confirmPassword, { exact: true }).fill(password);
  const downloadEvent = page.waitForEvent('download');
  await dialog.getByRole('button', { name: en.accountWorkspace.archive, exact: true }).click();
  const download = await downloadEvent;
  const filename = info.outputPath('account-archive.json');
  await download.saveAs(filename);
  const content = await readFile(filename, 'utf8');
  expect(content).not.toContain('Keep my original receipt.');
  expect(JSON.parse(content).kdf.algorithm).toBe('argon2id');
  await expect(dialog.locator('#account-note')).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-account-workspace]')).toHaveCount(0);
  await page.evaluate(async () =>
    chrome.storage.local.set({
      loginInfo: [],
      identities: [],
      siteProfiles: {},
      siteRules: [],
      accountWorkspace_v1: { version: 1, changes: [], workflows: [], notes: {} },
    })
  );
  await page
    .locator('[data-sites-view]')
    .getByRole('button', { name: en.accountWorkspace.openArchive, exact: true })
    .click();
  dialog = page.getByRole('dialog', { name: en.accountWorkspace.openArchive, exact: true });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole('heading', { name: en.accountWorkspace.openArchive, exact: true })
  ).toHaveCount(1);
  await dialog.locator('#account-archive-file').setInputFiles(filename);
  await dialog.getByLabel(en.accountWorkspace.password, { exact: true }).fill(password);
  await dialog.getByRole('button', { name: en.accountWorkspace.openArchive, exact: true }).click();
  await expect(dialog.locator('[data-account-archive-index]')).toContainText(
    'Keep my original receipt.'
  );
  await expect(dialog.locator('[data-account-archive-index]')).toContainText('Your order receipt');
  await page.screenshot({ path: info.outputPath('account-archive.png'), animations: 'disabled' });
});

test('address details and deletion confirmation show local dependencies without deleting on cancel', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await seedAccount(page);
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  const addressRow = page.locator('[data-address="demo.user@example.com"]');
  await expect(addressRow.locator('button button, button [role="button"]')).toHaveCount(0);
  await addressRow.locator('[data-row-primary]').press('Enter');
  await page.getByRole('button', { name: en.accountWorkspace.dependencies, exact: true }).click();
  const report = page.getByRole('dialog', { name: en.accountWorkspace.dependencies, exact: true });
  await expect(report.locator('[data-address-dependencies]')).toContainText('shop.example');
  await expect(report).toContainText('Account Test');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: en.addressView.deleteMailbox, exact: true }).click();
  const confirmation = page.getByRole('dialog');
  await expect(confirmation.locator('[data-address-dependencies]')).toContainText('shop.example');
  await page.screenshot({
    path: info.outputPath('address-dependencies.png'),
    animations: 'disabled',
  });
  await confirmation.getByRole('button', { name: en.common.cancel, exact: true }).click();
  expect(
    await page.evaluate(async () => (await chrome.storage.local.get('addresses')).addresses.length)
  ).toBe(2);
});
