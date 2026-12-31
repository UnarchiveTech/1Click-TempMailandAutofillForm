/** Ported from the Playwright spec mailbox-address-share. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { SEEDED_ADDRESS } from '../e2e/seed';
import { click, press, rect, retry, run, start, WAIT } from './g3-kit';
import { BROWSER, open } from './launch';

setDefaultTimeout(120_000);

let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await start();
});
afterAll(async () => {
  await ext?.close();
});

const COPY = { role: 'button', name: 'Copy email address', exact: true };

test(`${BROWSER}: the mailbox Copy button copies the active seeded address`, async () => {
  const page = await open(ext, 'popup.html?view=mailbox');
  await page
    .expect('[data-address-trigger]', WAIT)
    .toHaveAttribute('aria-label', `Open account list: ${SEEDED_ADDRESS}`);
  // Capture the exact value without sharing the OS clipboard across test jobs.
  await run(page, () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as unknown as { copied?: string }).copied = value;
        },
        readText: async () => (window as unknown as { copied?: string }).copied ?? '',
      },
    });
  });
  await click(page, COPY);
  await retry(async () =>
    expect(await page.evaluate<string>('window.copied')).toBe(SEEDED_ADDRESS)
  );
  await page.close();
});

for (const supported of [true, false]) {
  test(`${BROWSER}: copy menu with native sharing ${supported ? 'available' : 'unavailable'}`, async () => {
    await ext.addInitScript((canShare: boolean) => {
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: () => canShare,
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async ({ text, files }: ShareData) => {
          document.body.dataset.sharedAddress = text;
          document.body.dataset.shareActivation = String(navigator.userActivation.isActive);
          if (files?.[0]) {
            document.body.dataset.sharedImage = files[0].type;
            document.body.dataset.sharedImageSize = String(files[0].size);
          }
        },
      });
    }, supported);
    try {
      const page = await open(ext, 'popup.html?view=mailbox');
      const options = '[aria-label="Sharing options"]';
      const copy = '[aria-label="Copy email address"]';
      const qr = '[aria-label="Show QR code"]';
      await page.expect(options, WAIT).toBeVisible();
      await page.expect(qr).toBeVisible();
      await retry(async () => {
        const corners = await run(
          page,
          ([a, b]: string[]) => {
            const style = (s: string) => getComputedStyle(document.querySelector(s) as Element);
            return [
              style(a).borderTopRightRadius,
              style(a).borderBottomRightRadius,
              style(b).borderTopLeftRadius,
              style(b).borderBottomLeftRadius,
            ];
          },
          [copy, options]
        );
        expect(corners).toEqual(['0px', '0px', '0px', '0px']);
        const [arrow, copyBox, qrBox] = [
          await rect(page, options),
          await rect(page, copy),
          await rect(page, qr),
        ];
        expect(arrow.right).toBeLessThanOrEqual(qrBox.x);
        expect(arrow.x - copyBox.right).toBeGreaterThanOrEqual(2);
        expect(arrow.height).toBe(copyBox.height);
      });

      await press(page, options, 'ArrowDown');
      const item = {
        role: 'menuitem',
        name: supported ? 'Share address' : 'Native sharing unavailable',
      };
      await page.expect(item, WAIT).toBeFocused();
      await retry(async () => {
        const menu = await rect(page, '[role="menu"]');
        const box = await page.boundingBox(item);
        expect(menu.width).toBeLessThan((await page.evaluate<number>('innerWidth')) - 16);
        expect(menu.width - box.width).toBeLessThan(32);
      });
      const data = (name: string) =>
        page.evaluate<string | null>(`document.body.dataset.${name} ?? null`);
      if (supported) {
        await page.keyboard.press('Enter');
        await retry(async () => expect(await data('sharedAddress')).toBe(SEEDED_ADDRESS));
        expect(await data('shareActivation')).toBe('true');
      } else {
        // The item says it is disabled with aria-disabled.
        await page.expect(item).toHaveAttribute('aria-disabled', 'true');
        await page.keyboard.press('Enter');
        await Bun.sleep(300);
        expect(await data('sharedAddress')).toBeNull();
        await page.keyboard.press('Escape');
      }
      await page.expect(item, WAIT).toHaveCount(0);
      await page.expect(options).toBeFocused();

      await click(page, qr);
      const dialog = { role: 'dialog', name: 'QR code' };
      await page.expect(dialog, WAIT).toBeVisible();
      await page.expect('#button-qr-download', WAIT).toBeEnabled();
      const shareQr = { role: 'button', name: 'Share QR image', within: dialog };
      const copyQr = { role: 'button', name: 'Copy QR image', within: dialog };
      const icon = (within: object) => ({ css: 'svg:first-child', within, nth: 'first' as const });
      await page.expect(icon(copyQr), WAIT).toBeVisible();
      if (supported) {
        await page.expect(icon(shareQr), WAIT).toBeVisible();
        await click(page, shareQr);
        await retry(async () => expect(await data('sharedImage')).toBe('image/png'));
        expect(await data('sharedImageSize')).toMatch(/^[1-9]\d+$/);
        expect(await data('shareActivation')).toBe('true');
      } else {
        await page.expect(shareQr).toHaveCount(0);
      }
      await page.close();
    } finally {
      await ext.clearInitScripts();
    }
  });
}

test(`${BROWSER}: the mailbox layout menu closes and reopens from the floating row`, async () => {
  const page = await open(ext, 'popup.html');
  const layout = '[data-mailbox-controls] [aria-label="List layout"]';
  const menu = { role: 'menu', hasText: 'Show favicons' };
  await page.expect(layout, WAIT).toBeVisible();
  await page.expect({ text: 'Verify', exact: true }).toBeVisible();
  for (let attempt = 0; attempt < 2; attempt++) {
    await click(page, layout);
    await page.expect(menu, WAIT).toBeVisible();
    await click(page, layout);
    await page.expect(menu, WAIT).toHaveCount(0);
  }
  await click(page, layout);
  await page.expect(menu, WAIT).toBeVisible();
  await page.keyboard.press('Escape');
  await page.expect(menu, WAIT).toHaveCount(0);
  await page.expect(layout).toBeFocused();
  await page.close();
});

test(`${BROWSER}: View all in the recent-email header opens the address mailbox`, async () => {
  const page = await open(ext, 'popup.html?view=addresses');
  await click(page, { css: '[data-row-primary]', hasText: SEEDED_ADDRESS });
  const recent = { role: 'heading', name: 'Recent emails' };
  const viewAll = { role: 'button', name: 'View all', exact: true };
  await page.expect(recent, WAIT).toBeVisible();
  await page.expect('[data-address-stats="lifecycle"]').toBeVisible();
  await retry(async () => {
    const [r, l, v] = [
      await page.boundingBox(recent),
      await page.boundingBox('[data-address-stats="lifecycle"]'),
      await page.boundingBox(viewAll),
    ];
    // boundingBox scrolls each into view, so compare positions read together.
    const together = await run(page, () => {
      const find = (s: string, text: string) =>
        [...document.querySelectorAll(s)].find((e) => e.textContent?.trim() === text) as Element;
      const heading = find('h1, h2, h3, h4', 'Recent emails').getBoundingClientRect();
      const lifecycle = (
        document.querySelector('[data-address-stats="lifecycle"]') as Element
      ).getBoundingClientRect();
      const all = find('button', 'View all').getBoundingClientRect();
      return { above: heading.y < lifecycle.y, left: heading.x < all.x };
    });
    expect([r, l, v].every((box) => box.width > 0)).toBe(true);
    expect(together).toEqual({ above: true, left: true });
  });
  await click(page, viewAll);
  await page.expect({ role: 'tab', name: /^Inbox/ }, WAIT).toBeVisible();
  await page.expect(recent, WAIT).toHaveCount(0);
  await page.expect({ text: 'Your verification code', exact: true }, WAIT).toBeVisible();
  await page.close();
});
