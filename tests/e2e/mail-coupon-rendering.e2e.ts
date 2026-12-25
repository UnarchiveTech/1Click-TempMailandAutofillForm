import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

// Optional private inputs are read locally, never copied into the repository.
const suppliedFiles: string[] = process.env.MAIL_REVIEW_EML_FILES
  ? JSON.parse(process.env.MAIL_REVIEW_EML_FILES)
  : [];
const cases = [
  {
    id: 'voucher',
    subject: "Reminder: Don't forget your $10 OFF voucher!",
    needle: 'WELCOME10',
    raw: 'Content-Type: multipart/alternative; boundary=voucher\n\n--voucher\nContent-Type: text/plain\n\nReminder\n--voucher\nContent-Type: text/html; charset=utf-8\n\n<table width="240"><tr><td>Redeem your voucher and enjoy savings! Voucher Code: WELCOME10. Promo code is applicable with $50 minimum spend. Promo code is non-stackable.</td></tr></table>\n--voucher--',
  },
  {
    id: 'berlin',
    subject: '70% Off Berlin Techno Bundle',
    needle: '€99.00',
    raw: 'DKIM-Signature: h=Content-Type: Content-Transfer-Encoding: Subject;\nContent-Transfer-Encoding: quoted-printable\nContent-Type: text/html; charset=utf-8\n\n<table width=3D"240"><tr><td>Don=E2=80=99t miss Berlin=E2=80=99s 70% offer. =E2=82=AC99.00. No code req=\nuired.</td></tr></table>',
  },
];

test('EML bodies decode before sanitizing and coupon prose never becomes a badge', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  test.setTimeout(60_000);
  const messages = cases.map((item, index) => ({
    ...item,
    raw: suppliedFiles[index] ? readFileSync(suppliedFiles[index], 'utf8') : item.raw,
  }));
  await page.evaluate(async (items) => {
    await chrome.storage.local.set({
      threadGrouping: false,
      showImages: false,
      locale: 'en',
      preferredLanguage: 'en',
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': items.map((item) => ({
        id: item.id,
        subject: item.subject,
        from: 'offers@example.com',
        body_html: '<p>Old provider fallback</p>',
        raw_source: item.raw,
        original_inbox: 'demo.user@example.com',
        received_at: Date.now(),
      })),
    });
    const result = await chrome.runtime.sendMessage({
      type: 'rescanEmailsForDetection',
      includeArchived: true,
    });
    if (!result?.success) throw new Error('Detection rescan failed');
  }, messages);
  await page.reload();
  for (const item of messages) {
    const message = page.locator(`#email-button-${item.id} [data-row-primary]`);
    await message.click();
    await expect(page.locator('.email-body')).toContainText(item.needle);
    await expect(page.locator('.email-body .email-table-scroll').first()).toBeVisible();
    const badges = page.locator('[data-message-header] [data-coupon-badge]');
    if (item.id === 'voucher') {
      await expect(badges).toHaveCount(1);
      await expect(badges).toContainText('WELCOME10');
    } else {
      await expect(badges).toHaveCount(0);
      await expect(page.locator('.email-body')).not.toContainText('=E2=82=AC');
    }
    await page.mouse.move(2, 2);
    await page.screenshot({
      path: info.outputPath(`${item.id}-360x600.png`),
      animations: 'disabled',
    });
    await page.setViewportSize({ width: 1000, height: 700 });
    await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
    await message.click();
    // Use the reader's real keyboard resize control so wide screenshots include
    // the message body rather than only the list and message header.
    await page.locator('[role="slider"][aria-orientation="vertical"]').press('Home');
    await expect(page.locator('.email-body')).toContainText(item.needle);
    await expect(page.locator('.email-body .email-table-scroll').first()).toBeVisible();
    await page.mouse.move(2, 2);
    await page.screenshot({
      path: info.outputPath(`${item.id}-app-1000x700.png`),
      animations: 'disabled',
    });
    await page.setViewportSize({ width: 360, height: 600 });
    await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  }
});

test('all coupons are available independently and fixed-width email layouts centre without centring text', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'coupons',
          subject: 'Your offers',
          from: 'shop@example.com',
          body_html:
            '<table width="240"><tr><td style="text-align:left">Coupon code: SAVE20. Voucher code: DEAL25.</td></tr></table>',
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
    await chrome.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true });
  });
  await page.reload();
  await page.locator('#email-button-coupons').click();
  await expect(page.locator('[data-message-header] [data-coupon-badge]')).toHaveCount(2);
  for (const width of [360, 1000]) {
    await page.setViewportSize({ width, height: 600 });
    if (width === 1000) {
      await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
      await page.locator('#email-button-coupons').click();
      await page.locator('[role="slider"][aria-orientation="vertical"]').press('Home');
    }
    await expect
      .poll(() =>
        page.locator('.email-body').evaluate((host) => {
          const table = host.shadowRoot?.querySelector('table');
          const parent = table?.parentElement;
          const cell = table?.querySelector('td');
          if (!table || !parent || !cell) return false;
          const a = table.getBoundingClientRect(),
            b = parent.getBoundingClientRect();
          return (
            Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) < 2 &&
            getComputedStyle(cell).textAlign === 'left'
          );
        })
      )
      .toBe(true);
    await page.screenshot({
      path: info.outputPath(`centred-coupons-${width}x600.png`),
      animations: 'disabled',
    });
  }
});
