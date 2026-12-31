/**
 * The message reader, coupons, the verification strip and the EML download in
 * both browsers. Ported from the mail-coupon-rendering and
 * reader-actions-and-verification Playwright specs, and the download check of
 * mail-unicode-quantity.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, open } from './launch';

const API = '(globalThis.browser ?? chrome)';
const KEY = 'storedEmailsByAddress_demo-inbox-1';
const HEADER = '[data-message-header]';
const BADGES = `${HEADER} [data-coupon-badge]`;
const DIVIDER = '[role="slider"][aria-orientation="vertical"]';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const until = async <T>(read: () => Promise<T>, done: (value: T) => boolean, ms = 10_000) => {
  const deadline = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < deadline) {
    await Bun.sleep(100);
    value = await read();
  }
  return value;
};
const row = (id: string) => `#email-button-${id} [data-row-primary]`;
const rescan = async (page: TestExtensionPage) => {
  const result = await page.evaluate<{ success: boolean }>(
    `${API}.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true })`
  );
  expect(result.success).toBe(true);
  await page.reload();
  // Firefox can take several seconds to draw the list again.
  await page.expect({ css: '[id^="email-button-"]', nth: 0 }, { timeoutMs: 15_000 }).toBeVisible();
};
const pressFocused = async (page: TestExtensionPage, selector: string, key: string) => {
  await page.expect(selector).toBeVisible();
  await page.evaluate((css: string) => document.querySelector<HTMLElement>(css)?.focus(), selector);
  await page.keyboard.press(key);
};
/** The message body is drawn in a shadow root, which text assertions do not read. */
const bodyText = (page: TestExtensionPage) =>
  page.evaluate<string>(`(() => {
    const read = (node) => [node.shadowRoot, ...node.childNodes].filter(Boolean)
      .map((child) => child.nodeType === 3 ? child.textContent
        : child.nodeName === 'STYLE' ? '' : read(child)).join('');
    const body = document.querySelector('.email-body');
    return body ? read(body) : '';
  })()`);
const inBody = (page: TestExtensionPage, selector: string) =>
  page.evaluate<number>(
    (css: string) =>
      document.querySelector('.email-body')?.shadowRoot?.querySelectorAll(css).length ?? 0,
    selector
  );
/** Opens the message in the full page, with the reader as tall as it goes. */
const openWide = async (page: TestExtensionPage, id: string, height: number) => {
  await page.setViewportSize(1000, height);
  await page.goto(page.url.replace(/(popup|app)\.html.*$/, 'app.html?view=mailbox'));
  await page.click(row(id));
  await pressFocused(page, DIVIDER, 'Home');
};

const offers = [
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

for (const item of offers) {
  test(`${BROWSER}: EML bodies decode and coupon prose is no badge: ${item.id}`, async () => {
    const page = await open(ext, 'popup.html', {
      settings: {
        threadGrouping: false,
        showImages: false,
        locale: 'en',
        preferredLanguage: 'en',
        stripsEdgeCollapsed: true,
        [KEY]: [
          {
            id: item.id,
            subject: item.subject,
            from: 'offers@example.com',
            body_html: '<p>Old provider fallback</p>',
            raw_source: item.raw,
            original_inbox: 'demo.user@example.com',
            received_at: Date.now(),
          },
        ],
      },
    });
    await rescan(page);
    const check = async () => {
      const text = await until(
        () => bodyText(page),
        (value) => value.includes(item.needle)
      );
      expect(text).toContain(item.needle);
      expect(text).not.toContain('=E2=82=AC');
      expect(await inBody(page, '.email-table-scroll')).toBeGreaterThan(0);
      if (item.id === 'voucher') {
        await page.expect(BADGES).toHaveCount(1);
        await page.expect(BADGES).toContainText('WELCOME10');
      } else await page.expect(BADGES).toHaveCount(0);
    };
    await page.click(row(item.id));
    await check();
    await openWide(page, item.id, 700);
    await check();
    await page.close();
  });
}

test(`${BROWSER}: every coupon is offered and a fixed-width email is centred, not its text`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      [KEY]: [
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
    },
  });
  await rescan(page);
  const centred = () =>
    page.evaluate<boolean>(`(() => {
      const table = document.querySelector('.email-body')?.shadowRoot?.querySelector('table');
      const parent = table?.parentElement;
      const cell = table?.querySelector('td');
      if (!table || !parent || !cell) return false;
      const a = table.getBoundingClientRect(), b = parent.getBoundingClientRect();
      return Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2) < 2 &&
        getComputedStyle(cell).textAlign === 'left';
    })()`);
  await page.click(row('coupons'));
  await page.expect(BADGES).toHaveCount(2);
  expect(await until(centred, Boolean)).toBe(true);
  await openWide(page, 'coupons', 600);
  expect(await until(centred, Boolean)).toBe(true);
  await page.close();
});

test(`${BROWSER}: reader actions are unique, previews are plain and sender totals omit zero`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      threadGrouping: false,
      stripsEdgeCollapsed: true,
      [KEY]: [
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
    },
  });
  await rescan(page);
  const listed = '#email-button-news';
  await page.expect(listed).toContainText("Don't miss €99");
  await page.expect(listed).toContainText('Clean & readable');
  await page.expect(listed).not.toContainText('<p>');
  await page.expect(`${listed} .message-newsletter-badge`).toHaveText('Newsletter');
  await page.click(row('news'));
  await page.expect(`${HEADER} .message-newsletter-badge`).toHaveText('Newsletter');
  await page.expect('#verification-strip-detail').toHaveCount(0);
  await page
    .expect({
      role: 'button',
      name: /Links in this email|Media links/i,
      within: '[data-message-scroll]',
    })
    .toHaveCount(0);
  const sender = `${HEADER} [data-sender-address]`;
  await page.expect(sender).toHaveAttribute('title', '1 in this email address');
  await page.evaluate((css: string) => {
    document.querySelector(css)?.parentElement?.focus();
  }, sender);
  await page.keyboard.press('Enter');
  await page
    .expect({
      css: 'p[aria-hidden="true"]',
      hasText: 'Sender email: newsletter@example.com copied',
    })
    .toBeVisible();
  const { addresses, emailStorageAddressIndex } = (await ext.storage.get([
    'addresses',
    'emailStorageAddressIndex',
  ])) as { addresses: object[]; emailStorageAddressIndex: Record<string, string> };
  await ext.storage.set({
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
  await page.reload();
  await page.click(row('news'));
  await page.expect(sender).toHaveAttribute('title', '1 in this mailbox · 3 in other mailboxes');
  await page.close();
});

test(`${BROWSER}: the verification strip counts down, shows unknown expiry and opens history`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      threadGrouping: false,
      [KEY]: [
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
    },
  });
  const strip = '#verification-strip';
  await page.expect(`${strip} [data-verification-summary]`).toContainText('Digital Pat');
  await page.expect(`${strip} [data-verification-summary]`).toContainText('Expiry:');
  await page
    .expect(`${strip} [data-verification-recipient]`)
    .toContainText('demo.user@example.com');
  const status = () => page.text(`${strip} [data-verification-status]`);
  const before = await status();
  expect(await until(status, (value) => value !== before, 5000)).not.toBe(before);
  await pressFocused(page, `${strip} [aria-label="Next verification item"]`, 'Enter');
  await page.expect(strip).toContainText('Expiry: N/A');
  await pressFocused(page, `${strip} [aria-label="Verification history"]`, 'Enter');
  await page.expect(`${strip} [data-verification-history]`).toBeVisible();
  await page.close();
});

test(`${BROWSER}: styled HTML mail stays readable with images blocked, in popup and full page`, async () => {
  const raw =
    'Content-Type: text/html; charset=utf-8\n\n<style>@media(max-width:480px){.m-shell,.td{width:100%!important;min-width:100%!important}}</style><table width="100%"><tr><td><table width="600" class="m-shell"><tr><td class="td" style="width:600px;min-width:600px"><p style="font-size:18px">replied to your post</p></td></tr></table></td></tr></table>';
  const page = await open(ext, 'popup.html', {
    settings: {
      threadGrouping: false,
      showImages: false,
      stripsEdgeCollapsed: true,
      [KEY]: [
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
    },
  });
  const check = async () => {
    expect(
      await until(
        () => inBody(page, '.m-shell'),
        (count) => count > 0
      )
    ).toBeGreaterThan(0);
    expect(await bodyText(page)).not.toContain('Provider fallback');
    expect(await inBody(page, 'img')).toBe(0);
    expect(await inBody(page, 'style')).toBeGreaterThan(0);
  };
  await page.click(row('reddit'));
  await check();
  const width = await page.evaluate<number>(
    `document.querySelector('.email-body').shadowRoot.querySelector('.m-shell').getBoundingClientRect().width`
  );
  expect(width).toBeLessThanOrEqual(340);
  await openWide(page, 'reddit', 600);
  await check();
  await page.close();
});

const iso = '\x1b$BF|K\\8l\x1b(B';
const japaneseRaw = `Subject: =?ISO-2022-JP?B?${btoa(iso)}?= SP\nContent-Type: text/plain; charset=ISO-2022-JP\nContent-Transfer-Encoding: 7bit\n\n${iso} SP`;
const flashTitle = 'Flash Sale! 36 CANS. £22.99. JUST 64P EACH.! 🤯☕';
const flashRaw = `Subject: =?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(flashTitle)))}?=\nContent-Type: text/html; charset=utf-8\n\n<p>Flash Sale! 36 CANS. £22.99. JUST 64P EACH.! 🤯☕</p>`;

for (const item of [
  { id: 'japanese', raw: japaneseRaw, subject: '日本語 SP', inName: '日本語' },
  { id: 'flash', raw: flashRaw, subject: flashTitle, inName: '🤯☕' },
]) {
  test(`${BROWSER}: the EML download keeps the subject's characters: ${item.id}`, async () => {
    const page = await open(ext, 'popup.html', {
      settings: {
        threadGrouping: false,
        stripsEdgeCollapsed: true,
        [KEY]: [
          {
            id: item.id,
            subject: item.subject,
            from: 'news@example.com',
            from_name: 'Example',
            raw_source: item.raw,
            body_html: '',
            original_inbox: 'demo.user@example.com',
            received_at: Date.now(),
          },
        ],
      },
    });
    await rescan(page);
    await page.click(row(item.id));
    await page.click('#button-download');
    const file = await ext.waitForDownload(() =>
      page.click({ role: 'button', hasText: /^\s*EML/, within: { role: 'dialog' } }, { real: true })
    );
    expect(file.name).toContain(item.inName);
    expect(file.name).toMatch(/\.eml$/);
    expect(file.name).not.toContain('[Example]');
    expect(file.size).toBeGreaterThan(0);
    await page.close();
  });
}
