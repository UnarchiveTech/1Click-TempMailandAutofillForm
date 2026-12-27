import en from '../../src/locales/en.json' with { type: 'json' };
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

for (const view of ['popup', 'sidepanel'] as const) {
  test(`wide email table controls work in ${view}`, async ({
    extensionPage: page,
    extensionId,
  }) => {
    await dismissFirstRunTour(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await page.evaluate(async () => {
      await chrome.storage.local.set({
        threadGrouping: false,
        'storedEmailsByAddress_demo-inbox-1': [
          {
            id: 'wide-table',
            from: 'receipt@example.com',
            subject: 'Wide table',
            body_html:
              '<table style="min-width:1200px"><tr><td onclick="alert(1)">First column</td><td>Last column</td></tr></table><table width="120"><tr><td>Small table</td></tr></table>',
            received_at: Date.now(),
            original_inbox: 'demo.user@example.com',
          },
        ],
      });
    });
    await page.goto(extensionUrl(extensionId, `${view}.html?view=mailbox`));
    await page.locator('#email-button-wide-table').click();
    const table = page.getByRole('region', { name: en.emailRendering.scrollTable });
    const right = page.getByRole('button', { name: en.emailRendering.scrollTableRight });
    const left = page.getByRole('button', { name: en.emailRendering.scrollTableLeft });
    await expect(table).toBeVisible();
    // The first cold render must preserve safe HTML and remove unsafe attributes.
    await expect(table.locator('td').first()).toHaveText('First column');
    await expect(table.locator('td').first()).not.toHaveAttribute('onclick');
    await expect(right).toHaveCount(1);
    await expect(left).toHaveCount(1);
    await right.click();
    await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    await left.click();
    await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBe(0);
    await table.focus();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360
    );

    // Physical arrow directions also work for a right-to-left table.
    await table.evaluate((element) => {
      element.setAttribute('dir', 'rtl');
      element.scrollLeft = 0;
    });
    await left.click();
    await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBeLessThan(0);
    await right.click();
    await expect.poll(() => table.evaluate((element) => element.scrollLeft)).toBe(0);
  });
}
