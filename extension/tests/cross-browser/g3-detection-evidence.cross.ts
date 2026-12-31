/** Ported from the Playwright spec message-evidence-mirror. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import type { TestExtensionHandle } from 'extkitjs';
import { DEMO_FIXTURE_ORIGIN } from '../e2e/demo-origin';
import { click, press, rescan, retry, start, storedMail, WAIT } from './g3-kit';
import { BROWSER, open } from './launch';

setDefaultTimeout(150_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const KEY = 'storedEmailsByAddress_demo-inbox-1';

const negativeCases = [
  { id: 'calendar-range', body: '<p>24 - 31 October</p>', oldOtp: '2431' },
  { id: 'points-score', body: '<p>0 pts</p>', oldOtp: '0pts' },
  { id: 'percentage', body: '<p>Up to 50% off</p>', oldOtp: 'to50' },
  { id: 'year-first-date', body: '<p>Expires at 2026 Oct 22</p>', oldOtp: '2026' },
  { id: 'clock-time', body: '<p>Sent at 21:56</p>', oldOtp: '2156' },
  { id: 'social-handle', body: '<p>u/max564</p>', oldOtp: 'max564' },
  { id: 'product-year', body: '<p>7-Year SGS warranty</p>', oldOtp: '7YearSGS' },
  { id: 'phone-area', body: '<p>Tel: (123) 4567</p>', oldOtp: '1234567' },
  { id: 'spanish-hours', body: '<div>24 horas</div>', oldOtp: '24horas' },
  { id: 'english-months', body: '<div>18 months</div>', oldOtp: '18months' },
  { id: 'numeric-duration', body: '<div>1234 segundos</div>', oldOtp: '1234' },
  { id: 'phone-short', body: '<p>Phone: 123456</p>', oldOtp: '123456' },
  { id: 'phone-spanish', body: '<p>Teléfono: 12345678</p>', oldOtp: '12345678' },
  { id: 'phone-international', body: '<div>Call us: +1 (202) 555-0199</div>', oldOtp: '5550199' },
  { id: 'phone-groups', body: '<div>Phone: 020 1234 5678</div>', oldOtp: '12345678' },
  { id: 'tel-anchor', body: '<a href="tel:123456"><span>123456</span></a>', oldOtp: '123456' },
];

const english = {
  locale: 'en',
  preferredLanguage: 'en',
  stripsEdgeCollapsed: true,
  threadGrouping: false,
};

test(`${BROWSER}: durations and telephone numbers are rejected in storage and both surfaces`, async () => {
  const page = await open(ext, 'popup.html', {
    settings: {
      ...english,
      [KEY]: [
        ...negativeCases.map((item, index) => ({
          id: item.id,
          subject: `Verification notice ${item.id}`,
          body_html: item.body,
          otp: item.oldOtp,
          from: 'mail@example.com',
          received_at: Date.now() - index * 1000,
          original_inbox: 'demo.user@example.com',
        })),
        {
          id: 'genuine',
          subject: 'Your verification code',
          body_html: '<a href="tel:482901">482901</a><p>Your verification code: 482901</p>',
          otp: '482901',
          from: 'security@example.com',
          received_at: Date.now() - 20_000,
          original_inbox: 'demo.user@example.com',
        },
      ],
    },
  });
  await rescan(page);
  const persisted = await storedMail<{
    id: string;
    otp?: string | null;
    otpCandidate?: unknown;
  }>(ext);
  for (const item of negativeCases) {
    const result = persisted.find((message) => message.id === item.id);
    expect({ id: item.id, otp: result?.otp, candidate: result?.otpCandidate }).toEqual({
      id: item.id,
      otp: null,
      candidate: null,
    });
  }
  expect(persisted.find((message) => message.id === 'genuine')?.otp).toBe('482901');
  await page.reload();
  const header = '[data-message-header]';
  for (const item of negativeCases) {
    const row = `#email-item-${item.id}`;
    await page.expect({ css: row }, WAIT).toHaveCount(1);
    await page.expect({ css: `${row} [id^="otp-badge-"]` }).toHaveCount(0);
    await press(page, `${row} [data-row-primary]`, 'Enter');
    await page.expect(header, WAIT).toContainText(`Verification notice ${item.id}`);
    await page.expect({ css: `${header} [data-otp-uncertain]` }).toHaveCount(0);
    await page.expect(header).not.toContainText('OTP:');
    await press(page, '[aria-label="Back"]', 'Enter');
    await page.expect(header, WAIT).toBeHidden();
  }
  await page.expect('#otp-badge-genuine', WAIT).toContainText('482901');
  await page.close();
});

test(`${BROWSER}: a Deal badge is separate and Unsubscribe opens the sender flow from details`, async () => {
  const url = `${DEMO_FIXTURE_ORIGIN}/demo/unsubscribe-test.html?token=test-token`;
  const file = new URL('../fixtures/demo-pages/unsubscribe-test.html', import.meta.url);
  const route = await ext.route(`${DEMO_FIXTURE_ORIGIN}/*`, {
    status: 200,
    contentType: 'text/html',
    body: await Bun.file(fileURLToPath(file)).text(),
  });
  try {
    const page = await open(ext, 'popup.html', {
      width: 360,
      height: 640,
      settings: {
        ...english,
        [KEY]: [
          {
            id: 'offer',
            subject: 'Oferta especial',
            body_html: `<p>20% de descuento durante 24 horas</p><a href="${url}">Darse de baja</a>`,
            from: 'offers@example.com',
            received_at: Date.now(),
            original_inbox: 'demo.user@example.com',
          },
        ],
      },
    });
    await rescan(page);
    await page.reload();
    const row = '#email-item-offer';
    await page.expect(`${row} .message-deal-badge`, WAIT).toHaveText('Deal: 20% off');
    await page.expect({ css: '[data-unsubscribe-badge]' }).toHaveCount(0);
    await page.expect({ css: `${row} [id^="otp-badge-"]` }).toHaveCount(0);
    await click(page, '#email-button-offer');
    const header = '[data-message-header]';
    await page.expect(`${header} .message-deal-badge`, WAIT).toHaveText('Deal: 20% off');
    const unsubscribe = `${header} [aria-label="Unsubscribe"], ${header} button[title*="sender may require"]`;
    await page
      .expect({ role: 'button', name: 'Unsubscribe', exact: true, within: header })
      .toHaveAttribute('title', /sender may require confirmation/);
    const destination = await ext.waitForPage(() => press(page, unsubscribe, 'Enter'));
    await retry(async () => expect(await destination.currentUrl()).toBe(url));
    await destination.expect({ role: 'heading', name: 'Confirm unsubscribe' }, WAIT).toBeVisible();
    await destination.close();
    await page.expect({ text: 'Unsubscribed', exact: true }).toHaveCount(0);
    await page.close();
  } finally {
    route.unroute();
  }
});
