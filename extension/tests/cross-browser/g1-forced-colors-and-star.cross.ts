/**
 * The 360px popup minimum with forced colors, and the star column that reveals
 * on hover and focus. Ported from md3-forced-colors and mailbox-star-reveal.
 * Only Chrome can be made to report forced colors or change motion mid-page.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

async function until<T>(read: () => Promise<T>, want: T) {
  const deadline = Date.now() + 5000;
  let value = await read();
  while (value !== want && Date.now() < deadline) {
    await Bun.sleep(100);
    value = await read();
  }
  expect<unknown>(value).toBe(want);
}

test(`${BROWSER}: the popup minimum holds and dialog focus stays with forced colors`, async () => {
  for (const forced of BROWSER === 'chrome' ? ['none', 'active'] : ['none']) {
    // A fresh tab each time: a reused one can miss the second round's resize.
    const page = await open(ext, 'popup.html');
    if (BROWSER === 'chrome') await page.setForcedColors(forced as 'none' | 'active');
    await page.setViewportSize(359, 600);
    await page.goto('popup.html?view=mailbox');
    const warning = { text: 'Make the window larger', exact: true };
    await page.expect(warning, { timeoutMs: 10_000 }).toBeVisible();
    // The app starts listening for resizes just after it draws the warning.
    await Bun.sleep(500);
    await page.setViewportSize(360, 600);
    await page.expect(warning, { timeoutMs: 10_000 }).toBeHidden();
    await page.expect('#button-qr-code').toBeVisible();
    expect(
      await page.evaluate(`({ forced: matchMedia('(forced-colors: active)').matches,
        viewport: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth })`)
    ).toEqual({ forced: forced === 'active', viewport: 360, scroll: 360 });
    await page.evaluate(`document.querySelector('#button-qr-code').focus()`);
    await page.keyboard.press('Enter');
    const dialog = { role: 'dialog', name: 'QR code' };
    await page.expect(dialog).toBeVisible();
    const inside = () =>
      page.evaluate<boolean>(`!!document.activeElement?.closest('[role="dialog"]')`);
    await until(inside, true);
    for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      expect(await inside()).toBe(true);
    }
    const modal = await page.evaluate<{ width: number; scroll: number; client: number }>(`(() => {
      const node = document.querySelector('[role="dialog"]');
      return { width: node.getBoundingClientRect().width, scroll: node.scrollWidth, client: node.clientWidth };
    })()`);
    expect(modal.width).toBeLessThanOrEqual(360);
    expect(modal.scroll).toBeLessThanOrEqual(modal.client);
    await page.keyboard.press('Escape');
    await page.expect(dialog).toBeHidden();
    await page.expect('#button-qr-code').toBeFocused();
    if (BROWSER === 'chrome') await page.setForcedColors('system');
    await page.close();
  }
});

const row = (grouped: boolean) =>
  grouped
    ? `[...document.querySelectorAll('.mailbox-action-row-compact')].find((el) => el.textContent.includes('Hover test'))`
    : `document.querySelector('#email-button-star-reveal')`;
const inRow = <T>(page: TestExtensionPage, grouped: boolean, body: string) =>
  page.evaluate<T>(`(() => { const row = ${row(grouped)};
    const star = row?.querySelector('[data-star-btn]');
    const subject = row?.querySelector('[data-mail-subject]');
    return ${body}; })()`);

for (const rtl of [false, true]) {
  for (const grouped of [false, true]) {
    test(`${BROWSER}: the star reveals on hover and focus: ${rtl ? 'RTL' : 'LTR'} ${grouped ? 'search' : 'list'}`, async () => {
      const page = await open(ext, 'popup.html', {
        settings: {
          language: rtl ? 'ar' : 'en',
          locale: rtl ? 'ar' : 'en',
          preferredLanguage: rtl ? 'ar' : 'en',
          threadGrouping: false,
          stripsEdgeCollapsed: true,
          'storedEmailsByAddress_demo-inbox-1': [
            {
              id: 'star-reveal',
              from: 'person@example.com',
              subject: 'Hover test',
              body: 'Message preview',
              received_at: Date.now(),
              original_inbox: 'demo.user@example.com',
            },
          ],
        },
      });
      await page.expect('#email-button-star-reveal', { timeoutMs: 10_000 }).toBeVisible();
      if (grouped) {
        await page.click('[data-mailbox-open-search]');
        await page.fill('#inbox-search-input', 'Hover test');
        await until(() => inRow<boolean>(page, grouped, '!!star'), true);
      }
      const starWidth = () => inRow<number>(page, grouped, 'star.getBoundingClientRect().width');
      const textWidth = () => inRow<number>(page, grouped, 'subject.getBoundingClientRect().width');
      await page.mouse.move(2, 2);
      await until(starWidth, 0);
      const idle = await textWidth();
      await page.hover(
        grouped
          ? { css: '.mailbox-action-row-compact', hasText: 'Hover test', nth: 0 }
          : '#email-button-star-reveal'
      );
      await until(starWidth, 24);
      await until(async () => Math.round(idle - (await textWidth())), grouped ? 36 : 24);
      await until(() => inRow<string>(page, grouped, 'getComputedStyle(star).opacity'), '1');
      await page.mouse.move(2, 2);
      await until(starWidth, 0);
      await inRow(page, grouped, 'subject.focus()');
      await page.keyboard.press('Tab');
      await until(() => inRow<boolean>(page, grouped, 'document.activeElement === star'), true);
      await until(starWidth, 24);
      await page.keyboard.press('Space');
      await until(() => inRow<string>(page, grouped, `star.getAttribute('aria-pressed')`), 'true');
      await page.expect({ css: '[data-message-header]' }).toHaveCount(0);
      if (BROWSER === 'chrome') {
        await page.setReducedMotion('reduce');
        await until(
          () => inRow<string>(page, grouped, 'getComputedStyle(star).transitionDuration'),
          '0s'
        );
        await page.setReducedMotion('system');
      }
      await page.close();
    });
  }
}
