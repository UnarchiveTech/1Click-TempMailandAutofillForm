/** Server-side transactional email transport. Never import this in browser bundles. */
import { senderAddress } from '@/utils/email/sender-address.js';

export interface BrevoEmailConfig {
  apiKey: string;
  senderEmail: string;
  senderName: string;
}

export const DEMO_SENDER = 'auth@demo.unarchive.tech';
export const VERIFICATION_SUBJECT_PREFIX = 'Your demo verification code: ';

export function isDemoVerificationSender(from: string) {
  const address = senderAddress(from);
  // Guerrilla Mail can report Brevo's envelope sender instead of the From header.
  return address === DEMO_SENDER || /^bounces-\d+-\d+@gw\.d\.sender-sib\.com$/.test(address);
}

export async function sendVerificationEmail(
  config: BrevoEmailConfig,
  recipient: string,
  code: string,
  send: (input: string | URL | Request, init?: RequestInit) => Promise<Response> = fetch,
  confirmationLink?: URL
): Promise<void> {
  if (!config.apiKey || !config.senderEmail || !config.senderName || !/^\d{6}$/.test(code)) {
    throw new Error('invalid-email-configuration');
  }
  const response = await send('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': config.apiKey,
    },
    body: JSON.stringify({
      sender: { name: config.senderName, email: config.senderEmail },
      to: [{ email: recipient }],
      // Temporary mail providers can deliver the subject and omit the body.
      subject: `${VERIFICATION_SUBJECT_PREFIX}${code}`,
      textContent: [
        `Your verification code is ${code}.`,
        ...(confirmationLink ? [`Confirm your email: ${confirmationLink.href}`] : []),
        'This verification expires in 10 minutes.',
      ].join('\n\n'),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('email-delivery-failed');
}
