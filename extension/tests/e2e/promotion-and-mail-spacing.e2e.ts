import { readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

test('Japanese subject and MIME body render without introducing leading subject spaces', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const raw = process.env.MAIL_LISTING_EML_FILE
    ? readFileSync(process.env.MAIL_LISTING_EML_FILE, 'utf8')
    : 'Content-Type: text/html; charset=utf-8\r\n\r\n<p>新着物件情報</p>';
  await page.evaluate(async (rawSource) => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'listing',
          from: 'updates@example.com',
          subject: '  【新着30件】ノムコムから新着物件情報をお届けします2026/10/18　',
          raw_source: rawSource,
          received_at: Date.now(),
          original_inbox: 'demo.user@example.com',
        },
      ],
    });
  }, raw);
  await page.reload();
  const row = page.locator('#email-button-listing');
  await expect(row).toBeVisible();
  expect(await row.locator('[data-mail-subject]').evaluate((el) => el.textContent)).toBe(
    '【新着30件】ノムコムから新着物件情報をお届けします2026/10/18'
  );
  await row.click();
  const subject = page.locator('[data-message-header] [role="button"]').first();
  expect(await subject.evaluate((el) => el.textContent)).toBe(
    '【新着30件】ノムコムから新着物件情報をお届けします2026/10/18'
  );
  await expect(page.locator('.email-body')).toBeVisible();
  await page.screenshot({
    path: info.outputPath('japanese-message-360x600.png'),
    animations: 'disabled',
  });
});

test('promotional coupons, Unicode prose, URLs and news senders survive a real rescan correctly', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const raw = process.env.MAIL_PROMOTION_EML_FILE
    ? readFileSync(process.env.MAIL_PROMOTION_EML_FILE, 'utf8')
    : undefined;
  await page.evaluate(async (rawSource) => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': [
        {
          id: 'offers',
          subject: '  Ends Today! BOGOF  ',
          raw_source: rawSource,
          body_html:
            '<p>Buy One Get One Free using code <b>FABFREE</b></p><p>60% OFF using code 60TREAT</p><p>Discount Code PUMPIT</p><p>Save 30% when buying a bundle; save 75%!</p>',
          otp: '60TREAT',
        },
        {
          id: 'elections',
          subject: ' Eleições 2026: ',
          body_html: '<p>Eleições 2026:</p>',
          otp: 'es2026',
        },
        { id: 'gratis', subject: '2+1 GRATIS!?', body_html: '<p>2+1 GRATIS!?</p>', otp: '1GRATIS' },
        {
          id: 'url',
          subject: 'Verify your account',
          body_html: '<a href="https://example.com/verify?code=123456">123456</a>',
          otp: '123456',
        },
        {
          id: 'news',
          subject: '  【新着30件】物件情報 2026/10/18　',
          body_html: '<p>Information</p>',
        },
      ].map((item, index) => ({
        ...item,
        from: 'news@example.com',
        original_inbox: 'demo.user@example.com',
        received_at: Date.now() - index * 1000,
      })),
    });
    await chrome.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true });
  }, raw);
  await page.reload();
  for (const id of ['offers', 'elections', 'gratis', 'url']) {
    const row = page.locator(`#email-button-${id}`);
    await expect(row).toBeVisible();
    await expect(row.locator('[data-otp-uncertain], [id^="otp-badge"]')).toHaveCount(0);
  }
  await expect(page.locator('.message-newsletter-badge')).toHaveCount(0);
  const offers = page.locator('#email-button-offers');
  await expect(offers.locator('[data-coupon-badge]')).toHaveCount(3);
  for (const code of ['FABFREE', '60TREAT', 'PUMPIT']) await expect(offers).toContainText(code);
  await expect(offers).toContainText('30–75%');
  await page.screenshot({
    path: info.outputPath('promotions-360x600.png'),
    animations: 'disabled',
  });
  await page.locator('#email-button-news').click();
  const title = page.locator('[data-message-header] [role="button"]').first();
  await expect(title).toHaveText('【新着30件】物件情報 2026/10/18');
});

test('mailbox and reader geometry retains one gutter and one toolbar clearance', async ({
  extensionPage: page,
}, info) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      'storedEmailsByAddress_demo-inbox-1': Array.from({ length: 10 }, (_, index) => ({
        id: `spacing-${index}`,
        from: 'updates@example.com',
        subject: `   Subject ${index}   `,
        body_html:
          '<p>Start of message</p>' +
          Array.from({ length: 30 }, (_, n) => `<p>Body line ${n}</p>`).join('') +
          '<p>End of message</p>',
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      })),
    });
  });
  await page.reload();
  await expect(page.locator('#email-button-spacing-0')).toBeVisible();
  const layout = await page.evaluate(() => {
    const selectors = [
      '.account-selector-container',
      '[data-tour="email-list-tabs"]',
      '[aria-label="Email list"]',
      '#email-button-spacing-0',
    ];
    return selectors.map((selector) => {
      const el = document.querySelector(selector);
      if (!el) return { selector };
      const box = el.getBoundingClientRect(),
        css = getComputedStyle(el);
      return {
        selector,
        x: box.x,
        y: box.y,
        width:
          selector === '[data-tour="email-list-tabs"]'
            ? el.parentElement?.getBoundingClientRect().width
            : box.width,
        height: box.height,
        padding: css.padding,
        paddingTop: css.paddingTop,
        paddingBottom: css.paddingBottom,
        margin: css.margin,
      };
    });
  });
  console.log('MAIL_SPACING', JSON.stringify(layout));
  const scrollbar = await page
    .getByRole('region', { name: 'Email list', exact: true })
    .evaluate((element) => {
      const node = element as HTMLElement;
      const css = getComputedStyle(node);
      return (
        node.offsetWidth -
        node.clientWidth -
        parseFloat(css.borderLeftWidth) -
        parseFloat(css.borderRightWidth)
      );
    });
  for (const [index, box] of layout.entries()) {
    // The native scrollbar keeps its inline-end space; it no longer adds a
    // second inset at the start or narrows the search/tabs on both sides.
    expect(box.x).toBe(8);
    expect(box.width).toBe(344 - (index === 3 ? scrollbar : 0));
  }
  expect(layout[1].paddingTop).toBe('4px');
  expect(layout[1].paddingBottom).toBe('4px');
  expect(layout[2].paddingTop).toBe('0px');
  expect(
    await page
      .locator('#email-button-spacing-0 [data-mail-subject]')
      .evaluate((el) => el.textContent)
  ).toBe('Subject 0');
  await page.screenshot({
    path: info.outputPath('mailbox-spacing-360x600.png'),
    animations: 'disabled',
  });
  await page.locator('#email-button-spacing-0').click();
  const scroll = page.locator('[data-message-scroll]');
  await expect(page.locator('.email-body')).toBeVisible();
  await scroll.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const readerGeometry = await scroll.evaluate((el) => ({
    scrollStart: el.getBoundingClientRect().top,
    bodyEnd: el.querySelector('.email-body')?.getBoundingClientRect().bottom,
    scrollEnd: el.getBoundingClientRect().bottom,
    headerEnd: el.parentElement?.parentElement
      ?.querySelector('[data-message-header]')
      ?.getBoundingClientRect().bottom,
    toolbarTop: el.parentElement?.querySelector('[data-action-tier="XS"]')?.getBoundingClientRect()
      .top,
  }));
  console.log('READER_SPACING', JSON.stringify(readerGeometry));
  expect(readerGeometry.scrollStart - (readerGeometry.headerEnd ?? 0)).toBeCloseTo(12);
  expect((readerGeometry.toolbarTop ?? 0) - readerGeometry.scrollEnd).toBeCloseTo(8);
  expect(readerGeometry.scrollEnd - (readerGeometry.bodyEnd ?? 0)).toBeLessThanOrEqual(16);
  await page.screenshot({
    path: info.outputPath('reader-end-360x600.png'),
    animations: 'disabled',
  });
});
