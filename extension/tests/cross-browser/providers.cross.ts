/**
 * Each provider creates an inbox and reads mail from fixed replies, in both browsers.
 * Ported from the per-provider Playwright specs.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, open } from './launch';

type Reply = {
  success?: boolean;
  error?: string;
  inbox?: { id: string; address: string };
  messages?: { subject: string; from_name: string; otp?: string }[];
};

const MAIL = [{ subject: 'Your verification code', from_name: 'Example Shop', otp: '482913' }];

setDefaultTimeout(60_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const send = (page: TestExtensionPage, message: object) =>
  page.evaluate<Reply>(
    `(globalThis.browser ?? chrome).runtime.sendMessage(${JSON.stringify(message)})`
  );

async function receives(page: TestExtensionPage, create: object, address: string) {
  const made = await send(page, create);
  expect(made.inbox?.address).toBe(address);
  const mail = await send(page, { type: 'checkEmails', addressId: made.inbox?.id });
  expect(mail.success).toBe(true);
  expect(mail.messages).toMatchObject(MAIL);
}

for (const [name, provider, emailUser, address] of [
  ['Best Temp Mail', 'best-tempmail', undefined, 'e2e@best.example'],
  ['Catchmail', 'catchmail', 'e2e.name', 'e2e.name@catchmail.io'],
  ['DuckMail', 'duckmail', 'e2e.name', 'e2e.name@duck.example'],
  ['Maildrop', 'maildrop', 'e2e.name', 'e2e.name@maildrop.cc'],
] as const) {
  test(`${BROWSER}: a ${name} inbox receives mail and its code`, async () => {
    const page = await open(ext, 'popup.html');
    await receives(page, { type: 'createAddress', provider, emailUser }, address);
    await page.close();
  });
}

test(`${BROWSER}: Mailsac needs the saved key, then receives mail and its code`, async () => {
  const page = await open(ext, 'popup.html');
  const create = { type: 'createAddress', provider: 'mailsac', emailUser: 'e2e.name' };
  const refused = await send(page, create);
  expect(refused.success).toBe(false);
  expect(refused.error).toBe('errors.providerKeyRequired');

  await ext.storage.set({ selectedProvider: 'mailsac' });
  await page.goto('popup.html?view=mailProvider');
  const card = '[data-provider-key]';
  await page.fill({ label: 'Your API key', exact: true, within: card }, 'k_e2e-secret', {
    timeoutMs: 10_000,
  });
  await page.click({ role: 'button', name: 'Save', exact: true, within: card });
  await page.expect(card, { timeoutMs: 10_000 }).toContainText('API key stored encrypted.');
  const stored = await ext.storage.get(['providerKeys']);
  expect(JSON.stringify(stored)).not.toContain('k_e2e-secret');

  await receives(page, create, 'e2e.name@mailsac.com');
  await page.close();
});
