import { readRuleScope } from './automation-rule-storage';
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('a label card creates a multi-term rule that can be run from the keyboard', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').click();
  const organize = page.getByRole('dialog', { name: 'Organize', exact: true });
  await organize.getByRole('tab', { name: /^Labels/ }).click();
  await organize.getByRole('button', { name: 'New label', exact: true }).click();
  await organize.getByPlaceholder('New label name').fill('Automation test');
  await organize.getByRole('button', { name: 'Save', exact: true }).click();
  const card = organize.getByRole('article').filter({ hasText: 'Automation test' });
  await card.getByRole('button', { name: 'Add rule', exact: true }).click();
  await organize
    .getByRole('textbox', { name: 'Match any term (comma-separated)' })
    .fill('GitHub, billing');
  await organize.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).toBeVisible();
  await organize.getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('[data-sidebar-destination="automation"]').click();
  const automation = page.getByRole('dialog', { name: 'Automation', exact: true });
  await automation.getByRole('tab', { name: /^Mailbox rules/ }).click();
  const row = automation
    .locator('[aria-keyshortcuts="Space R"]')
    .filter({ hasText: 'GitHub, billing' });
  await row.focus();
  await page.keyboard.press('r');
  await expect(
    automation.getByText('Your verification code · demo.user@example.com')
  ).toBeVisible();
  await automation.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Rule applied to stored mail' })
  ).toHaveCount(1);
  await expect
    .poll(() =>
      page.evaluate(async () => (await chrome.storage.local.get('emailLabels')).emailLabels)
    )
    .toMatchObject({ 'demo.user@example.com_demo-seed-1': ['Automation test'] });
});

for (const reviewAction of ['copy', 'share'] as const) {
  test(`an address rule saves an encrypted note, inherits its tag, and reviews ${reviewAction}`, async ({
    extensionPage: page,
    extensionId,
  }) => {
    const actionName = reviewAction === 'share' ? 'Share address' : 'Copy email address';
    const actionAttribute =
      reviewAction === 'share' ? 'data-shared-address' : 'data-copied-address';
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: ({ text }: ShareData) => {
          document.body.dataset.sharedAddress = text;
          document.body.dataset.shareActivation = String(navigator.userActivation.isActive);
          return Promise.resolve();
        },
      });
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          readText: async () => document.body.dataset.copiedAddress || '',
          writeText: async (text: string) => {
            document.body.dataset.copiedAddress = text;
          },
        },
      });
    });
    await dismissFirstRunTour(page);
    await page.setViewportSize({ width: 1200, height: 840 });
    await page.evaluate(async () => {
      await chrome.storage.local.set({
        mailboxTagCatalog: [{ tag: 'Scheduled work', color: '#123456', createdAt: Date.now() }],
      });
    });
    await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
    await page.locator('[data-sidebar-destination="organize"]').click();
    const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
    await dialog.getByRole('tab', { name: /^Tags/ }).click();
    await dialog.getByRole('button', { name: 'Add rule', exact: true }).click();
    await dialog
      .getByRole('textbox', { name: 'Match any term (comma-separated)' })
      .fill('alerts, demo.user');
    await dialog
      .getByRole('textbox', { name: 'Set inbox nickname', exact: true })
      .fill('Work inbox');
    await dialog
      .getByRole('textbox', { name: 'Inbox note', exact: true })
      .fill('Keep for receipts');
    await dialog.getByRole('combobox', { name: 'Action for review', exact: true }).click();
    await page.getByRole('option', { name: actionName, exact: true }).click();
    await dialog.getByRole('button', { name: 'Test rule', exact: true }).click();
    await expect(
      dialog.getByText(`${actionName} · Requires your approval`, { exact: true })
    ).toBeVisible();
    expect(await readRuleScope(page, 'addressTagRules')).toEqual([]);
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect
      .poll(() => readRuleScope(page, 'addressTagRules'))
      .toMatchObject([
        {
          tag: 'Scheduled work',
          color: '#123456',
          terms: 'alerts, demo.user',
          trigger: 'address.created',
          nickname: 'Work inbox',
          noteCipher: expect.stringMatching(/^_enc_:/),
          reviewAction,
        },
      ]);
    await expect
      .poll(() =>
        page.evaluate(async () => {
          const { addresses } = await chrome.storage.local.get('addresses');
          return addresses?.find(
            (address: { address: string }) => address.address === 'demo.user@example.com'
          )?.nickname;
        })
      )
      .toBe('Work inbox');
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
    await expect(
      page.getByRole('button', { name: 'Show emails labeled @Scheduled work' }).first()
    ).toBeVisible();
    await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
    await page.getByRole('button', { name: 'Inbox note', exact: true }).click();
    const note = page.getByRole('dialog', { name: 'Inbox note', exact: true });
    await expect(note.getByText('Keep for receipts')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(note).toBeHidden();
    await page.getByRole('button', { name: `Review: ${actionName}`, exact: true }).click();
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(page.locator('body')).not.toHaveAttribute(actionAttribute);
    await page
      .getByRole('dialog', { name: actionName, exact: true })
      .getByRole('button', { name: actionName, exact: true })
      .click();
    await expect(page.locator('body')).toHaveAttribute(actionAttribute, 'demo.user@example.com');
    if (reviewAction === 'share')
      await expect(page.locator('body')).toHaveAttribute('data-share-activation', 'true');
  });
}

test('a message starts a scoped rule with a detected type and an exception', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await expect(page.getByRole('button', { name: /^First contact / })).toBeVisible();
  await page.getByText('Your verification code', { exact: true }).click();
  await page.getByRole('button', { name: 'Create rule from this email' }).click();
  const editor = page.getByRole('dialog');
  await expect(editor.getByRole('textbox', { name: 'Match text' })).toHaveValue(
    'security@github.com'
  );
  await expect(editor.getByRole('textbox', { name: 'Recipients (optional)' })).toHaveValue(
    'demo.user@example.com'
  );
  await editor.getByRole('combobox', { name: 'Message type' }).click();
  await page.getByRole('option', { name: 'One-time code' }).click();
  await editor.getByRole('button', { name: 'Add exception' }).click();
  await editor.getByRole('combobox', { name: 'Comparison' }).click();
  await page.getByRole('option', { name: 'Regular expression', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Must not contain' }).fill('^Receipt\\b');
  await editor.getByRole('textbox', { name: 'Label (optional)' }).fill('GitHub verification');
  await editor.getByRole('checkbox', { name: 'Continue to lower rules' }).check();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'mailboxRules'))
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          contains: 'security@github.com',
          recipientAllowlist: ['demo.user@example.com'],
          messageType: 'otp',
          label: 'GitHub verification',
          continueMatching: true,
          conditions: [{ field: 'subject', operator: 'regex', text: '^Receipt\\b', exclude: true }],
        }),
      ])
    );
});

test('provider switching shows the target and changes the default only after review', async ({
  extensionPage: page,
  extensionId,
}) => {
  test.setTimeout(90_000);
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1200, height: 840 });
  const originalProvider = await page.evaluate(async () => {
    const { addresses } = await chrome.storage.local.get('addresses');
    await chrome.storage.local.set({
      selectedProvider: 'guerrilla',
      mailboxTagCatalog: [{ tag: 'Fallback', color: '#123456', createdAt: Date.now() }],
    });
    return addresses.find(
      (record: { address: string }) => record.address === 'demo.user@example.com'
    ).provider;
  });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-destination="organize"]').press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  await dialog.getByRole('tab', { name: /^Tags/ }).click();
  await dialog.getByRole('button', { name: 'Add rule', exact: true }).click();
  await dialog.getByRole('textbox', { name: 'Match any term (comma-separated)' }).fill('demo.user');
  await dialog.getByRole('combobox', { name: 'Action for review' }).click();
  await page.getByRole('option', { name: 'Switch default provider', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await dialog.getByRole('combobox', { name: 'Fallback provider' }).click();
  await page.getByRole('option', { name: 'Burner.kiwi', exact: true }).click();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'addressTagRules').then((rules) => rules[0]?.reviewProvider))
    .toBe('burner');
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=addresses'));
  await page.getByRole('button', { name: 'Review: Switch default provider' }).click();
  await expect(
    page.getByText('Use Burner.kiwi for new addresses?', { exact: false })
  ).toBeVisible();
  const selected = () =>
    page.evaluate(
      async () => (await chrome.storage.local.get('selectedProvider')).selectedProvider
    );
  expect(await selected()).toBe('guerrilla');
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect.poll(selected).toBe('burner');
  const addresses = await page.evaluate(
    async () => (await chrome.storage.local.get('addresses')).addresses
  );
  expect(addresses).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        address: 'demo.user@example.com',
        provider: originalProvider,
      }),
    ])
  );
});

test('a site-only identity override saves from the narrow popup', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('tab', { name: /^Site rules/ }).click();
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Domain pattern' }).fill('profile.example.com');
  await editor.getByText('Site identity overrides', { exact: true }).click();
  await editor.getByRole('textbox', { name: 'First Names', exact: true }).fill('Example');
  await editor.getByRole('textbox', { name: 'Active from (UTC)', exact: true }).fill('08:00');
  await editor.getByRole('textbox', { name: 'Active until (UTC)', exact: true }).fill('18:00');
  await editor.getByRole('combobox', { name: 'Run once per', exact: true }).click();
  await page.getByRole('option', { name: 'Once per site per UTC day', exact: true }).click();
  await editor.getByRole('textbox', { name: 'Website to test' }).fill('profile.example.com');
  await editor.getByRole('button', { name: 'Test rule', exact: true }).click();
  await expect(
    editor.getByRole('listitem').filter({ hasText: /Site identity overrides.*Example/ })
  ).toBeVisible();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'siteRules'))
    .toMatchObject([
      {
        domainPattern: 'profile.example.com',
        identityOverrides: { firstNames: 'Example' },
        executionTiming: {
          activeWindow: { from: '08:00', until: '18:00' },
          onceScope: 'target-day',
        },
      },
    ]);
});

test('gallery 34 saves a delayed workflow review for a matching wildcard site at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.evaluate(() =>
    chrome.storage.local.set({
      accountWorkspace_v1: {
        workflows: [
          {
            id: 'production-login',
            name: 'Production login',
            domain: 'console.aws.amazon.com',
            identityId: '',
            provider: '',
            steps: ['open_site'],
            updatedAt: 1,
          },
        ],
      },
    })
  );
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('tab', { name: /^Site rules/ }).click();
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Domain pattern' }).fill('*.aws.amazon.com');
  await editor.getByRole('combobox', { name: 'Queue a workflow for review' }).click();
  await page.getByRole('option', { name: 'Production login', exact: true }).click();
  await editor.getByRole('spinbutton', { name: 'Delay in minutes', exact: true }).fill('5');
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'siteRules'))
    .toMatchObject([
      {
        domainPattern: '*.aws.amazon.com',
        workflowId: 'production-login',
        executionTiming: { delayMinutes: 5 },
      },
    ]);
});

test('site preferences save without requiring an identity or provider', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('tab', { name: /^Site rules/ }).click();
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Domain pattern' }).fill('shop.example.com');
  await editor.getByRole('combobox', { name: 'Autofill blocklist' }).click();
  await page.getByRole('option', { name: 'Block the visited website' }).click();
  await editor.getByRole('combobox', { name: 'Site autofill' }).click();
  await page.getByRole('option', { name: 'Off', exact: true }).click();
  await editor.getByRole('combobox', { name: 'OTP autofill' }).click();
  await page.getByRole('option', { name: 'Disable for this site' }).click();
  await editor.getByRole('combobox', { name: 'Address reuse' }).click();
  await page.getByRole('option', { name: 'Prefer a new address' }).click();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'siteRules'))
    .toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          domainPattern: 'shop.example.com',
          enabled: true,
          identityId: null,
          providerId: null,
          otpAutofill: 'off',
          addressReuse: 'generate',
          autofill: 'off',
          blocklist: 'add',
        }),
      ])
    );
});

test('a site rule selects a playbook trigger and exposes its queued review at 360px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 680 });
  const host = 'shop.example.com';
  const workflowId = 'site-review-playbook';
  const revision = await page.evaluate(
    ({ host, workflowId }) => {
      const updatedAt = Date.now();
      return chrome.storage.local
        .set({
          accountWorkspace_v1: {
            version: 1,
            changes: [],
            notes: {},
            workflows: [
              {
                id: workflowId,
                domain: host,
                name: 'Review shop signup',
                identityId: '',
                provider: '',
                steps: ['open_site'],
                updatedAt,
              },
            ],
          },
        })
        .then(() => updatedAt);
    },
    { host, workflowId }
  );
  await page.goto(extensionUrl(extensionId, 'popup.html?view=automation'));
  await page.getByRole('tab', { name: /^Site rules/ }).click();
  await page.getByRole('button', { name: 'Add rule', exact: true }).click();
  const editor = page.getByRole('dialog');
  await editor.getByRole('textbox', { name: 'Domain pattern' }).fill(host);
  await editor.getByRole('combobox', { name: 'Queue a workflow for review' }).click();
  await page.getByRole('option', { name: 'Review shop signup' }).click();
  await editor.getByRole('combobox', { name: 'Trigger' }).click();
  await page.getByRole('option', { name: 'Website autofill completed' }).click();
  await editor.getByRole('combobox', { name: 'OTP autofill', exact: true }).click();
  await page.getByRole('option', { name: 'Disable OTP fill on checkout', exact: true }).click();
  await editor.getByRole('button', { name: 'Add rule', exact: true }).click();
  await expect
    .poll(() => readRuleScope(page, 'siteRules'))
    .toMatchObject([
      {
        domainPattern: host,
        workflowId,
        workflowTrigger: 'autofill.completed',
        otpAutofill: 'off-checkout',
      },
    ]);
  await expect(editor).toBeHidden();
  await page.evaluate(
    async ({ host, workflowId, revision }) => {
      const { automationRules_v1 } = await chrome.storage.local.get('automationRules_v1');
      const [rule] = automationRules_v1.siteRules;
      await chrome.storage.local.set({
        automationWorkflowReviews: [
          {
            id: 'site-review',
            workflowId,
            ruleId: rule.id,
            ruleUpdatedAt: rule.updatedAt,
            addressId: '',
            emailId: '',
            time: Date.now(),
            site: { host, workflowRevision: revision },
          },
        ],
      });
    },
    { host, workflowId, revision }
  );
  await expect(page.getByText('Review shop signup', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  await page.getByRole('button', { name: 'Review workflow', exact: true }).click();
  const run = page.getByRole('dialog', { name: 'Review shop signup', exact: true });
  await expect(run.locator('[aria-current="step"]')).toContainText('Open website');
});
