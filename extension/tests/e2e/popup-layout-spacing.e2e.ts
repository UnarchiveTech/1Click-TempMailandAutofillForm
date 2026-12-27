import { ACTIVITY_PAGE_KEYS } from '../../src/features/types/view-types';
import en from '../../src/locales/en.json' with { type: 'json' };
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('compact pages keep their controls within 360 pixels and use consistent spacing', async ({
  extensionPage: page,
  extensionId,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 360, height: 600 });
  for (const view of ['addresses', 'autofill', 'automation', 'organize', 'settings']) {
    await page.goto(extensionUrl(extensionId, `popup.html?view=${view}`));
    await expect(page.locator('.view-crossfade').first()).toBeVisible();
    const expand = page.getByRole('button', { name: en.header.expandView });
    await expect(expand).toBeVisible();
    await expect.poll(() => expand.evaluate((node) => node.getBoundingClientRect().width)).toBe(28);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360
    );

    if (view === 'settings') {
      const card = page.locator('#setting-language');
      await expect(card).toBeVisible();
      await expect
        .poll(() =>
          card.evaluate((node) => {
            const rect = node.getBoundingClientRect();
            return [Math.round(rect.left), Math.round(360 - rect.right)];
          })
        )
        .toEqual([8, 8]);
      const settingsList = page.locator('.settings-scroll');
      await settingsList.evaluate((node) => {
        node.scrollTop = 200;
      });
      await expect.poll(() => settingsList.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
    }
    if (['addresses', 'autofill', 'automation'].includes(view)) {
      const tab = page.locator('[role="tablist"]').first();
      const search = page.locator('[data-app-search]').first();
      await expect(tab).toBeVisible();
      await expect(search).toBeVisible();
      const gap = await page.evaluate(() => {
        const tabNode = document.querySelector('[role="tablist"]');
        const inputNode = document.querySelector('[data-app-search]');
        if (!tabNode || !inputNode) return Infinity;
        const field = inputNode.closest('label, [class*="rounded"]') ?? inputNode;
        return field.getBoundingClientRect().top - tabNode.getBoundingClientRect().bottom;
      });
      expect(gap).toBeLessThanOrEqual(12);
    }
    if (view === 'organize') {
      const tags = page.getByRole('tab', { name: /Tags/ });
      await expect(tags).toHaveAttribute('title', en.organize.tagsHint);
      await expect(page.getByRole('tab', { name: /Labels/ })).toHaveAttribute(
        'title',
        en.organize.labelsHint
      );
      await expect(page.getByRole('tab', { name: /Saved Searches/i })).toHaveAttribute(
        'title',
        en.organize.filtersHint
      );
      await expect(page.getByText(en.organize.tagsHint, { exact: true })).toHaveCount(0);
    }
  }
});

test('every popup route stays within the 360 pixel viewport', async ({
  extensionPage: page,
  extensionId,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 360, height: 600 });
  for (const view of ACTIVITY_PAGE_KEYS) {
    await page.goto(extensionUrl(extensionId, `popup.html?view=${view}`));
    await expect(page.locator('.view-crossfade').first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      view
    ).toBeLessThanOrEqual(360);
    const expand = page.getByRole('button', { name: en.header.expandView });
    if (await expand.isVisible()) {
      await expect
        .poll(() => expand.evaluate((node) => node.getBoundingClientRect().width), {
          message: view,
        })
        .toBe(28);
      const box = await expand.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= 360, view).toBe(true);
    }
  }
});
