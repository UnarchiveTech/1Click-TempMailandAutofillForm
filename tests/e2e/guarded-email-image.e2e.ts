import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

test('permitted remote images load as data through the background without cookies or referrer', async ({
  extensionPage: page,
  context,
}, info) => {
  const source = 'https://api.guerrillamail.com/__e2e__/guarded-image.png';
  const requests: Array<Record<string, string>> = [];
  await context.addCookies([
    {
      name: 'private-mail-test',
      value: 'must-not-be-sent',
      domain: 'api.guerrillamail.com',
      path: '/',
      secure: true,
      sameSite: 'None',
    },
  ]);
  await context.route('https://dns.google/resolve?*', async (route) => {
    const type = new URL(route.request().url()).searchParams.get('type');
    await route.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ Answer: type === 'A' ? [{ type: 1, data: '8.8.8.8' }] : [] }),
    });
  });
  await context.route(source, async (route) => {
    requests.push(await route.request().allHeaders());
    await route.fulfill({
      contentType: 'image/png',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: readFileSync('public/icons/icon16.png'),
    });
  });
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async (url) => {
    await chrome.storage.local.set({
      showImages: true,
      htmlRenderingSettings: { guardRemoteImages: true },
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'guarded-image',
          from: 'sender@example.com',
          subject: 'Guarded image',
          body_html: `<p>Readable message</p><img width="40" height="40" alt="Guarded picture" src="${url}">`,
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  }, source);
  await page.reload();
  await page.locator('#email-button-guarded-image').click();
  const image = page.locator('[data-message-scroll] img[alt="Guarded picture"]');
  await expect(image).toHaveAttribute('src', /^data:image\/png;base64,/);
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBe(16);
  expect(requests.length).toBeGreaterThan(0);
  for (const headers of requests) {
    expect(headers['user-agent']).toBeTruthy();
    expect(headers.cookie).toBeUndefined();
    expect(headers.referer).toBeUndefined();
  }
  await expect(
    page.locator('[data-message-scroll]').getByText(/Some remote images or media were blocked/)
  ).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath('guarded-email-image-360x600.png'),
    animations: 'disabled',
  });
});
