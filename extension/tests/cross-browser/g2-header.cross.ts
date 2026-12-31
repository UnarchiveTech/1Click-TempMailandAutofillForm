/** Ported from workspace-header. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { click, count, front, gone, goto, keyOn, truthy, until } from './g2-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const HEADER = '[data-workspace-header]';

test(`${BROWSER}: the workspace header keeps search and notifications usable in the rail`, async () => {
  const page = await open(ext, 'app.html', {
    width: 840,
    height: 740,
    legacyDemo: true,
    settings: {
      sidebarCollapsed: false,
      sidebarPosition: 'left',
      uiDensity: 'expanded',
      notificationSettings: { enabled: false, soundEnabled: false, expiryWarningThreshold: 7 },
    },
  });
  await goto(page, 'app.html?view=mailbox');
  const bell = { role: 'button', name: 'Notifications', exact: true, within: HEADER };
  const search = `${HEADER} #inbox-search-input`;
  const filter = `${HEADER} #button-filter`;
  const language = { role: 'button', name: 'Language', exact: true, within: HEADER };
  const theme = { role: 'group', name: 'Theme mode', exact: true, within: HEADER };
  await page.expect(filter, { timeoutMs: 10_000 }).toBeVisible();
  await truthy(
    page,
    `document.querySelector('${HEADER} [data-workspace-brand] img').naturalWidth > 0`,
    'the brand image'
  );
  // The shell scales in on load, so wait for the width to reach the shell's.
  await truthy(
    page,
    `(() => { const h = document.querySelector('${HEADER}');
      return Math.abs(h.getBoundingClientRect().width - h.parentElement.clientWidth) < 0.5; })()`,
    'the header to span the shell'
  );
  const top = await page.boundingBox(HEADER);
  const rail = await page.boundingBox('.sidebar-nav');
  expect(rail.y).toBeGreaterThanOrEqual(top.y + top.height);
  const starts: number[] = [];
  for (const target of [search, filter, language, theme, bell]) {
    starts.push((await page.boundingBox(target)).x);
  }
  expect(starts[0]).toBeGreaterThan(0);
  expect(starts).toEqual([...starts].sort((a, b) => a - b));

  const menu = { role: 'menu', name: 'Filters', exact: true };
  await click(page, filter);
  await page.expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await click(page, search);
  await page.keyboard.type('Your verification code');
  await page.expect('.sidebar-nav').toBeVisible();
  await page.expect(search).toBeFocused();
  await page
    .expect({ text: 'Your verification code', exact: true, within: '[data-mainview]', nth: 0 })
    .toBeVisible();
  await keyOn(page, search, 'Escape');
  await page.expect(search).toHaveValue('');

  await click(page, '.sidebar-nav [data-sidebar-collapse]');
  await page.mouse.move(420, 40);
  await page.expect('.sidebar-nav').toHaveAttribute('data-icon-rail', 'true');
  await page.expect(HEADER).toBeVisible();
  expect(await count(page, '#button-account-notifications')).toBe(1);
  await click(page, bell);
  const panel = { role: 'dialog', name: 'Notifications', exact: true };
  const receive = { role: 'switch', name: 'Receive notifications', within: panel };
  await page.expect(receive).toBeFocused();
  // toBeChecked does not take role=switch.
  await page.expect(receive).toHaveAttribute('aria-checked', 'false');
  await click(page, receive);
  await page.expect(receive).toHaveAttribute('aria-checked', 'true');
  await until(
    async () =>
      JSON.stringify((await ext.storage.get('notificationSettings')).notificationSettings),
    (value) => {
      const s = JSON.parse(value);
      return s.enabled === true && s.soundEnabled === false && s.expiryWarningThreshold === 7;
    },
    'notifications saved'
  );
  await page.keyboard.press('Escape');
  await page.expect({ ...panel, hidden: true }).toHaveCount(0);
  await page.expect(bell).toBeFocused();
  await click(page, bell);
  await page.expect(panel).toBeVisible();
  await page.setViewportSize(680, 740);
  await front(page);
  await gone(page, HEADER);
  await gone(page, '.sidebar-nav');
  await page.expect({ ...panel, hidden: true }).toHaveCount(0);
  await gone(page, '#button-account-notifications');
  await page.close();
});

test(`${BROWSER}: the filter menu saves and manages saved filters`, async () => {
  const page = await open(ext, 'app.html', { width: 840, height: 740, legacyDemo: true });
  await goto(page, 'app.html?view=mailbox');
  const filter = '#button-filter';
  const menu = { role: 'menu', name: 'Filters', exact: true };
  const savedEntry = { role: 'menuitem', name: 'Saved Filters', within: menu };
  await click(page, filter);
  await page.expect(menu).toBeVisible();
  await page.expect({ ...savedEntry, hidden: true }).toHaveCount(0);
  await click(page, { role: 'menuitem', name: /has OTP/i, within: menu });
  await page.expect('#button-menu-save-filter').toBeVisible();
  expect(await count(page, '#button-menu-manage-filters')).toBe(0);
  await click(page, '#button-menu-save-filter');
  await page.fill('#input-save-filter-name', 'Codes only');
  await click(page, '#button-save-filter-confirm');
  await gone(page, '[role="dialog"]');
  await until(
    async () => JSON.stringify((await ext.storage.get('savedSearchFilters')).savedSearchFilters),
    (value) => {
      const list = JSON.parse(value ?? '[]');
      return list.length === 1 && list[0].name === 'Codes only' && list[0].hasOTP === true;
    },
    'the filter saved'
  );
  if (!(await page.find(menu))) await click(page, filter);
  await click(page, savedEntry);
  await page.expect({ role: 'button', name: 'Codes only', exact: true }).toBeVisible();
  expect(await count(page, '#button-menu-save-filter')).toBe(0);
  await click(page, '#button-menu-manage-filters');
  await page.expect({ role: 'dialog' }).toContainText('Codes only');
  await page.close();
});

for (const shell of ['popup', 'sidepanel']) {
  test(`${BROWSER}: ${shell} shows the strip toggle without workspace settings at 360px`, async () => {
    const page = await open(ext, `${shell}.html`, { legacyDemo: true });
    await goto(page, `${shell}.html?view=mailbox`);
    await page.expect('[data-mailbox-open-search]', { timeoutMs: 10_000 }).toBeVisible();
    await page.expect('[data-mailbox-strip-toggle]').toBeVisible();
    expect(await count(page, HEADER)).toBe(0);
    expect(await count(page, '#button-account-notifications')).toBe(0);
    await page.close();
  });
}
