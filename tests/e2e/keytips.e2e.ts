import { dismissFirstRunTour, expect, readStoredTestMail, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('holding Alt shows page KeyTips and holding Control scopes them to the active dialog', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.evaluate(() =>
    chrome.storage.local.set({ uiDensity: 'expanded', sidebarCollapsed: false })
  );
  await page.setViewportSize({ width: 1200, height: 840 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const sidebar = page.locator('aside.sidebar-nav');
  await expect(sidebar.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
  const tips = page.locator('[data-keytips]');
  await page.keyboard.down('Alt');
  await expect(tips.locator('kbd').first()).toBeVisible();
  await page.keyboard.up('Alt');
  await expect(tips).toHaveCount(0);

  const opener = sidebar.locator('[data-sidebar-destination="organize"]');
  await page.keyboard.down('Alt');
  let code: string | null | undefined;
  await expect
    .poll(async () => {
      const bounds = await opener.boundingBox();
      if (!bounds) return undefined;
      code = await tips.locator('kbd:visible').evaluateAll(
        (badges, bounds) =>
          badges.find((badge) => {
            const rect = badge.getBoundingClientRect();
            return (
              Math.abs(rect.left - bounds.x) < 1 &&
              Math.abs(rect.top - (bounds.y + bounds.height - 10)) < 1
            );
          })?.textContent,
        bounds
      );
      return code;
    })
    .toMatch(/^[A-Z]+$/);
  for (const letter of code ?? '') await page.keyboard.press(`Key${letter}`);
  await page.keyboard.up('Alt');
  const dialog = page.getByRole('dialog', { name: 'Organize', exact: true });
  await expect(dialog).toBeVisible();
  await page.keyboard.down('Control');
  await expect(tips.locator('kbd').first()).toBeVisible();
  const outsideDialog = await tips.locator('kbd:visible').evaluateAll((badges) => {
    const dialog = document.querySelector('[aria-modal="true"]');
    const bounds = dialog?.getBoundingClientRect();
    if (!bounds) return badges.length;
    return badges.filter((badge) => {
      const rect = badge.getBoundingClientRect();
      return (
        rect.left < bounds.left ||
        rect.top < bounds.top ||
        rect.left >= bounds.right ||
        rect.top >= bounds.bottom
      );
    }).length;
  });
  expect(outsideDialog).toBe(0);
  await page.keyboard.up('Control');
  await expect(tips).toHaveCount(0);
});

test('one or several selected emails expose one Del KeyTip', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.evaluate(
    async (emails) => {
      const key = 'storedEmailsByAddress_demo-inbox-1';
      await chrome.storage.local.set({
        [key]: [...emails, { ...emails[0], id: 'keytip-second', subject: 'Second selection' }],
      });
    },
    await readStoredTestMail(page)
  );
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const strip = page.locator('[data-selection-strip]');
  const delTip = page.locator('[data-keytips] kbd:visible').filter({ hasText: /^Del$/ });
  for (const [index, id] of ['demo-seed-1', 'keytip-second'].entries()) {
    await page.locator(`#email-item-${id}`).locator('button[aria-pressed]').first().click();
    await expect(strip).toHaveAttribute('aria-label', new RegExp(String(index + 1)));
    await page.keyboard.down('Alt');
    await expect(delTip).toHaveCount(1);
    await page.keyboard.up('Alt');
  }
});
