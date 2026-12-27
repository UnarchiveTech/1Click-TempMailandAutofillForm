import { expect, test } from '@playwright/test';
import { siteBasePath } from '../../../scripts/lib/site-path';
import en from '../../src/locales/en.json' with { type: 'json' };

test('localhost signup and login use the mail API and verify on the server', async ({
  page,
  baseURL,
}) => {
  const origin = new URL(siteBasePath(), baseURL).origin;
  const temporaryAddress = 'temporary@example.test';
  const verificationCode = '654321';
  const challenge = '11111111-2222-4333-8444-555555555555';
  const confirmationUrl = `${origin}${siteBasePath()}confirm.html#${challenge}`;
  const modes: string[] = [];
  let confirmed = false;
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.context().route(`${origin}/api/demo-mail/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const action = url.pathname.split('/').pop();
    if (action === 'create') {
      await route.fulfill({
        json: {
          session: 'test-session',
          address: temporaryAddress,
          provider: 'guerrilla',
          expires: Date.now() + 60_000,
        },
      });
      return;
    }
    if (action === 'magic') {
      const accepted = request.postData() === challenge && !confirmed;
      if (accepted) confirmed = true;
      await route.fulfill({ status: accepted ? 200 : 400, json: {} });
      return;
    }
    expect(request.headers().authorization).toBe('Bearer test-session');
    if (action === 'signup' || action === 'login') {
      expect(request.postData()).toBeNull();
      modes.push(action);
      await route.fulfill({ status: 202, json: {} });
    } else if (action === 'verify') {
      await route.fulfill({
        status: request.postData() === verificationCode ? 200 : 400,
        json: {},
      });
    } else {
      await route.fulfill({
        json: {
          confirmed: confirmed ? 'signup' : null,
          messages: modes.length
            ? [
                {
                  id: String(modes.length),
                  from: 'auth@demo.unarchive.tech',
                  subject: 'Your demo verification code',
                  body_plain: `Your verification code is ${verificationCode}.`,
                  received_at: Date.now(),
                  magicLinks: [{ url: confirmationUrl, score: 100 }],
                  hasMagicLink: true,
                },
              ]
            : [],
        },
      });
    }
  });
  await page.goto(origin + siteBasePath());
  const sample = page.frameLocator('#sample');
  const extension = page.frameLocator('#extension');
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  await expect(extension.locator('#app nav, #app footer').first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: en.webDemo.minimize }).click();
  await sample.getByRole('button', { name: en.webDemo.fill, exact: true }).click();
  await expect(sample.locator('#email')).toHaveValue(temporaryAddress);
  await sample.locator('#signup button[type="submit"]').click();
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  await expect(
    extension.getByText('Your demo verification code', { exact: true }).first()
  ).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: en.webDemo.minimize }).click();
  const otp = sample.locator('#verification input');
  await otp.fill('123456');
  const rejected = page.waitForResponse(
    (response) => response.url().endsWith('/verify') && response.status() === 400
  );
  await sample.locator('#verification button[type="submit"]').click();
  await rejected;
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  await extension.getByText('Your demo verification code', { exact: true }).first().click();
  const popupPromise = page.context().waitForEvent('page');
  await extension.getByRole('button', { name: en.inbox.detailMagicLinkPill, exact: true }).click();
  const popup = await popupPromise;
  await popup.getByRole('button', { name: en.webDemo.verify }).click();
  await expect(popup.getByRole('status')).toHaveText(en.webDemo.verified);
  await popup.close();
  await page.getByRole('button', { name: en.webDemo.minimize }).click();
  await expect(sample.locator('#result')).toHaveText(en.webDemo.verified, { timeout: 15_000 });
  await sample.locator('#login-link').click();
  await sample.getByRole('button', { name: en.webDemo.fill, exact: true }).click();
  await expect(sample.locator('#email')).toHaveValue(temporaryAddress);
  await sample.locator('#signup button[type="submit"]').click();
  await otp.fill(verificationCode);
  await sample.locator('#verification button[type="submit"]').click();
  await expect(sample.locator('#result')).toHaveText(en.webDemo.signedIn);
  expect(modes).toEqual(['signup', 'login']);
  await Promise.all([
    page.waitForURL((url) => url.searchParams.has('session')),
    sample.getByRole('button', { name: en.webDemo.logout }).click(),
  ]);
  await expect(sample.locator('#email')).toHaveValue('');
});

test('unavailable mail API does not open a simulated inbox', async ({ page }) => {
  await page.route('**/api/demo-mail/create', (route) => route.fulfill({ status: 503 }));
  await page.goto(siteBasePath());
  await expect(page.locator('#status')).toHaveText(en.webDemo.failed);
  await expect(page.locator('#extension')).not.toHaveAttribute('src');
});

test('newsletter sends a verification email and confirms the subscription', async ({ page }) => {
  let sent = false;
  await page.route('**/api/demo-mail/**', async (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop();
    if (action === 'create')
      return route.fulfill({
        json: {
          session: 'session',
          provider: 'guerrilla',
          address: 'news@example.test',
          expires: Date.now() + 120_000,
        },
      });
    if (action === 'newsletter') {
      sent = true;
      return route.fulfill({ status: 202, json: {} });
    }
    if (action === 'verify')
      return route.fulfill({
        status: route.request().postData() === '654321' ? 200 : 400,
        json: {},
      });
    return route.fulfill({
      json: {
        messages: sent
          ? [
              {
                id: '1',
                from: 'auth@demo.unarchive.tech',
                subject: 'Your demo verification code: 654321',
                received_at: Date.now(),
                magicLinks: [{ url: new URL('confirm.html#test', page.url()).href, score: 100 }],
              },
            ]
          : [],
      },
    });
  });
  await page.goto(siteBasePath());
  const sample = page.frameLocator('#sample');
  await sample.getByRole('link', { name: en.webDemo.newsletter }).click();
  await sample.getByRole('button', { name: en.webDemo.fill, exact: true }).click();
  await expect(sample.locator('#email')).toHaveValue('news@example.test');
  await sample.locator('#signup button[type="submit"]').click();
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  await expect(
    page.frameLocator('#extension').getByText('Your demo verification code: 654321').first()
  ).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: en.webDemo.minimize }).click();
  await sample.getByRole('button', { name: en.webDemo.fillOtp, exact: true }).click();
  await expect(sample.locator('#verification input')).toHaveValue('654321');
  await sample.locator('#verification button[type="submit"]').click();
  await expect(sample.locator('#result')).toHaveText(en.webDemo.subscribed);
});

test('creates and polls multiple inboxes independently', async ({ page }) => {
  let allocations = 0;
  const polled: string[] = [];
  await page.route('**/api/demo-mail/**', async (route) => {
    const url = new URL(route.request().url());
    const action = url.pathname.split('/').pop();
    if (action === 'create') {
      allocations++;
      if (allocations === 2) {
        expect(url.searchParams.get('provider')).toBe('burner');
        expect(url.searchParams.get('instance')).toBe('raceco');
      }
      return route.fulfill({
        json: {
          session: `session-${allocations}`,
          provider: allocations === 2 ? 'burner' : 'guerrilla',
          address: `inbox${allocations}@example.test`,
          expires: Date.now() + 120_000,
        },
      });
    }
    const session = route.request().headers().authorization;
    if (action === 'poll') {
      polled.push(session);
      return route.fulfill({
        json: {
          messages:
            session === 'Bearer session-2'
              ? [
                  {
                    id: '1',
                    from: 'sender@example.test',
                    subject: 'Second inbox mail',
                    body_plain: 'Delivered',
                    received_at: Date.now(),
                  },
                ]
              : [],
        },
      });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto(siteBasePath());
  await page.getByRole('button', { name: en.webDemo.expand }).click();
  await expect(
    page.frameLocator('#extension').locator('#app nav, #app footer').first()
  ).toBeVisible({ timeout: 15_000 });
  const created = await page.evaluate(async () => {
    const host = (
      window as unknown as {
        demoHost: {
          request: (
            caller: Window | null,
            request: { method: string; args: unknown[] }
          ) => Promise<
            Record<string, { address: string; id: string } & Array<{ subject: string }>>
          >;
        };
      }
    ).demoHost;
    const caller = (document.querySelector('#extension') as HTMLIFrameElement).contentWindow;
    return host.request(caller, {
      method: 'runtime.sendMessage',
      args: [{ type: 'createAddress', provider: 'burner', instanceId: 'raceco' }],
    });
  });
  expect(created.success).toBe(true);
  expect(created.inbox.address).toBe('inbox2@example.test');
  await expect.poll(() => polled.includes('Bearer session-2'), { timeout: 20_000 }).toBe(true);
  await expect
    .poll(
      () =>
        page.evaluate(async (id) => {
          const host = (
            window as unknown as {
              demoHost: {
                request: (
                  caller: Window | null,
                  request: { method: string; args: unknown[] }
                ) => Promise<
                  Record<string, { address: string; id: string } & Array<{ subject: string }>>
                >;
              };
            }
          ).demoHost;
          const caller = (document.querySelector('#extension') as HTMLIFrameElement).contentWindow;
          const key = `storedEmailsByAddress_${id}`;
          return (await host.request(caller, { method: 'storage.local.get', args: [key] }))[
            key
          ]?.[0]?.subject;
        }, created.inbox.id),
      { timeout: 10_000 }
    )
    .toBe('Second inbox mail');
});
