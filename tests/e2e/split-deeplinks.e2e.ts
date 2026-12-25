/**
 * e2e/split-deeplinks.e2e.ts
 *
 * Regression coverage for the wide-sidepanel (≥1280px) split layouts and the
 * tab / split-pane state props that AppShell writes internally and AppLayout
 * owns (bound two-way after the 2026-09 audit - a one-way pass silently
 * desynced the two copies, breaking AppLayout-side transitions such as the
 * Escape-back shortcut and the wide→narrow fold).
 *
 * Covered here, on the REAL built extension in a wide sidepanel context:
 *   1. splitSecondaryView - Settings hub sub-pages dock into the split pane
 *      (hub stays in the main pane), switch between docked views, and fold
 *      back into a full page when the container shrinks below 800px.
 *   2. autofillTabValue - a cold-start deep link (sidepanel.html?view=autofill
 *      &tab=credentials) lands on the Saved Logins tab; a shell-side tab
 *      click (Identities) is then overridden by an AppLayout-side storage
 *      deep-link that flips the visible tab back - the bound value/signal.
 *   3. The Organize manager opened from the sidebar switches tabs and their
 *      contextual create controls without leaving the mailbox.
 *   4. splitListWidthPx - dragging the split divider resizes the list pane,
 *      persists the width to storage, and a fresh boot restores it.
 *
 * Run: bun run test:e2e
 */
import type { View } from '../../src/features/types/view-types';
import { expect, test } from './fixtures';

/** Sidebar primary nav button (first-level, ignores nested flyout buttons). */
function sidebarNavButton(page: import('playwright').Page, view: View) {
  return page.locator(`.sidebar-nav [data-sidebar-destination="${view}"]`);
}

async function setWideSidepanel(page: import('playwright').Page) {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.waitForSelector('.sidebar-nav', { timeout: 10_000 });
}

test.describe('wide sidepanel - split pane + tab deep links', () => {
  test('settings subpage docks in the split pane and folds to a full page when narrowed', async ({
    sidepanelPage: page,
  }) => {
    await setWideSidepanel(page);

    // Settings and its subpages share the workspace tab row at wide widths.
    await page.goto(new URL('?view=settings', page.url()).href);
    const main = page.locator('[data-mainview]');
    const detail = page.locator('[data-splitview]');
    const settings = detail.locator('[data-utility-page="settings"]');
    await expect(settings).toBeVisible();
    await settings.locator('#setting-keybindings').click();
    await expect(detail.locator('[data-utility-page="keybindings"]')).toBeVisible();
    await expect(main.locator('[data-mailbox-open-search]')).toBeVisible();

    // The panes are side by side (detail to the right of the list/hub pane).
    const fallback = { x: 0, y: 0, width: 0, height: 0 };
    const mainBox = (await main.boundingBox()) ?? fallback;
    const detailBox = (await detail.boundingBox()) ?? fallback;
    expect(mainBox.x).toBeLessThan(detailBox.x);

    await detail.getByRole('tab', { name: 'Settings', exact: true }).click();
    await settings.locator('#setting-storage').click();
    await expect(detail.locator('[data-utility-page="storagePerformance"]')).toBeVisible();

    // Shrinking below the wide threshold folds the docked view into a full
    // page - this transition runs in AppLayout (layout measurement), so it is
    // only correct when AppLayout's splitSecondaryView is in sync with the
    // shell's write (the audit binding).
    await page.setViewportSize({ width: 640, height: 800 });
    await expect(page.locator('[data-splitview]:visible')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.locator('.sidebar-nav')).toHaveCount(0);
    await expect(page.getByText('Storage & Performance')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back' }).first()).toBeVisible();
  });

  test('autofill cold-start deep link + mid-session deep link override the visible tab', async ({
    sidepanelPage: page,
  }) => {
    await setWideSidepanel(page);

    // Cold-start deep link: sidepanel.html?view=autofill&tab=credentials is
    // consumed by view-handoff on boot (AppLayout-owned state flows into the
    // shell-rendered AutofillView through the bound tab value/signal).
    const base = page.url().split('?')[0];
    await page.goto(`${base}?view=autofill&tab=credentials`);
    const credentialsTab = page.getByRole('tab', { name: 'Saved Logins' });
    const identitiesTab = page.getByRole('tab', { name: 'Identities' });
    await expect(credentialsTab).toBeVisible({ timeout: 15_000 });
    await expect(credentialsTab).toHaveAttribute('aria-selected', 'true');

    // Shell-side click selects Identities (bound write into AppLayout).
    await identitiesTab.click();
    await expect(identitiesTab).toHaveAttribute('aria-selected', 'true');

    // AppLayout-side deep link (storage.onChanged listener) flips it back -
    // only works if the shell-rendered tab follows AppLayout's value/signal.
    await page.evaluate(() => {
      return new Promise<void>((resolve) => {
        chrome.storage.local.set(
          { openView: 'autofill', autofillTab: 'credentials', openViewAt: Date.now() },
          () => resolve()
        );
      });
    });
    await expect(credentialsTab).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 });
  });

  test('the Organize manager switches tabs and contextual create actions from the sidebar', async ({
    sidepanelPage: page,
  }) => {
    await setWideSidepanel(page);

    await sidebarNavButton(page, 'organize').click();
    const manager = page.getByRole('dialog', { name: 'Organize', exact: true });
    await expect(manager.getByRole('button', { name: 'New tag', exact: true })).toBeVisible();
    for (const [tabName, action] of [
      [/^Saved Searches/, 'New filter'],
      [/^Labels/, 'New label'],
      [/^Tags/, 'New tag'],
    ] as const) {
      const tab = manager.getByRole('tab', { name: tabName });
      await tab.click();
      await expect(tab).toHaveAttribute('aria-selected', 'true');
      await expect(manager.getByRole('button', { name: action, exact: true })).toBeVisible();
    }
  });

  test('dragging the split divider resizes the list pane and persists the width', async ({
    sidepanelPage: page,
  }) => {
    await setWideSidepanel(page);

    await page.locator('#email-button-demo-seed-1').click();
    await expect(page.locator('[data-message-header]')).toBeVisible();
    const resizeHandle = page.locator('.split-resize-handle:visible').first();
    await expect(resizeHandle).toBeVisible();
    const mainPane = page.locator('[data-mainview]:visible').first();
    let mainBeforeWidth = 0;
    await expect
      .poll(async () => {
        mainBeforeWidth = (await mainPane.boundingBox())?.width ?? 0;
        return mainBeforeWidth;
      })
      .toBeGreaterThan(0);

    // The collapse button legitimately owns the divider's vertical middle, so
    // grab the handle at the exact column centerline near the top. Dragging
    // from the center also guards the fix that keeps the decorative ::before
    // line from swallowing pointer events along that centerline.
    const handleBox = await resizeHandle.boundingBox();
    if (!handleBox) throw new Error('Visible split divider has no measurable bounding box');
    const dragX = handleBox.x + handleBox.width / 2;
    const dragY = handleBox.y + 40;
    await page.mouse.move(dragX, dragY);
    await page.mouse.down();
    await page.mouse.move(dragX + 140, dragY, { steps: 6 });
    await page.mouse.up();

    await expect
      .poll(async () => (await mainPane.boundingBox())?.width ?? 0)
      .toBeGreaterThan(mainBeforeWidth + 130);

    const storedWidth = await page.evaluate(
      () =>
        new Promise<number | undefined>((resolve) => {
          chrome.storage.local.get(['splitListWidthPx'], (r: { splitListWidthPx?: number }) =>
            resolve(r.splitListWidthPx as number | undefined)
          );
        })
    );
    expect(storedWidth).toBeDefined();
    expect(storedWidth ?? 0).toBeGreaterThan(mainBeforeWidth + 130);

    // Fresh boot restores the dragged width (layout measurement reads storage).
    const base = page.url().split('?')[0];
    await page.goto(base);
    await page.waitForSelector('.sidebar-nav', { timeout: 15_000 });
    await page.locator('#email-button-demo-seed-1').click();
    await expect(page.locator('[data-mainview]:visible').first()).toBeVisible({ timeout: 15_000 });
    // A visible shell can precede its restored pane's first layout. Poll the
    // same width assertion instead of turning a transient missing box into zero.
    await expect
      .poll(
        async () =>
          (await page.locator('[data-mainview]:visible').first().boundingBox())?.width ?? 0
      )
      .toBeGreaterThan(mainBeforeWidth + 130);
  });
});
