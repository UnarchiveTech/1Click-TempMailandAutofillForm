import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

type Reply = {
  success?: boolean;
  error?: string;
  inbox?: { id: string; address: string };
  messages?: { subject: string; from_name: string; otp?: string }[];
};

test('Mailsac needs the saved key, then receives mail and its code', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  test.skip(process.env.E2E_LIVE_NETWORK === '1', 'uses the offline replies');
  test.skip(
    info.project.metadata.preview === true,
    'the preview has no background to call providers'
  );
  await dismissFirstRunTour(page);
  const send = (message: Record<string, unknown>) =>
    page.evaluate((m) => chrome.runtime.sendMessage(m), message) as Promise<Reply>;
  const create = () => send({ type: 'createAddress', provider: 'mailsac', emailUser: 'e2e.name' });

  const refused = await create();
  expect(refused.success).toBe(false);
  expect(refused.error).toBe('errors.providerKeyRequired');

  await page.evaluate(() => chrome.storage.local.set({ selectedProvider: 'mailsac' }));
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailProvider'));
  const card = page.locator('[data-provider-key]');
  await card.getByLabel('Your API key', { exact: true }).fill('k_e2e-secret');
  await card.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(card).toContainText('API key stored encrypted.');
  const stored = await page.evaluate(() => chrome.storage.local.get('providerKeys'));
  expect(JSON.stringify(stored)).not.toContain('k_e2e-secret');

  const made = await create();
  expect(made.inbox?.address).toBe('e2e.name@mailsac.com');
  const mail = await send({ type: 'checkEmails', addressId: made.inbox?.id });
  expect(mail.success).toBe(true);
  expect(mail.messages).toMatchObject([
    { subject: 'Your verification code', from_name: 'Example Shop', otp: '482913' },
  ]);
});
