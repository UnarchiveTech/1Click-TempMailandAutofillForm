import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

const iso = '\x1b$BF|K\\8l\x1b(B';
const japaneseRaw = `Subject: =?ISO-2022-JP?B?${btoa(iso)}?= SP\nContent-Type: text/plain; charset=ISO-2022-JP\nContent-Transfer-Encoding: 7bit\n\n${iso} SP`;
const flashTitle = 'Flash Sale! 36 CANS. £22.99. JUST 64P EACH.! 🤯☕';
const flashRaw = `Subject: =?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(flashTitle)))}?=\nContent-Type: text/html; charset=utf-8\n\n<p>Flash Sale! 36 CANS. £22.99. JUST 64P EACH.! 🤯☕</p><p>36 Coffee cans for only £22.99!</p>`;
const wormRaw =
  'Subject: The Worm With 100 Butts\nContent-Type: text/html; charset=utf-8\n\n<a href="https://example.com/story">The Worm With 100 Butts</a><p>A worm with 100 butts. The last page has a QR code.</p>';

const cases = [
  {
    id: 'japanese',
    raw: process.env.MAIL_SP_EML_FILE
      ? readFileSync(process.env.MAIL_SP_EML_FILE, 'utf8')
      : japaneseRaw,
    subject: '日本語 SP',
    needle: process.env.MAIL_SP_EML_FILE ? 'こんにちは' : '日本語 SP',
    titleNeedle: process.env.MAIL_SP_EML_FILE ? '世界的な経済' : '日本語 SP',
    otp: null,
  },
  {
    id: 'flash',
    raw: process.env.MAIL_FLASH_EML_FILE
      ? readFileSync(process.env.MAIL_FLASH_EML_FILE, 'utf8')
      : flashRaw,
    subject: flashTitle,
    needle: '36 Coffee cans',
    titleNeedle: '🤯☕',
    otp: '36CANS',
  },
  {
    id: 'worm',
    raw: process.env.MAIL_WORM_EML_FILE
      ? readFileSync(process.env.MAIL_WORM_EML_FILE, 'utf8')
      : wormRaw,
    subject: 'The Worm With 100 Butts',
    needle: '100 butts',
    titleNeedle: 'The Worm With 100 Butts',
    otp: '100butts',
  },
];

for (const item of cases) {
  test(`MIME rendering and clean detection: ${item.id}`, async ({ extensionPage: page }, info) => {
    await page.evaluate(async (mail) => {
      await chrome.storage.local.set({
        threadGrouping: false,
        stripsEdgeCollapsed: true,
        'storedEmailsByAddress_demo-inbox-1': [
          {
            ...mail,
            from: 'news@example.com',
            from_name: 'Example',
            raw_source: mail.raw,
            body: 'Damaged provider fallback',
            body_html: '',
            original_inbox: 'demo.user@example.com',
            received_at: Date.now(),
          },
        ],
      });
      const result = await chrome.runtime.sendMessage({
        type: 'rescanEmailsForDetection',
        includeArchived: true,
      });
      if (!result?.success) throw new Error('MIME regression rescan failed');
    }, item);
    await page.reload();
    const row = page.locator(`#email-button-${item.id}`);
    await expect(row).toContainText(item.titleNeedle);
    await expect(row.locator('[data-otp-uncertain], [id^="otp-badge-"]')).toHaveCount(0);
    // A real mail may have coupon buttons at the row centre. Open its subject,
    // leaving those independent copy actions available to the user.
    await row.locator('[data-mail-subject]').click();
    await expect(page.locator('.email-body')).toContainText(item.needle);
    await expect(page.locator('.email-body')).not.toContainText('\x1b$B');
    await expect(page.locator('[data-message-header]')).toContainText(item.titleNeedle);
    await page.screenshot({
      path: info.outputPath(`${item.id}-360x600.png`),
      animations: 'disabled',
    });
    if (item.id === 'japanese' || item.id === 'flash') {
      await page.getByRole('button', { name: 'Download', exact: true }).click();
      const download = page.waitForEvent('download');
      await page.getByRole('dialog').getByRole('button', { name: /^EML/ }).click();
      const filename = (await download).suggestedFilename();
      expect(filename).toContain(
        item.id === 'japanese' ? (process.env.MAIL_SP_EML_FILE ? '世界的' : '日本語') : '🤯☕'
      );
      expect(filename).toMatch(/\.eml$/);
      expect(filename).not.toMatch(/\[Example\]/);
    }
  });
}

test('mailbox sender branding is separate and preserves the original subject', async ({
  extensionPage: page,
}) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'brand-new',
          from: 'shop@flipkart.com',
          from_name: 'Flipkart',
          subject: 'You got discount of 50%',
          body_plain: 'Offer',
          received_at: Date.now(),
        },
        {
          id: 'brand-existing',
          from: 'shop@flipkart.com',
          from_name: 'Flipkart',
          subject: '[Flipkart] You got discount of 50%',
          body_plain: 'Offer',
          received_at: Date.now(),
        },
      ],
    });
  });
  await page.reload();
  for (const id of ['brand-new', 'brand-existing']) {
    const row = page.locator(`#email-button-${id}`);
    await expect(row.locator('[data-mail-brand]')).toHaveText('Flipkart');
    await expect(row.locator('[data-mail-subject]')).toHaveText(
      `${id === 'brand-existing' ? '[Flipkart] ' : ''}You got discount of 50%`
    );
  }
  await page.locator('#email-button-brand-new').click();
  await expect(page.locator('[data-message-header]')).toContainText('You got discount of 50%');
  await expect(page.locator('[data-message-header]')).not.toContainText('[Flipkart]');
});
