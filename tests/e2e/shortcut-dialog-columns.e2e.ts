import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

for (const width of [360, 1440]) {
  test(`shortcut help adjusts columns at ${width}`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await page.setViewportSize({ width, height: width === 360 ? 600 : 900 });
    await page.goto(
      extensionUrl(extensionId, `${width === 360 ? 'popup' : 'app'}.html?view=mailbox`)
    );
    await expect(page.locator('[data-mailbox-open-search]')).toBeVisible();
    await page.keyboard.press('?');
    const dialog = page.getByRole('dialog', { name: 'Keyboard Shortcuts', exact: true });
    const grid = dialog.locator('.shortcut-sheet-grid');
    await expect(grid).toBeVisible();
    const columns = await grid.evaluate(
      (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length
    );
    expect(width === 360 ? columns === 1 : columns >= 2).toBe(true);
    await page.screenshot({
      path: info.outputPath(`shortcuts-${width}.png`),
      animations: 'disabled',
    });
  });
}
