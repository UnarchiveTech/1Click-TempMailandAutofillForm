import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

for (const width of [360, 1440]) {
  test(`rule editors fit their available width at ${width}`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await dismissFirstRunTour(page);
    await page.setViewportSize({ width, height: width === 360 ? 600 : 900 });
    await page.goto(
      extensionUrl(extensionId, width === 360 ? 'popup.html?view=automation' : 'app.html')
    );
    const manager = page.getByRole('dialog', { name: 'Automation', exact: true });
    if (width > 360) {
      await page.locator('[data-sidebar-destination="automation"]').click();
      await manager.getByRole('tab', { name: /^Mailbox rules/ }).click();
    }
    const workspace = width === 360 ? page : manager;
    await workspace.getByRole('button', { name: 'Add rule', exact: true }).first().click();
    const dialog = width === 360 ? page.getByRole('dialog', { name: 'Mailbox rules' }) : manager;
    const grid = dialog.locator('.rule-field-grid:visible').first();
    await expect(grid).toBeVisible();
    const columns = await grid.evaluate(
      (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length
    );
    expect(width === 360 ? columns === 1 : columns === 3).toBe(true);
    await page.screenshot({
      path: info.outputPath(`mail-rule-${width}.png`),
      animations: 'disabled',
    });
    await dialog.press('Escape');
    await workspace.getByRole('tab', { name: /^Site rules/ }).click();
    await workspace.getByRole('button', { name: 'Add rule', exact: true }).first().click();
    const site = width === 360 ? page.getByRole('dialog', { name: 'Site rules' }) : manager;
    const siteGrid = site.locator('.rule-field-grid:visible').first();
    await expect(siteGrid).toBeVisible();
    const siteColumns = await siteGrid.evaluate(
      (element) => getComputedStyle(element).gridTemplateColumns.split(' ').length
    );
    expect(width === 360 ? siteColumns === 1 : siteColumns === 3).toBe(true);
    await page.screenshot({
      path: info.outputPath(`site-rule-${width}.png`),
      animations: 'disabled',
    });
  });
}
