import { DEFAULT_KEYBINDINGS } from '../../src/utils/types';
import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('Activity keeps one visible title in the popup and retains a heading in the wide pane', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.evaluate(async () => {
    await chrome.storage.local.set({ minPrimaryItems: 3, pageTourHistory: { analytics: 1 } });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=analytics'));
  const heading = page.locator('h1').filter({ hasText: 'Activity' });
  await expect(heading).toHaveClass(/sr-only/);
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  await page.locator('[data-sidebar-nav-item="analytics"] [data-sidebar-destination]').click();
  await expect(page.locator('[data-utility-page="analytics"] h1')).not.toHaveClass(/sr-only/);
});

test('sidebar bottom group reserves five positions for utilities', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      sidebarCollapsed: false,
      customNavOrder: [
        'mailbox',
        'addresses',
        'autofill',
        'organize',
        'activity',
        'settings',
        'about',
        'automation',
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const sidebar = page.locator('.sidebar-nav');
  const bottom = sidebar.locator('[data-sidebar-utility="true"]');
  await expect(bottom).toHaveCount(5);
  await expect(sidebar.locator('[data-sidebar-nav-item="automation"]')).toHaveAttribute(
    'data-sidebar-utility',
    'true'
  );
  await expect(sidebar.locator('[data-sidebar-nav-item="analytics"]')).toHaveAttribute(
    'data-sidebar-utility',
    'true'
  );
  await sidebar.locator('[data-sidebar-nav-item="automation"] [data-sidebar-destination]').click();
  await expect(sidebar.getByRole('button', { name: 'Add rule' })).toHaveCount(0);
});

test('sidebar utilities and collapse controls sit below the shared header preferences', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(async () =>
    chrome.storage.local.set({ sidebarCollapsed: false, uiDensity: 'expanded' })
  );
  await page.goto(extensionUrl(extensionId, 'app.html?view=mailbox'));
  const sidebar = page.locator('.sidebar-nav');
  const utilities = sidebar.locator('[data-sidebar-utility="true"]');
  await expect(utilities).toHaveCount(5);
  const preferences = page.locator('[data-workspace-preferences]');
  const collapse = sidebar.locator('[data-sidebar-collapse]');
  const [last, prefs, control] = await Promise.all([
    utilities.last().boundingBox(),
    preferences.boundingBox(),
    collapse.boundingBox(),
  ]);
  if (!last || !prefs || !control) throw new Error('Sidebar regions must have bounds');
  expect(prefs.y + prefs.height).toBeLessThanOrEqual(last.y);
  expect(control.y).toBeGreaterThanOrEqual(last.y + last.height);
  expect(
    await sidebar
      .locator('[data-sidebar-utilities]')
      .evaluate((node) => getComputedStyle(node).borderTopWidth)
  ).toBe('1px');
  expect(
    await sidebar
      .locator('[data-sidebar-utilities]')
      .evaluate((node) => getComputedStyle(node).borderBottomWidth)
  ).toBe('1px');
  await page.screenshot({
    path: info.outputPath('sidebar-expanded-1440x900.png'),
    animations: 'disabled',
  });
  await collapse.click();
  await expect(sidebar).toHaveAttribute('data-icon-rail', 'true');
  const language = preferences.locator('button[aria-haspopup="listbox"]');
  await expect(language).toHaveText('EN');
  const theme = preferences.getByRole('button', { name: 'Light mode', exact: true });
  const [flagRect, themeRect] = await Promise.all([language.boundingBox(), theme.boundingBox()]);
  if (!flagRect || !themeRect) throw new Error('Collapsed preferences need bounds');
  expect(themeRect.x).toBeGreaterThanOrEqual(flagRect.x + flagRect.width);
  await language.press('Enter');
  await expect(page.getByRole('option')).toHaveCount(8);
  await expect(page.getByRole('listbox').locator('[data-country-flag]')).toHaveCount(8);
  await page.screenshot({
    path: info.outputPath('sidebar-collapsed-language-1440x900.png'),
    animations: 'disabled',
  });
});

test('shortcut help starts on its static container and settings has no duplicated inner heading', async ({
  extensionPage: page,
  extensionId,
}, info) => {
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'Keyboard Shortcuts', exact: true });
  await expect(help).toBeVisible();
  await expect
    .poll(() =>
      help.evaluate((node) => {
        const focused = document.activeElement;
        return !!focused && node.contains(focused) && focused.getAttribute('tabindex') === '-1';
      })
    )
    .toBe(true);
  await page.screenshot({
    path: info.outputPath('shortcut-help-initial-focus-360x600.png'),
    animations: 'disabled',
  });
  await page.keyboard.press('Tab');
  await expect(help.getByRole('button').first()).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(help.getByRole('button').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(help).toHaveCount(0);
  await page.goto(extensionUrl(extensionId, 'app.html?view=settings'));
  const card = page.locator('#setting-keybindings');
  await expect(card).toContainText(`${Object.keys(DEFAULT_KEYBINDINGS).length} hotkeys`);
  await expect(card).not.toContainText('Refresh Mailbox');
  await card.click();
  await expect(page.locator('[data-shortcut-action]')).toHaveCount(
    Object.keys(DEFAULT_KEYBINDINGS).length
  );
  await expect(page.getByText('Customize hotkeys for quick actions', { exact: true })).toHaveCount(
    0
  );
  await expect(page.locator('.shortcut-grid').locator('h1')).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath('shortcut-settings-360x600.png'),
    animations: 'disabled',
  });
});

for (const language of ['en', 'de', 'ar']) {
  test(`onboarding two-button rows preserve icon-label gaps: ${language}`, async ({
    extensionPage: page,
  }, info) => {
    await page.setViewportSize({ width: 360, height: 600 });
    await page.evaluate(
      async (locale) =>
        chrome.storage.local.set({
          demoMode: true,
          addresses: [],
          activeAddressId: '',
          selectedEmail: '',
          locale,
          preferredLanguage: locale,
          onboardingComplete: false,
        }),
      language
    );
    await page.reload();
    const group = page.locator('[role="dialog"] .button-group').last();
    await expect(group.locator('button')).toHaveCount(2);
    async function verifySpacing() {
      await expect
        .poll(() =>
          group.evaluate((node) => {
            const buttons = [...node.querySelectorAll<HTMLButtonElement>('button')];
            const pair = buttons.map((button) => button.getBoundingClientRect());
            const padding = buttons.map((button) =>
              parseFloat(getComputedStyle(button).paddingInlineStart)
            );
            const facing = Math.max(pair[1].left - pair[0].right, pair[0].left - pair[1].right);
            return (
              facing <= Math.max(4, 0.75 * Math.min(...padding)) + 0.6 &&
              buttons.every((button) => {
                const icon = button.querySelector('svg');
                const label = button.querySelector('.btn-label');
                if (!icon || !label) return true;
                const a = icon.getBoundingClientRect(),
                  b = label.getBoundingClientRect();
                const gap = Math.max(a.left - b.right, b.left - a.right);
                return Math.abs(gap - parseFloat(getComputedStyle(button).gap)) < 0.6;
              })
            );
          })
        )
        .toBe(true);
    }
    await verifySpacing();
    await page.screenshot({
      path: info.outputPath(`onboarding-welcome-${language}-360x600.png`),
      animations: 'disabled',
    });
    await group.locator('button').last().click();
    await expect(page.locator('.provider-comparison')).toBeVisible();
    const scroller = page.locator('.provider-comparison').locator('..');
    const label = page.locator('.provider-comparison tbody th').first();
    await scroller.evaluate((node) => {
      node.style.maxWidth = '220px';
    });
    const before = await label.boundingBox();
    await scroller.evaluate((node) => {
      node.scrollLeft =
        getComputedStyle(node).direction === 'rtl' ? -node.scrollWidth : node.scrollWidth;
    });
    expect(Math.abs(await scroller.evaluate((node) => node.scrollLeft))).toBeGreaterThan(0);
    const after = await label.boundingBox();
    expect(Math.abs((after?.x ?? 0) - (before?.x ?? 0))).toBeLessThanOrEqual(1);
    await verifySpacing();
    await page.screenshot({
      path: info.outputPath(`onboarding-providers-${language}-360x600.png`),
      animations: 'disabled',
    });
  });
}
