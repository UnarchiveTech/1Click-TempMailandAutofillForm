import { dismissFirstRunTour, expect, test } from './fixtures';

type Reply = {
  success?: boolean;
  inbox?: { id: string; address: string };
  messages?: { subject: string; from_name: string; otp?: string }[];
};

test('a Catchmail inbox receives mail and its code', async ({ extensionPage: page }, info) => {
  test.skip(process.env.E2E_LIVE_NETWORK === '1', 'uses the offline replies');
  test.skip(
    info.project.metadata.preview === true,
    'the preview has no background to call providers'
  );
  await dismissFirstRunTour(page);
  const send = (message: Record<string, unknown>) =>
    page.evaluate((m) => chrome.runtime.sendMessage(m), message) as Promise<Reply>;

  const made = await send({ type: 'createAddress', provider: 'catchmail', emailUser: 'e2e.name' });
  expect(made.inbox?.address).toBe('e2e.name@catchmail.io');

  const mail = await send({ type: 'checkEmails', addressId: made.inbox?.id });
  expect(mail.success).toBe(true);
  expect(mail.messages).toMatchObject([
    { subject: 'Your verification code', from_name: 'Example Shop', otp: '482913' },
  ]);
});
