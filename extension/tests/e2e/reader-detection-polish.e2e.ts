import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('reader actions are unique, newsletter is sender-based, previews are plain, and sender totals omit zero', async ({
  extensionPage: page,
}, info) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'news',
          from: 'newsletter@example.com',
          subject: '&lt;b&gt;Don&#39;t miss &euro;99&lt;/b&gt;',
          body_plain: '<p>Clean &amp; readable</p>',
          body_html:
            '<p>Clean &amp; readable</p><a href="https://example.com/article">Article</a><img src="https://example.com/photo.png">',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
    await chrome.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true });
  });
  await page.reload();
  const row = page.locator('#email-button-news');
  await expect(row).toContainText("Don't miss €99");
  await expect(row).toContainText('Clean & readable');
  await expect(row).not.toContainText('<p>');
  await expect(row.locator('.message-newsletter-badge')).toHaveText('Newsletter');
  await row.click();
  const header = page.locator('[data-message-header]');
  await expect(header.locator('.message-newsletter-badge')).toHaveText('Newsletter');
  await expect(page.locator('#verification-strip-detail')).toHaveCount(0);
  await expect(
    page
      .locator('[data-message-scroll]')
      .getByRole('button', { name: /Links in this email|Media links/i })
  ).toHaveCount(0);
  const sender = header.locator('[data-sender-address]');
  await expect(sender).toHaveAttribute('title', '1 in this email address');
  const senderButton = sender.locator('..');
  await senderButton.press('Enter');
  await expect(
    page
      .locator('p[aria-hidden="true"]')
      .filter({ hasText: 'Sender email: newsletter@example.com copied' })
  ).toBeVisible();
  await page.evaluate(async () => {
    const { addresses, emailStorageAddressIndex } = await chrome.storage.local.get([
      'addresses',
      'emailStorageAddressIndex',
    ]);
    await chrome.storage.local.set({
      addresses: [
        ...addresses,
        { ...addresses[0], id: 'sender-count-other', address: 'other@example.com' },
      ],
      emailStorageAddressIndex: {
        ...emailStorageAddressIndex,
        'sender-count-other': 'other@example.com',
      },
      'storedEmailsByAddress_sender-count-other': [1, 2, 3].map((id) => ({
        id: String(id),
        from: 'newsletter@example.com',
        subject: 'Earlier newsletter',
        received_at: Date.now(),
        original_inbox: 'other@example.com',
      })),
    });
  });
  await page.reload();
  await page.locator('#email-button-news').click();
  await expect(page.locator('[data-sender-address]')).toHaveAttribute(
    'title',
    '1 in this mailbox · 3 in other mailboxes'
  );
  await page.screenshot({
    path: info.outputPath('reader-header-360x600.png'),
    animations: 'disabled',
  });
});

test('verification summary has two rows, brand evidence, countdown, unknown expiry and accessible history', async ({
  extensionPage: page,
}, info) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'known',
          from: 'verification@digitalpat.org',
          from_name: 'Digital Pat',
          subject: 'Verification',
          body_plain: 'Your verification code: 123456',
          otp: '123456',
          otpExpiresAt: Date.now() + 90_000,
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
        {
          id: 'unknown',
          from: 'no-reply@example.com',
          subject: 'Verification',
          body_plain: 'Your verification code: 654321',
          otp: '654321',
          received_at: Date.now() - 1000,
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  });
  await page.reload();
  const strip = page.locator('#verification-strip');
  await expect(strip.locator('[data-verification-summary]')).toContainText('Digital Pat');
  await expect(strip.locator('[data-verification-summary]')).toContainText('Expiry:');
  await expect(strip.locator('[data-verification-recipient]')).toContainText(
    'demo.user@example.com'
  );
  const before = await strip.locator('[data-verification-status]').textContent();
  await expect
    .poll(() => strip.locator('[data-verification-status]').textContent(), { timeout: 5000 })
    .not.toBe(before);
  await page.screenshot({
    path: info.outputPath('verification-two-rows-360x600.png'),
    animations: 'disabled',
  });
  await strip.getByRole('button', { name: 'Next verification item', exact: true }).press('Enter');
  await expect(strip).toContainText('Expiry: N/A');
  await strip.getByRole('button', { name: 'Verification history', exact: true }).press('Enter');
  await expect(strip.locator('[data-verification-history]')).toBeVisible();
});

test('Reddit HTML remains styled and readable with blocked images at popup and full-app widths', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  test.setTimeout(60_000);
  const raw = process.env.MAIL_REDDIT_EML_FILE
    ? readFileSync(process.env.MAIL_REDDIT_EML_FILE, 'utf8')
    : 'Content-Type: text/html; charset=utf-8\n\n<style>@media(max-width:480px){.m-shell,.td{width:100%!important;min-width:100%!important}}</style><table width="100%"><tr><td><table width="600" class="m-shell"><tr><td class="td" style="width:600px;min-width:600px"><p style="font-size:18px">replied to your post</p></td></tr></table></td></tr></table>';
  await page.evaluate(async (raw) => {
    await chrome.storage.local.set({
      threadGrouping: false,
      showImages: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'reddit',
          subject: 'Reddit reply',
          from: 'noreply@redditmail.com',
          from_name: 'Reddit',
          raw_source: raw,
          body_html: '<p>Provider fallback</p>',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  }, raw);
  for (const width of [360, 1000]) {
    await page.setViewportSize({ width, height: 600 });
    await page.goto(
      extensionUrl(extensionId, `${width === 360 ? 'popup' : 'app'}.html?view=mailbox`)
    );
    await page.locator('#email-button-reddit').click();
    if (width === 1000)
      await page.locator('[role="slider"][aria-orientation="vertical"]').press('Home');
    const body = page.locator('.email-body');
    await expect(body.locator('.m-shell')).toBeVisible();
    await expect(body).not.toContainText('Provider fallback');
    await expect(body.locator('img')).toHaveCount(0);
    await expect(body.locator('style')).not.toHaveCount(0);
    await page.mouse.move(2, 2);
    await page.screenshot({
      path: info.outputPath(`reddit-${width}x600.png`),
      animations: 'disabled',
    });
    if (width === 360)
      expect(
        await body.locator('.m-shell').evaluate((node) => node.getBoundingClientRect().width <= 340)
      ).toBe(true);
  }
});
