import { writeFile } from 'node:fs/promises';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('enforce the 360 pixel popup minimum and preserve dialog focus with forced colors', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  const samples = [];
  for (const forcedColors of ['none', 'active'] as const) {
    await page.emulateMedia({ forcedColors });
    await page.setViewportSize({ width: 359, height: 600 });
    await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
    const widthWarning = page.getByText('Make the window larger', { exact: true });
    const opener = page.locator('#button-qr-code');
    await expect(widthWarning).toBeVisible();
    await page.setViewportSize({ width: 360, height: 600 });
    await expect(widthWarning).toBeHidden();
    await expect(opener).toBeVisible();
    const mailbox = await page.evaluate(() => ({
      forcedColors: matchMedia('(forced-colors: active)').matches,
      viewport: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(mailbox).toEqual({
      forcedColors: forcedColors === 'active',
      viewport: 360,
      scrollWidth: 360,
    });
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'QR code' });
    await expect(dialog).toBeVisible();
    await expect
      .poll(() => dialog.evaluate((node) => node.contains(document.activeElement)))
      .toBe(true);
    const focusSteps = [];
    for (const key of ['Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      focusSteps.push(await dialog.evaluate((node) => node.contains(document.activeElement)));
    }
    const modal = await dialog.evaluate((node) => ({
      width: node.getBoundingClientRect().width,
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth,
    }));
    expect(modal.width).toBeLessThanOrEqual(360);
    expect(modal.scrollWidth).toBeLessThanOrEqual(modal.clientWidth);
    expect(focusSteps.every(Boolean)).toBe(true);
    await page.screenshot({ path: info.outputPath(`qr-${forcedColors}.png`) });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    samples.push({ forcedColors, mailbox, modal, focusSteps, restoredFocus: true });
  }
  await writeFile(info.outputPath('forced-colors.json'), `${JSON.stringify(samples, null, 2)}\n`);
});
