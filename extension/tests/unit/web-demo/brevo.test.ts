import { expect, test } from 'bun:test';
import { sendVerificationEmail } from '../../../../demo/server/brevo.js';

const config = { apiKey: 'test-only-key', senderEmail: 'sender@example.test', senderName: 'Test' };

test('sends a transactional verification message through Brevo', async () => {
  let request: Request | undefined;
  const send = async (input: string | URL | Request, init?: RequestInit) => {
    request = new Request(input, init);
    return new Response('{}', { status: 201 });
  };
  const link = new URL('https://demo.example.test/temp-mail/confirm.html#test');
  await sendVerificationEmail(config, 'inbox@example.test', '123456', send, link);
  expect(request?.url).toBe('https://api.brevo.com/v3/smtp/email');
  expect(request?.headers.get('api-key')).toBe('test-only-key');
  expect(await request?.json()).toMatchObject({
    sender: { name: 'Test', email: 'sender@example.test' },
    to: [{ email: 'inbox@example.test' }],
    subject: 'Your demo verification code: 123456',
    textContent: expect.stringContaining(`123456.\n\nConfirm your email: ${link.href}`),
  });
});

test('fails closed on delivery errors and invalid codes', async () => {
  const fail = async () => new Response('private provider detail', { status: 500 });
  await expect(sendVerificationEmail(config, 'inbox@example.test', '123456', fail)).rejects.toThrow(
    'email-delivery-failed'
  );
  await expect(
    sendVerificationEmail(config, 'inbox@example.test', '<script>', fail)
  ).rejects.toThrow('invalid-email-configuration');
});
