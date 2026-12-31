/** Ported from the Playwright spec promotion-and-mail-spacing. Screenshots are not ported. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { click, rescan, retry, run, start, WAIT } from './g3-kit';
import { BROWSER, open } from './launch';

setDefaultTimeout(120_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const KEY = 'storedEmailsByAddress_demo-inbox-1';
const mail = (items: object[]) => ({
  threadGrouping: false,
  stripsEdgeCollapsed: true,
  [KEY]: items,
});
const textContent = (selector: string) =>
  `document.querySelector(${JSON.stringify(selector)})?.textContent`;

test(`${BROWSER}: a Japanese subject and MIME body render without leading subject spaces`, async () => {
  const expected = '【新着30件】ノムコムから新着物件情報をお届けします2026/10/18';
  const page = await open(ext, 'popup.html', {
    settings: mail([
      {
        id: 'listing',
        from: 'updates@example.com',
        subject: `  ${expected}　`,
        raw_source: 'Content-Type: text/html; charset=utf-8\r\n\r\n<p>新着物件情報</p>',
        received_at: Date.now(),
        original_inbox: 'demo.user@example.com',
      },
    ]),
  });
  const row = '#email-button-listing';
  await page.expect(row, WAIT).toBeVisible();
  expect(await page.evaluate<string>(textContent(`${row} [data-mail-subject]`))).toBe(expected);
  await click(page, row);
  const subject = '[data-message-header] [role="button"]';
  await page.expect({ css: subject, nth: 'first' }, WAIT).toBeVisible();
  expect(await page.evaluate<string>(textContent(subject))).toBe(expected);
  await page.expect('.email-body', WAIT).toBeVisible();
  await page.close();
});

test(`${BROWSER}: coupons, Unicode prose, URLs and news senders survive a real rescan`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: mail(
      [
        {
          id: 'offers',
          subject: '  Ends Today! BOGOF  ',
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
      }))
    ),
  });
  await rescan(page);
  await page.reload();
  for (const id of ['offers', 'elections', 'gratis', 'url']) {
    const row = `#email-button-${id}`;
    await page.expect(row, WAIT).toBeVisible();
    await page
      .expect({ css: `${row} [data-otp-uncertain], ${row} [id^="otp-badge"]` })
      .toHaveCount(0);
  }
  await page.expect({ css: '.message-newsletter-badge' }).toHaveCount(0);
  const offers = '#email-button-offers';
  await page.expect({ css: `${offers} [data-coupon-badge]` }, WAIT).toHaveCount(3);
  for (const code of ['FABFREE', '60TREAT', 'PUMPIT', '30–75%']) {
    await page.expect(offers).toContainText(code);
  }
  await click(page, '#email-button-news');
  await page
    .expect({ css: '[data-message-header] [role="button"]', nth: 'first' }, WAIT)
    .toHaveText('【新着30件】物件情報 2026/10/18');
  await page.close();
});

test(`${BROWSER}: mailbox and reader keep one gutter and one toolbar clearance`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: mail(
      Array.from({ length: 10 }, (_, index) => ({
        id: `spacing-${index}`,
        from: 'updates@example.com',
        subject: `   Subject ${index}   `,
        body_html: `<p>Start of message</p>${Array.from({ length: 30 }, (_, n) => `<p>Body line ${n}</p>`).join('')}<p>End of message</p>`,
        received_at: Date.now() - index * 1000,
        original_inbox: 'demo.user@example.com',
      }))
    ),
  });
  await page.expect('#email-button-spacing-0', WAIT).toBeVisible();
  await retry(async () => {
    const { layout, scrollbar } = await run(page, () => {
      const layout = [
        '.account-selector-container',
        '[data-tour="email-list-tabs"]',
        '[aria-label="Email list"]',
        '#email-button-spacing-0',
      ].map((selector) => {
        const el = document.querySelector(selector) as HTMLElement;
        const box = el.getBoundingClientRect();
        const css = getComputedStyle(el);
        return {
          x: box.x,
          width: selector.includes('email-list-tabs')
            ? (el.parentElement as Element).getBoundingClientRect().width
            : box.width,
          paddingTop: css.paddingTop,
          paddingBottom: css.paddingBottom,
        };
      });
      const list = document.querySelector('[aria-label="Email list"]') as HTMLElement;
      const css = getComputedStyle(list);
      return {
        layout,
        scrollbar:
          list.offsetWidth -
          list.clientWidth -
          parseFloat(css.borderLeftWidth) -
          parseFloat(css.borderRightWidth),
      };
    });
    for (const [index, box] of layout.entries()) {
      expect(box.x).toBe(8);
      expect(box.width).toBe(344 - (index === 3 ? scrollbar : 0));
    }
    expect([layout[1].paddingTop, layout[1].paddingBottom]).toEqual(['4px', '4px']);
    expect(layout[2].paddingTop).toBe('0px');
  });
  expect(
    await page.evaluate<string>(textContent('#email-button-spacing-0 [data-mail-subject]'))
  ).toBe('Subject 0');
  await click(page, '#email-button-spacing-0');
  await page.expect('.email-body', WAIT).toBeVisible();
  await retry(async () => {
    const g = await run(page, () => {
      const el = document.querySelector('[data-message-scroll]') as HTMLElement;
      el.scrollTop = el.scrollHeight;
      const top = (node?: Element | null) => node?.getBoundingClientRect();
      return {
        scrollStart: el.getBoundingClientRect().top,
        scrollEnd: el.getBoundingClientRect().bottom,
        bodyEnd: top(el.querySelector('.email-body'))?.bottom ?? 0,
        headerEnd:
          top(el.parentElement?.parentElement?.querySelector('[data-message-header]'))?.bottom ?? 0,
        toolbarTop: top(el.parentElement?.querySelector('[data-action-tier="XS"]'))?.top ?? 0,
      };
    });
    expect(g.scrollStart - g.headerEnd).toBeCloseTo(12);
    expect(g.toolbarTop - g.scrollEnd).toBeCloseTo(8);
    expect(g.scrollEnd - g.bodyEnd).toBeLessThanOrEqual(16);
  });
  await page.close();
});
