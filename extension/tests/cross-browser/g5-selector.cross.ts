/** Ported from the Playwright spec account-selector-layout. */
import { expect, test } from 'bun:test';
import {
  BROWSER,
  box,
  browserPerFile,
  doubleClick,
  ext,
  focus,
  type Page,
  q,
  rightClick,
  start,
  stored,
  tap,
  truthy,
  until,
} from './g5-kit';

browserPerFile();

const narrow = (path = 'popup.html?view=mailbox', settings: object = {}, height = 640) =>
  start(path, { height, settings });
const html = (page: Page, name: string) =>
  page.evaluate<string | null>(`document.documentElement.getAttribute('${name}')`);
const accent = (page: Page) =>
  page.evaluate<string>(`document.documentElement.style.getPropertyValue('--md-primary')`);
const center = async (page: Page, target: Parameters<typeof box>[1]) => {
  const b = await box(page, target);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** Records the theme the popup had when its first content appeared. */
async function watchFirstContent() {
  await ext.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('#app > *')) return;
      const root = document.documentElement;
      root.dataset.firstPopupTheme = root.dataset.theme ?? '';
      root.dataset.firstPopupAccent = root.style.getPropertyValue('--md-primary');
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
}

test(`${BROWSER}: popup renders its first content with the saved theme and custom accent`, async () => {
  await watchFirstContent();
  try {
    const page = await narrow(undefined, {
      themeMode: 'dark',
      contrastLevel: 'high',
      customColor: '#24a477',
    });
    await page.expect('html').toHaveAttribute('data-first-popup-theme', 'dark-high');
    expect(await html(page, 'data-first-popup-accent')).toMatch(/\S/);
    await page.close();
  } finally {
    await ext.clearInitScripts();
  }
});

test(`${BROWSER}: popup uses the selected inbox accent in its first content`, async () => {
  await watchFirstContent();
  try {
    const page = await narrow(undefined, {
      themeMode: 'light',
      contrastLevel: 'standard',
      customColor: '#8e1443',
      addressColorThemeEnabled: true,
      addressColors: { 'demo-inbox-1': '#036539' },
      activeAddressId: 'demo-inbox-1',
    });
    await page.expect('html').toHaveAttribute('data-first-popup-accent', /^#2c6a45$/i);
    await until(
      () => accent(page),
      (value) => /^#2c6a45$/i.test(value)
    );
    await page.close();
  } finally {
    await ext.clearInitScripts();
  }
});

const PALETTE = '[role="dialog"][aria-label="Command palette"]';
const INPUT = `${PALETTE} input`;
const ANNOUNCE = `${PALETTE} [aria-live="polite"]`;
const textOf = (page: Page, selector: string) =>
  page.evaluate<string>(`${q(selector)}?.textContent ?? ''`);

test(`${BROWSER}: palette distinguishes same-named workflows in announcements`, async () => {
  const page = await narrow('popup.html', {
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
  });
  const opener = { role: 'button', name: 'Open full page', exact: true };
  await page.expect(opener).toBeVisible();
  await focus(page, '[aria-label="Open full page"]');
  await page.keyboard.press('Control+k');
  await page.fill(INPUT, 'Shared workflow');
  await page.expect(ANNOUNCE).toContainText('first.example');
  await page.expect(ANNOUNCE).toContainText('1 of 2');
  await page.press('ArrowDown', INPUT);
  await page.expect(ANNOUNCE).toContainText('second.example');
  await page.expect(ANNOUNCE).toContainText('2 of 2');
  await page.close();
});

test(`${BROWSER}: command palette announces the command selected by arrow keys`, async () => {
  const page = await narrow('popup.html');
  await page.keyboard.press('Control+k');
  await page.expect(INPUT).toBeFocused();
  const active = `${PALETTE} li[data-active="true"] button span`;
  await page.expect(ANNOUNCE).toContainText((await textOf(page, active)).trim());
  const first = await textOf(page, ANNOUNCE);
  await page.press('ArrowDown', INPUT);
  await until(
    () => textOf(page, ANNOUNCE),
    (text) => text !== first
  );
  await page.expect(ANNOUNCE).toContainText((await textOf(page, active)).trim());
  await page.close();
});

test(`${BROWSER}: collapsed mailbox actions can be restored with the keyboard`, async () => {
  const page = await narrow('popup.html', { actionRowCollapsed: true });
  await focus(page, '#button-collapse-toggle');
  await page.keyboard.press('Enter');
  await page.expect('#button-collapse-toggle').toHaveAttribute('aria-pressed', 'true');
  await page.expect('#button-qr-code').toBeVisible();
  await page.close();
});

const fakeClipboard = (page: Page, rejects: boolean) =>
  page.evaluate((fails: boolean) => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          if (fails) throw new Error('Clipboard rejected');
          copied = value;
        },
        readText: async () => copied,
      },
    });
  }, rejects);

test(`${BROWSER}: address copy reports clipboard failure`, async () => {
  const page = await narrow('popup.html');
  await fakeClipboard(page, true);
  const at = await center(page, '[data-address-trigger]');
  await doubleClick(page, at.x, at.y);
  await page.expect({ role: 'alert' }).toHaveText('Failed to copy to clipboard');
  await page.expect({ text: 'Email address copied', exact: true }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: account selector keeps tabs above search and supports the horizontal wheel`, async () => {
  const seed = await narrow();
  const [first] = await stored<Record<string, unknown>[]>(seed, 'addresses');
  await seed.close();
  const page = await narrow(undefined, {
    addresses: [first, { ...first, id: 'demo-inbox-2', address: 'next@example.com' }],
  });
  const pill = '.account-selector-outer';
  const previous = `${pill} #button-prev-address`;
  const next = `${pill} #button-next-address`;
  const opener = `${pill} [data-address-trigger]`;
  const named_ = (text: string) =>
    truthy(
      page,
      `(${q(opener)}.getAttribute('aria-label') || ${q(opener)}.textContent).includes('${text}')`
    );
  await page.expect(previous).toBeDisabled();
  await page.expect(next).toBeEnabled();
  await named_('demo.user@example.com');
  await page
    .expect({ css: `${pill} button button, ${pill} [role="button"] button` })
    .toHaveCount(0);
  expect((await box(page, next)).width).toBeGreaterThanOrEqual(24);
  await focus(page, next);
  await page.keyboard.press('Enter');
  await named_('next@example.com');
  await page.expect(next).toBeDisabled();
  await page.expect(opener).toHaveAttribute('aria-expanded', 'false');
  await focus(page, previous);
  await page.keyboard.press('Space');
  await named_('demo.user@example.com');
  await focus(page, opener);
  await page.keyboard.press('Space');
  await page.expect(opener).toHaveAttribute('aria-expanded', 'true');
  const dialog = '#account-selector-dialog';
  await page.expect(dialog).toBeVisible();
  await truthy(page, `${q(dialog)}.contains(document.activeElement)`);
  await page.keyboard.press('Escape');
  await page.expect(opener).toHaveAttribute('aria-expanded', 'false');
  await page.expect(opener).toBeFocused();
  await tap(page, '#button-open-dropdown');
  await page.expect(dialog).toBeVisible();
  const tab = await box(page, { role: 'tab', name: /live/i, within: dialog });
  const search = await box(page, `${dialog} #account-selector-search`);
  expect(tab.y).toBeLessThan(search.y);
  const list = await box(page, { role: 'list', within: dialog, nth: 0 });
  expect(list.x).toBe(8);
  expect(Math.round(list.x + list.width)).toBe(352);
  await tap(page, '#button-close-dialog');
  await page.expect({ css: dialog }).toHaveCount(0);
  await page.hover(pill);
  await page.mouse.wheel(100, 0);
  await page.expect('#button-select-email').toContainText('next');
  await page.close();
});

test(`${BROWSER}: focused mailbox search keeps close and clear buttons at usable heights`, async () => {
  const page = await narrow();
  await tap(page, '[data-mailbox-open-search]');
  await page.fill('#inbox-search-input', 'GitHub');
  for (const name of ['Close', 'Clear']) {
    const button = { role: 'button', name, exact: true, within: '[data-search-actions]' };
    await page.expect(button).toBeVisible();
    expect((await box(page, button)).height).toBeGreaterThanOrEqual(40);
  }
  await page.close();
});

test(`${BROWSER}: message detail toolbar matches the floating navigation height`, async () => {
  const page = await narrow();
  await page.expect('.bottom-nav-container').toBeVisible();
  const navHeight = (await box(page, '.bottom-nav-container')).height;
  await tap(page, { text: 'Your verification code', exact: true, nth: 0 });
  await page.expect('#button-archive-detail').toBeVisible();
  const height = await page.evaluate<number>(
    `${q('#button-archive-detail')}.parentElement.getBoundingClientRect().height`
  );
  expect(Math.abs(height - navHeight)).toBeLessThanOrEqual(1);
  await page.close();
});

test(`${BROWSER}: mailbox star and pills align with the message rows and avatar at 360 px`, async () => {
  const page = await narrow();
  const row = `[...document.querySelectorAll('[data-selectable-row]')].find((r) => r.textContent.includes('Your verification code'))`;
  await page.hover({ css: '[data-selectable-row]', hasText: 'Your verification code', nth: 0 });
  await truthy(page, `getComputedStyle(${row}.querySelector('[data-star-btn]')).opacity === '1'`);
  const offsets = await page.evaluate<Record<string, number>>(`(() => {
    const element = ${row};
    const bounds = (selector) => element.querySelector(selector).getBoundingClientRect();
    const avatar = bounds('.flip-card'), pills = bounds('.mail-pill-scroll'),
      subject = bounds('[data-mail-subject]'), brand = bounds('[data-mail-brand]'),
      preview = bounds('.email-body-preview'), star = bounds('[data-star-btn]');
    return {
      avatarCenter: Math.abs((avatar.top + avatar.bottom) / 2 - (brand.top + preview.bottom) / 2),
      pillStart: Math.abs(pills.left - (avatar.left + avatar.width / 2)),
      starCenter: Math.abs((star.top + star.bottom) / 2 - (subject.top + preview.bottom) / 2),
    };
  })()`);
  expect(offsets.pillStart).toBeLessThanOrEqual(1);
  expect(offsets.starCenter).toBeLessThanOrEqual(1);
  expect(offsets.avatarCenter).toBeLessThanOrEqual(1);
  await page.close();
});

test(`${BROWSER}: selector read actions follow persisted mailbox state`, async () => {
  const page = await narrow(undefined, {
    'archivedEmailsByAddress_demo-inbox-1': [
      { id: 'archived-1', subject: 'Archived', received_at: 1 },
    ],
  });
  await tap(page, '#button-open-dropdown');
  await tap(page, '#button-account-menu-demo-inbox-1');
  const markRead = { role: 'button', name: 'Mark all as read' };
  const markUnread = { role: 'button', name: 'Mark all as unread' };
  await page.expect(markRead).toBeEnabled();
  await page.expect(markUnread).toBeDisabled();
  const read = async (id: string) =>
    (await stored<Record<string, boolean> | undefined>(page, 'readEmails'))?.[
      `demo.user@example.com_${id}`
    ] ?? false;
  await tap(page, markRead);
  for (const id of ['demo-seed-1', 'archived-1'])
    await until(
      () => read(id),
      (value) => value === true
    );
  await tap(page, '#button-account-menu-demo-inbox-1');
  await page.expect(markRead).toBeDisabled();
  await page.expect(markUnread).toBeEnabled();
  await tap(page, markUnread);
  for (const id of ['demo-seed-1', 'archived-1'])
    await until(
      () => read(id),
      (value) => value === false
    );
  await page.close();
});

test(`${BROWSER}: tag dialog settings opens Organize on the tags tab`, async () => {
  const page = await narrow();
  await tap(page, '#button-open-dropdown');
  await tap(page, '#button-account-menu-demo-inbox-1');
  await tap(page, {
    role: 'button',
    name: 'Add tags',
    within: '#address-actions-drawer-demo-inbox-1',
  });
  const dialog = { role: 'dialog', name: 'Set Tags' };
  await page.expect(dialog).toBeVisible();
  await tap(page, { role: 'button', name: 'Tags', exact: true, within: dialog });
  await page.expect({ role: 'tab', name: /tags/i }).toHaveAttribute('aria-selected', 'true');
  await page.close();
});

test(`${BROWSER}: double-clicking the mailbox pill padding copies the displayed address`, async () => {
  const page = await narrow('popup.html');
  await fakeClipboard(page, false);
  const pill = await box(page, '.account-selector-outer');
  await doubleClick(page, pill.x + 50, pill.y + 3);
  await until(
    async (): Promise<string> => page.evaluate(() => navigator.clipboard.readText()),
    (text) => text === 'demo.user@example.com'
  );
  await page.expect('[data-address-trigger]').toHaveAttribute('aria-expanded', 'false');
  await page.close();
});

for (const language of ['en', 'ar']) {
  test(`${BROWSER}: mailbox actions fit at 360px with the row collapsed in ${language}`, async () => {
    const page = await narrow(
      undefined,
      { preferredLanguage: language, locale: language, language, actionRowCollapsed: true },
      600
    );
    await page.expect('html').toHaveAttribute('dir', language === 'ar' ? 'rtl' : 'ltr');
    await page.expect('#button-mailbox-create-address').toBeVisible();
    await page.expect('#footer-contextual-fab').toBeVisible();
    await page.expect({ css: '#button-account-notifications' }).toHaveCount(0);
    for (const control of ['#button-mailbox-create-address', '#footer-contextual-fab']) {
      const bounds = await box(page, control);
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
    }
    await page.evaluate(() => {
      const inspect = () => {
        const group = document.querySelector('#button-copy-email')?.closest('.mailbox-action-row');
        if (group)
          (window as Window & { __firstFrame?: string | null }).__firstFrame = group.getAttribute(
            'data-responsive-button-layout-state'
          );
        else requestAnimationFrame(inspect);
      };
      requestAnimationFrame(inspect);
    });
    await focus(page, '#button-collapse-toggle');
    await page.keyboard.press('Enter');
    await truthy(page, 'window.__firstFrame !== undefined');
    expect(await page.evaluate<string>('window.__firstFrame')).toBeTruthy();
    await page.expect({ css: '#button-account-notifications' }).toHaveCount(0);
    await page.close();
  });
}

test(`${BROWSER}: the mailbox plus opens a clamped provider picker; the address opens with one click`, async () => {
  const page = await narrow(undefined, {}, 600);
  await tap(page, '[data-address-trigger]');
  await page.expect('#account-selector-dialog').toBeVisible();
  await tap(page, '#button-close-dialog');
  await page.expect({ css: '#account-selector-dialog' }).toHaveCount(0);
  await rightClick(page, '#button-mailbox-create-address');
  const menu = { role: 'menu', name: 'New address', exact: true };
  await page.expect(menu).toBeVisible();
  await until(
    () => box(page, menu),
    (r) => r.x >= 0 && r.y >= 0 && r.x + r.width <= 360 && r.y + r.height <= 600
  );
  await page.keyboard.press('Escape');
  await page.expect(menu).toHaveCount(0);
  await page.close();
});
