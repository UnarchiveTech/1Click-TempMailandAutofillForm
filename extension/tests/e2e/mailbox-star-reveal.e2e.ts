import { expect, test } from './fixtures';
import { tabKey } from './preview-harness';

for (const rtl of [false, true]) {
  for (const grouped of [false, true]) {
    test(`star column reveals on hover/focus: ${rtl ? 'RTL' : 'LTR'} ${grouped ? 'search groups' : 'main list'}`, async ({
      extensionPage: page,
    }, info) => {
      await page.setViewportSize({ width: 360, height: 600 });
      await page.evaluate(async (rtl) => {
        await chrome.storage.local.set({
          language: rtl ? 'ar' : 'en',
          locale: rtl ? 'ar' : 'en',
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
        });
      }, rtl);
      await page.reload();
      await expect(page.locator('#email-button-star-reveal')).toBeVisible();
      if (grouped) {
        await page.locator('[data-mailbox-open-search]').click();
        await page.locator('#inbox-search-input').fill('Hover test');
      }
      const row = grouped
        ? page.locator('.mailbox-action-row-compact').filter({ hasText: 'Hover test' }).first()
        : page.locator('#email-button-star-reveal');
      const star = row.locator('[data-star-btn]');
      const subject = row.locator('[data-mail-subject]');
      const width = () => star.evaluate((element) => element.getBoundingClientRect().width);
      const contentWidth = () =>
        subject.evaluate((element) => element.getBoundingClientRect().width);
      await page.mouse.move(2, 2);
      await expect.poll(width).toBe(0);
      await page.screenshot({
        path: info.outputPath('star-idle-360x600.png'),
        animations: 'disabled',
      });
      const idleWidth = await contentWidth();
      await row.hover();
      await expect.poll(width).toBe(24);
      await expect
        .poll(async () => Math.round(idleWidth - (await contentWidth())))
        .toBe(grouped ? 36 : 24);
      await expect(star).toHaveCSS('opacity', '1');
      await page.screenshot({
        path: info.outputPath('star-hover-360x600.png'),
        animations: 'disabled',
      });
      await page.mouse.move(2, 2);
      await expect.poll(width).toBe(0);

      // Real keyboard traversal reaches the collapsed control and reveals it.
      await subject.focus();
      await page.keyboard.press(tabKey(page));
      await expect(star).toBeFocused();
      await expect.poll(width).toBe(24);
      await page.keyboard.press('Space');
      await expect(star).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-message-header]')).toHaveCount(0);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect(star).toHaveCSS('transition-duration', '0s');
    });
  }
}
