import { dismissFirstRunTour, expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

test('popup renders its first content with the saved theme and custom accent', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.evaluate(() =>
    chrome.storage.local.set({
      themeMode: 'dark',
      contrastLevel: 'high',
      customColor: '#24a477',
    })
  );
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('#app > *')) return;
      const root = document.documentElement;
      root.dataset.firstPopupTheme = root.dataset.theme ?? '';
      root.dataset.firstPopupAccent = root.style.getPropertyValue('--md-primary');
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await expect(page.locator('html')).toHaveAttribute('data-first-popup-theme', 'dark-high');
  await expect(page.locator('html')).toHaveAttribute('data-first-popup-accent', /\S/);
});

test('popup uses the selected inbox accent in its first content', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.evaluate(() =>
    chrome.storage.local.set({
      themeMode: 'light',
      contrastLevel: 'standard',
      customColor: '#8e1443',
      addressColorThemeEnabled: true,
      addressColors: { 'demo-inbox-1': '#036539' },
      activeAddressId: 'demo-inbox-1',
    })
  );
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('#app > *')) return;
      const root = document.documentElement;
      root.dataset.firstPopupAccent = root.style.getPropertyValue('--md-primary');
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-first-popup-accent', /^#2c6a45$/i);
  await expect
    .poll(() => root.evaluate((el) => el.style.getPropertyValue('--md-primary')))
    .toMatch(/^#2c6a45$/i);
});

test('palette distinguishes same-named workflows in announcements', async ({
  extensionPage: page,
}) => {
  await page.evaluate(() =>
    chrome.storage.local.set({
      accountWorkspace_v1: {
        version: 1,
        changes: [],
        notes: {},
        workflows: ['first.example', 'second.example'].map((domain, index) => ({
          id: `workflow-${index}`,
          name: 'Shared workflow',
          domain,
          identityId: '',
          provider: '',
          steps: ['open_site'],
          updatedAt: 1,
        })),
      },
    })
  );
  await page.reload();
  const opener = page.getByRole('button', { name: 'Open full page', exact: true });
  await expect(opener).toBeVisible();
  await opener.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  const input = palette.getByRole('searchbox');
  await input.fill('Shared workflow');
  const announcement = palette.locator('[aria-live="polite"]');
  await expect(announcement).toContainText('first.example');
  await expect(announcement).toContainText('1 of 2');
  await input.press('ArrowDown');
  await expect(announcement).toContainText('second.example');
  await expect(announcement).toContainText('2 of 2');
});

test('command palette announces the command selected by arrow keys', async ({
  extensionPage: page,
}) => {
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  const input = palette.getByRole('searchbox');
  await expect(input).toBeFocused();
  const active = palette.locator('li[data-active="true"] button span').first();
  const announcement = palette.locator('[aria-live="polite"]');
  await expect(announcement).toContainText((await active.textContent()) ?? '');
  const first = await announcement.textContent();
  await input.press('ArrowDown');
  await expect(announcement).not.toHaveText(first ?? '');
  await expect(announcement).toContainText((await active.textContent()) ?? '');
});

test('collapsed mailbox actions can be restored with the keyboard', async ({
  extensionPage: page,
}) => {
  await page.evaluate(() => chrome.storage.local.set({ actionRowCollapsed: true }));
  await page.reload();
  const toggle = page.locator('#button-collapse-toggle');
  await expect(toggle).toBeVisible();
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#button-qr-code')).toBeVisible();
});

test('address copy reports clipboard failure', async ({ extensionPage: page }) => {
  await dismissFirstRunTour(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error('Clipboard rejected');
        },
        readText: async () => '',
      },
    });
  });
  await page.locator('[data-address-trigger]').dblclick();
  await expect(page.getByRole('alert')).toHaveText('Failed to copy to clipboard');
  await expect(page.getByText('Email address copied', { exact: true })).toHaveCount(0);
});

test('account selector keeps tabs above search and supports horizontal wheel navigation', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    const current = await chrome.storage.local.get('addresses');
    const first = current.addresses[0];
    await chrome.storage.local.set({
      addresses: [first, { ...first, id: 'demo-inbox-2', address: 'next@example.com' }],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const pill = page.locator('.account-selector-outer');
  const previous = pill.locator('#button-prev-address');
  const next = pill.locator('#button-next-address');
  const opener = pill.locator('[data-address-trigger]');
  await expect(previous).toBeDisabled();
  await expect(next).toBeEnabled();
  await expect(opener).toHaveAccessibleName(/demo\.user@example\.com/);
  await expect(pill.locator('button button, [role="button"] button')).toHaveCount(0);
  expect((await next.boundingBox())?.width).toBeGreaterThanOrEqual(24);
  await next.press('Enter');
  await expect(opener).toHaveAccessibleName(/next@example\.com/);
  await expect(next).toBeDisabled();
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await previous.press('Space');
  await expect(opener).toHaveAccessibleName(/demo\.user@example\.com/);
  await opener.press('Space');
  await expect(opener).toHaveAttribute('aria-expanded', 'true');
  const dialog = page.locator('#account-selector-dialog');
  await expect(dialog).toBeVisible();
  await expect
    .poll(() => dialog.evaluate((node) => node.contains(document.activeElement)))
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(opener).toHaveAttribute('aria-expanded', 'false');
  await expect(opener).toBeFocused();
  await page.locator('#button-open-dropdown').click();
  await expect(dialog).toBeVisible();
  const tab = dialog.getByRole('tab', { name: /live/i });
  const search = dialog.locator('#account-selector-search');
  const tabBox = await tab.boundingBox();
  const searchBox = await search.boundingBox();
  expect(tabBox?.y ?? Infinity).toBeLessThan(searchBox?.y ?? -Infinity);
  const addressList = dialog.getByRole('list').first();
  const listBox = await addressList.boundingBox();
  expect(listBox).not.toBeNull();
  expect(listBox?.x).toBe(8);
  expect(Math.round((listBox?.x ?? 0) + (listBox?.width ?? 0))).toBe(352);
  await page.locator('#button-close-dialog').click();
  await pill.hover();
  await page.mouse.wheel(100, 0);
  await expect(page.locator('#button-select-email')).toContainText('next');
});

test('focused mailbox search keeps close and clear buttons at usable heights', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('[data-mailbox-open-search]').click();
  await page.locator('#inbox-search-input').fill('GitHub');
  const actions = page.locator('[data-search-actions]');
  for (const label of ['Close', 'Clear']) {
    const button = actions.getByRole('button', { name: label, exact: true });
    await expect(button).toBeVisible();
    expect((await button.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(40);
  }
});

test('message detail toolbar matches the measured floating navigation height', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const nav = page.locator('.bottom-nav-container');
  await expect(nav).toBeVisible();
  const navHeight = (await nav.boundingBox())?.height ?? 0;
  await page.getByText('Your verification code', { exact: true }).first().click();
  const toolbar = page.locator('#button-archive-detail').locator('..');
  await expect(toolbar).toBeVisible();
  expect(Math.abs(((await toolbar.boundingBox())?.height ?? 0) - navHeight)).toBeLessThanOrEqual(1);
});

test('mailbox star and pills align with the message rows and avatar at 360 px', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  const row = page
    .locator('[data-selectable-row]')
    .filter({
      has: page.getByText('Your verification code', { exact: true }),
    })
    .first();
  await row.hover();
  await expect(row.locator('[data-star-btn]')).toHaveCSS('opacity', '1');
  const offsets = await row.evaluate((element) => {
    const bounds = (selector: string) => {
      const part = element.querySelector(selector);
      if (!part) throw new Error(`Missing message row part ${selector}`);
      return part.getBoundingClientRect();
    };
    const avatar = bounds('.flip-card');
    const pills = bounds('.mail-pill-scroll');
    const subject = bounds('[data-mail-subject]');
    const brand = bounds('[data-mail-brand]');
    const preview = bounds('.email-body-preview');
    const star = bounds('[data-star-btn]');
    return {
      avatarCenter: Math.abs((avatar.top + avatar.bottom) / 2 - (brand.top + preview.bottom) / 2),
      pillStart: Math.abs(pills.left - (avatar.left + avatar.width / 2)),
      starCenter: Math.abs((star.top + star.bottom) / 2 - (subject.top + preview.bottom) / 2),
    };
  });
  expect(offsets.pillStart).toBeLessThanOrEqual(1);
  expect(offsets.starCenter).toBeLessThanOrEqual(1);
  expect(offsets.avatarCenter).toBeLessThanOrEqual(1);
});

test('selector read actions follow persisted mailbox state', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.evaluate(async () => {
    await chrome.storage.local.set({
      'archivedEmailsByAddress_demo-inbox-1': [
        { id: 'archived-1', subject: 'Archived', received_at: 1 },
      ],
    });
  });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('#button-open-dropdown').click();
  const menuButton = page.locator('#button-account-menu-demo-inbox-1');
  await menuButton.click();
  const markRead = page.getByRole('button', { name: 'Mark all as read' });
  const markUnread = page.getByRole('button', { name: 'Mark all as unread' });
  await expect(markRead).toBeEnabled();
  await expect(markUnread).toBeDisabled();
  await markRead.click();
  await expect
    .poll(async () =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('readEmails')).readEmails?.[
            'demo.user@example.com_demo-seed-1'
          ]
      )
    )
    .toBe(true);
  await expect
    .poll(async () =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('readEmails')).readEmails?.[
            'demo.user@example.com_archived-1'
          ]
      )
    )
    .toBe(true);
  await menuButton.click();
  await expect(markRead).toBeDisabled();
  await expect(markUnread).toBeEnabled();
  await markUnread.click();
  await expect
    .poll(async () =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('readEmails')).readEmails?.[
            'demo.user@example.com_demo-seed-1'
          ] ?? false
      )
    )
    .toBe(false);
  await expect
    .poll(async () =>
      page.evaluate(
        async () =>
          (await chrome.storage.local.get('readEmails')).readEmails?.[
            'demo.user@example.com_archived-1'
          ] ?? false
      )
    )
    .toBe(false);
});

test('tag dialog settings opens Organize on the tags tab', async ({
  extensionPage: page,
  extensionId,
}) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('#button-open-dropdown').click();
  await page.locator('#button-account-menu-demo-inbox-1').click();
  await page
    .locator('#address-actions-drawer-demo-inbox-1')
    .getByRole('button', { name: 'Add tags' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Set Tags' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Tags', exact: true }).click();
  await expect(page.getByRole('tab', { name: /tags/i })).toHaveAttribute('aria-selected', 'true');
});

test('double-clicking the mailbox pill padding copies the displayed address', async ({
  extensionPage: page,
}) => {
  await dismissFirstRunTour(page);
  await page.evaluate(() => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          copied = value;
        },
        readText: async () => copied,
      },
    });
  });
  const pill = page.locator('.account-selector-outer');
  await pill.dblclick({ position: { x: 50, y: 3 } });
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('demo.user@example.com');
  await expect(page.locator('[data-address-trigger]')).toHaveAttribute('aria-expanded', 'false');
});

for (const language of ['en', 'ar']) {
  test(`mailbox actions fit at 360px with the row collapsed in ${language}`, async ({
    extensionPage: page,
    extensionId,
  }, info) => {
    await dismissFirstRunTour(page);
    await page.setViewportSize({ width: 360, height: 600 });
    await page.evaluate(async (lang) => {
      await chrome.storage.local.set({
        preferredLanguage: lang,
        locale: lang,
        language: lang,
        actionRowCollapsed: true,
      });
    }, language);
    await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
    await expect(page.locator('html')).toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
    const create = page.locator('#button-mailbox-create-address');
    const refresh = page.locator('#footer-contextual-fab');
    const bell = page.locator('#button-account-notifications');
    await expect(create).toBeVisible();
    await expect(refresh).toBeVisible();
    await expect(bell).toHaveCount(0);
    for (const control of [create, refresh]) {
      const bounds = await control.boundingBox();
      expect(bounds?.x).toBeGreaterThanOrEqual(0);
      expect((bounds?.x ?? 360) + (bounds?.width ?? 1)).toBeLessThanOrEqual(360);
    }
    const firstActionFrame = page.evaluate(
      () =>
        new Promise<string | null>((resolve) => {
          const inspect = () => {
            const group = document
              .querySelector('#button-copy-email')
              ?.closest('.mailbox-action-row');
            if (group) resolve(group.getAttribute('data-responsive-button-layout-state'));
            else requestAnimationFrame(inspect);
          };
          requestAnimationFrame(inspect);
        })
    );
    await page.locator('#button-collapse-toggle').press('Enter');
    expect(await firstActionFrame).toBeTruthy();
    await expect(bell).toHaveCount(0);
    await page.screenshot({ path: info.outputPath(`mailbox-actions-${language}-360.png`) });
  });
}

test('the mailbox plus opens a viewport-clamped provider picker and the address label opens with one click', async ({
  extensionPage: page,
  extensionId,
}) => {
  await dismissFirstRunTour(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto(extensionUrl(extensionId, 'popup.html?view=mailbox'));
  await page.locator('[data-address-trigger]').click();
  await expect(page.locator('#account-selector-dialog')).toBeVisible();
  await page.locator('#button-close-dialog').click();
  await expect(page.locator('#account-selector-dialog')).toHaveCount(0);
  await page.locator('#button-mailbox-create-address').click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'New address', exact: true });
  await expect(menu).toBeVisible();
  await expect
    .poll(async () => {
      const rect = await menu.boundingBox();
      return (
        !!rect &&
        rect.x >= 0 &&
        rect.y >= 0 &&
        rect.x + rect.width <= 360 &&
        rect.y + rect.height <= 600
      );
    })
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});
