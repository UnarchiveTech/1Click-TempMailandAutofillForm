/**
 * Ported from the Playwright specs message-code-badges, mailbox-performance,
 * personal-sender-and-favicon, multilingual-mail-evidence and
 * mail-unicode-quantity. The EML download and live favicon checks stay there.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { emailPollRevisions } from '../../src/utils/email/email-poll-delta';
import { readMailboxBags } from '../../src/utils/storage/mailbox-record-storage';
import { demoSeedStorage } from '../e2e/seed';
import { MULTILINGUAL_MAIL_CASES } from '../unit/fixtures/multilingual-mail-evidence';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

const API = '(globalThis.browser ?? chrome)';
const KEY = 'storedEmailsByAddress_demo-inbox-1';
const HEADER = '[data-message-header]';
const CODES = '[data-otp-uncertain], [id^="otp-badge-"]';

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const mail = (settings: object, path = 'popup.html', options = {}) =>
  open(ext, path, { settings: { threadGrouping: false, ...settings }, ...options });

/** Focuses a control, then presses Enter as the keyboard does. */
const pressEnter = async (page: TestExtensionPage, selector: string) => {
  await page.expect(selector).toBeVisible();
  await page.evaluate(`document.querySelector('${selector}').focus()`);
  await page.keyboard.press('Enter');
};

const rescan = async (page: TestExtensionPage) => {
  const result = await page.evaluate<{ success: boolean }>(
    `${API}.runtime.sendMessage({ type: 'rescanEmailsForDetection', includeArchived: true })`
  );
  expect(result.success).toBe(true);
  await page.reload();
};

test(`${BROWSER}: badges tell verification, uncertain codes, coupons and reminders apart`, async () => {
  const rows = [
    {
      id: 'supported',
      subject: 'Your verification code: 482901',
      body_plain: 'Your verification code: 482901',
      otp: '482901',
    },
    { id: 'uncertain', subject: 'Unlabelled message', body_plain: '654321', otp: '654321' },
    { id: 'coupon', subject: 'Special offer', body_plain: 'Coupon code: SAVE20', otp: 'SAVE20' },
    {
      id: 'reminder',
      subject: 'Appointment reminder',
      body_plain: '20th November 2026, 5 pm - 6 pm',
      otp: '2026',
    },
  ].map((row, index) => ({
    ...row,
    from: 'mail@example.com',
    received_at: Math.floor(Date.now() / 1000) - index,
    original_inbox: 'demo.user@example.com',
  }));
  const page = await open(ext, 'popup.html', {
    settings: { locale: 'en', preferredLanguage: 'en', [KEY]: rows },
  });
  const supported = '#email-item-supported';
  await page
    .expect(`${supported} #otp-badge-supported`, { timeoutMs: 10_000 })
    .toContainText('Code: 482901');
  await page.expect({ role: 'button', name: 'OTP: 482901', within: supported }).toHaveCount(1);
  await page.expect({ css: `${supported} [data-otp-uncertain]` }).toHaveCount(0);
  const uncertain = '#email-item-uncertain [data-otp-uncertain]';
  await page.expect(uncertain).toContainText('Code: 654321');
  await page.expect({ css: `${uncertain} svg` }).toHaveCount(1);
  await page.expect(uncertain).toHaveAttribute('aria-label', /Possible OTP/);
  const coupon = '#email-item-coupon [data-coupon-badge]';
  await page.expect(coupon).toContainText('Coupon: SAVE20');
  expect(
    await page.evaluate(
      `(({ width, height }) => [width, height])(getComputedStyle(document.querySelector('${coupon} svg')))`
    )
  ).toEqual(['14px', '14px']);
  await page.expect({ css: '#email-item-coupon [id^="otp-badge-"]' }).toHaveCount(0);
  const reminder = '#email-item-reminder';
  await page.expect(reminder).toContainText('Reminder');
  await page.expect({ css: `${reminder} [id^="otp-badge-"]` }).toHaveCount(0);
  const collapse = { role: 'button', name: 'Collapse strips', exact: true };
  if (await page.find(collapse)) await page.click(collapse);
  await page.expect('[data-strip-dock-content]').toBeHidden();

  const back = { role: 'button', name: 'Back', exact: true };
  await page.click('#email-button-coupon');
  await page.expect(`${HEADER} [data-coupon-badge]`).toContainText('Coupon: SAVE20');
  await page.click(back);
  await pressEnter(page, '#email-button-uncertain [data-row-primary]');
  await page.expect(`${HEADER} [data-otp-uncertain]`).toContainText('Code: 654321');
  await page.click(back);
  await pressEnter(page, '#email-button-reminder [data-row-primary]');
  await page.expect({ text: 'Reminder', exact: true, within: HEADER }).toBeVisible();
  await page.expect({ css: `${HEADER} [data-otp-uncertain]` }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: cold loading finds hidden full-text matches and ignores untrusted hints`, async () => {
  const now = Math.floor(Date.now() / 1000);
  const messages = Array.from({ length: 70 }, (_, i) => ({
    id: `hydrate-${i}`,
    received_at: now - i,
    from: 'notice@example.test',
    subject: `Complete message ${i}`,
    body_html: `<p>${'Complete ordinary text. '.repeat(100)}tail-needle-${i}</p>`,
    hasMagicLink: false,
    original_inbox: 'demo.user@example.com',
    displayEvidence: {
      version: 1,
      fingerprint: 'untrusted',
      body: 'Wrong cached body',
      subject: 'Wrong cached subject',
      senderName: 'Wrong sender',
      magicLinks: [],
    },
  }));
  const page = await open(ext, 'popup.html', {
    height: 640,
    legacyDemo: true,
    settings: {
      [KEY]: messages,
      emailStorageMetadata: {
        'demo-inbox-1': { messageCount: messages.length, unreadCount: messages.length },
      },
      favicon_error_cache: { 'example.test': { timestamp: Date.now(), resolutionVersion: 4 } },
    },
  });
  await page
    .expect('#email-button-hydrate-0', { timeoutMs: 10_000 })
    .toContainText('Complete message 0');
  const search = '#inbox-search-input';
  await page.click('[data-mailbox-open-search]');
  await page.fill(search, 'tail-needle-69');
  const rows = '.mailbox-action-row-compact[data-marquee-id]';
  const firstRow = { css: rows, nth: 'first' } as const;
  await page.expect({ css: rows }, { timeoutMs: 10_000 }).toHaveCount(1);
  await page.expect(firstRow).toContainText('Complete message 69');
  await page.expect(firstRow).not.toContainText('Wrong cached subject');
  await page.fill(search, '');
  await page.expect(search).toHaveValue('');
  await page.expect(firstRow).toContainText('Complete message 0');
  await page.expect({ css: rows }).toHaveCount(50);
  await page.click({
    role: 'button',
    name: 'Close',
    exact: true,
    within: '[data-search-actions]',
  });
  await page.expect({ css: rows }).toHaveCount(0);
  await page.expect('#email-button-hydrate-0').toBeVisible();
  expect(await page.count({ css: '[data-virtual-row-index]' })).toBeLessThanOrEqual(12);
  await page.evaluate(`void document.querySelector('[aria-label="Email list"]').scrollTo(0, 1e7)`);
  await page.expect('#email-button-hydrate-69').toBeVisible();
  await page.close();
});

test(`${BROWSER}: a poll sends only changed mail and keeps full replies`, async () => {
  const [seeded] = demoSeedStorage(true)[KEY] as { id: string }[];
  const messages = [seeded, { ...seeded, id: 'unchanged-neighbour', subject: 'Second message' }];
  const page = await open(ext, 'popup.html', { legacyDemo: true, settings: { [KEY]: messages } });
  const knownMessages = await emailPollRevisions(messages as never);
  type Reply = { success: boolean; messages: { id: string; body_html?: string }[] };
  const poll = (extra: object) =>
    page.evaluate<Reply>(
      `${API}.runtime.sendMessage(${JSON.stringify({ type: 'checkEmails', addressId: 'demo-inbox-1', ...extra })})`
    );
  expect(await poll({ knownMessages })).toEqual({ success: true, messages: [] });
  expect((await poll({})).messages).toHaveLength(messages.length);
  await ext.storage.set({
    [KEY]: [
      { ...seeded, subject: 'Updated subject 🌍', body_html: '<p>Updated complete message</p>' },
      messages[1],
    ],
  });
  const changed = await poll({ knownMessages });
  expect(changed.success).toBe(true);
  expect(changed.messages).toHaveLength(1);
  expect(changed.messages[0].id).toBe(seeded.id);
  expect(changed.messages[0].body_html).toBe('<p>Updated complete message</p>');
  await page.expect(`#email-button-${seeded.id}`).toContainText('Updated subject');
  await page.close();
});

test(`${BROWSER}: personal mailboxes show the person and brands show the brand`, async () => {
  const rows = [
    ['gmail-person', 'mary@gmail.com', 'Mary Smith', 'Mary Smith', 'Lunch tomorrow'],
    ['outlook-person', 'alex@outlook.com', 'Alex', 'Alex', 'Project update'],
    ['hotmail-person', 'sam@hotmail.com', undefined, 'sam@hotmail.com', 'Meeting notes'],
    ['brand', 'offers@flipkart.com', 'Flipkart', 'Flipkart', 'New arrivals'],
  ] as const;
  const page = await mail({
    stripsEdgeCollapsed: true,
    [KEY]: rows.map(([id, from, from_name, , subject], index) => ({
      id,
      from,
      from_name,
      subject,
      body: 'A message.',
      received_at: Date.now() - index * 1000,
      original_inbox: 'demo.user@example.com',
    })),
  });
  for (const [id, , , sender, subject] of rows) {
    await page
      .expect(`#email-button-${id} [data-mail-brand]`, { timeoutMs: 10_000 })
      .toHaveText(sender);
    await page.expect(`#email-button-${id} [data-mail-subject]`).toHaveText(subject);
  }
  await page.close();
});

type Detected = {
  id: string;
  otp: string | null;
  otpCandidate?: string | null;
  couponCodes: string[];
};

for (let offset = 0; offset < MULTILINGUAL_MAIL_CASES.length; offset += 4) {
  const cases = MULTILINGUAL_MAIL_CASES.slice(offset, offset + 4);
  test(`${BROWSER}: multilingual rescan and badges: ${cases.map((row) => row.lang).join(', ')}`, async () => {
    const messages = cases.flatMap((row) =>
      [
        { kind: 'real', body: `${row.verification}: 012345`, otp: '012345' },
        {
          kind: 'coupon',
          body: `<p>${row.coupon} ISLAND25</p><p>${row.coupon}: DEAL30</p>`,
          otp: 'ISLAND25',
        },
        { kind: 'absent', body: `${row.coupon}: ${row.absent}`, couponCode: 'NONE', otp: '123456' },
        { kind: 'duration', body: `${row.verification}: ${row.duration}`, otp: '24ore' },
        { kind: 'phone', body: `${row.verification}: ${row.phone}: 123456`, otp: '123456' },
        { kind: 'decimal', body: `${row.verification}: 1234.56`, otp: '1234' },
        { kind: 'email', body: `${row.verification}: 123456@example.com`, otp: '123456' },
        { kind: 'percent', body: `${row.verification}: 100％`, otp: '100' },
        {
          kind: 'authfooter',
          body: 'Use code 482901. Special discount 20% off.',
          otp: '482901',
          couponCode: '482901',
        },
        { kind: 'commerce', body: 'Use code SALE25 at checkout for 20% off.', otp: 'SALE25at' },
      ].map((item) => ({
        ...item,
        id: `${row.lang}-${item.kind}`,
        subject:
          item.kind === 'authfooter' ? row.verification : `mailcase-${row.lang}-${item.kind}`,
        body_html: item.body,
        from: 'no-reply@example.com',
        received_at: Date.now(),
        original_inbox: 'demo.user@example.com',
      }))
    );
    const page = await mail({ emailListPageSize: 50, stripsEdgeCollapsed: true, [KEY]: messages });
    await rescan(page);
    const bags = await readMailboxBags({ get: (keys) => ext.storage.get(keys) }, [KEY]);
    const stored = bags[KEY] as unknown as Detected[];
    const find = (id: string) => {
      const found = stored.find((message) => message.id === id);
      if (!found) throw new Error(`Missing fixture ${id}`);
      return found;
    };
    for (const { lang } of cases) {
      expect(find(`${lang}-real`)).toMatchObject({ otp: '012345', couponCodes: [] });
      expect(find(`${lang}-authfooter`)).toMatchObject({ otp: '482901', couponCodes: [] });
      expect(find(`${lang}-commerce`)).toMatchObject({
        otp: null,
        otpCandidate: null,
        couponCodes: ['SALE25'],
      });
      for (const kind of ['coupon', 'absent', 'duration', 'phone', 'decimal', 'email', 'percent']) {
        expect(find(`${lang}-${kind}`)).toMatchObject({
          otp: null,
          otpCandidate: null,
          couponCodes: kind === 'coupon' ? ['ISLAND25', 'DEAL30'] : [],
        });
      }
    }
    for (const { lang } of cases) {
      const coupon = `#email-button-${lang}-coupon`;
      await page.expect(coupon, { timeoutMs: 10_000 }).toBeVisible();
      await page.expect({ css: `${coupon} [data-coupon-badge]` }).toHaveCount(2);
      await page.expect({ css: CODES, within: coupon }).toHaveCount(0);
      await page.expect(`#otp-badge-${lang}-real`).toContainText('012345');
    }
    await page.close();
  });
}

/** The message body's text, including shadow roots: ExtKitJS text assertions read it as empty. */
const BODY_TEXT = `(() => {
  const read = (node) => [node.shadowRoot, ...node.childNodes].filter(Boolean)
    .map((child) => child.nodeType === 3 ? child.textContent
      : child.nodeName === 'STYLE' ? '' : read(child)).join('');
  const body = document.querySelector('.email-body');
  return body ? read(body) : '';
})()`;

const encoded = (text: string) =>
  `=?UTF-8?B?${btoa(String.fromCharCode(...new TextEncoder().encode(text)))}?=`;
const iso = '\x1b$BF|K\\8l\x1b(B';
const flashTitle = 'Flash Sale! 36 CANS. £22.99. JUST 64P EACH.! 🤯☕';
const MIME = [
  {
    id: 'japanese',
    raw: `Subject: =?ISO-2022-JP?B?${btoa(iso)}?= SP\nContent-Type: text/plain; charset=ISO-2022-JP\nContent-Transfer-Encoding: 7bit\n\n${iso} SP`,
    needle: '日本語 SP',
    title: '日本語 SP',
  },
  {
    id: 'flash',
    raw: `Subject: ${encoded(flashTitle)}\nContent-Type: text/html; charset=utf-8\n\n<p>Flash Sale! 36 CANS. £22.99. JUST 64P EACH.! 🤯☕</p><p>36 Coffee cans for only £22.99!</p>`,
    needle: '36 Coffee cans',
    title: '🤯☕',
  },
  {
    id: 'worm',
    raw: 'Subject: The Worm With 100 Butts\nContent-Type: text/html; charset=utf-8\n\n<a href="https://example.com/story">The Worm With 100 Butts</a><p>A worm with 100 butts. The last page has a QR code.</p>',
    needle: '100 butts',
    title: 'The Worm With 100 Butts',
  },
];

for (const item of MIME) {
  test(`${BROWSER}: MIME rendering and clean detection: ${item.id}`, async () => {
    const page = await mail({
      stripsEdgeCollapsed: true,
      [KEY]: [
        {
          id: item.id,
          from: 'news@example.com',
          from_name: 'Example',
          raw_source: item.raw,
          body: 'Damaged provider fallback',
          body_html: '',
          original_inbox: 'demo.user@example.com',
          received_at: Date.now(),
        },
      ],
    });
    await rescan(page);
    const row = `#email-button-${item.id}`;
    await page.expect(row, { timeoutMs: 10_000 }).toContainText(item.title);
    await page.expect({ css: CODES, within: row }).toHaveCount(0);
    await page.click(`${row} [data-mail-subject]`);
    const text = () => page.evaluate<string>(BODY_TEXT);
    const deadline = Date.now() + 10_000;
    while (!(await text()).includes(item.needle) && Date.now() < deadline) await Bun.sleep(100);
    expect(await text()).toContain(item.needle);
    expect(await text()).not.toContain('\x1b$B');
    await page.expect(HEADER).toContainText(item.title);
    await page.close();
  });
}

test(`${BROWSER}: sender branding is separate and the subject is kept as written`, async () => {
  const offer = 'You got discount of 50%';
  const rows = [
    ['brand-new', offer],
    ['brand-existing', `[Flipkart] ${offer}`],
  ];
  const page = await mail({
    [KEY]: rows.map(([id, subject]) => ({
      id,
      subject,
      from: 'shop@flipkart.com',
      from_name: 'Flipkart',
      body_plain: 'Offer',
      received_at: Date.now(),
    })),
  });
  for (const [id, subject] of rows) {
    await page
      .expect(`#email-button-${id} [data-mail-brand]`, { timeoutMs: 10_000 })
      .toHaveText('Flipkart');
    await page.expect(`#email-button-${id} [data-mail-subject]`).toHaveText(subject);
  }
  await page.click('#email-button-brand-new');
  await page.expect(HEADER).toContainText(offer);
  await page.expect(HEADER).not.toContainText('[Flipkart]');
  await page.close();
});
