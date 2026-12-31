/**
 * Ported from the Playwright specs shortcut-dialog-columns,
 * automation-dialog-columns, identity-dialog, email-table-scrolling and
 * sidebar-management.
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { PageTarget, TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import en from '../../src/locales/en.json' with { type: 'json' };
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(60_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

/** How many grid columns the first visible match of a selector has. */
const columns = (page: TestExtensionPage, selector: string) =>
  page.evaluate<number>(
    `getComputedStyle([...document.querySelectorAll(${JSON.stringify(selector)})]
      .find((e) => e.checkVisibility())).gridTemplateColumns.split(' ').length`
  );

async function until(page: TestExtensionPage, expression: string) {
  const deadline = Date.now() + 5000;
  while (!(await page.evaluate<boolean>(expression))) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${expression}`);
    await Bun.sleep(100);
  }
}

for (const width of [360, 1440]) {
  const narrow = width === 360;
  const height = narrow ? 600 : 900;

  test(`${BROWSER}: shortcut help adjusts columns at ${width}`, async () => {
    const page = await open(ext, `${narrow ? 'popup' : 'app'}.html?view=mailbox`, {
      width,
      height,
    });
    await page.expect('[data-mailbox-open-search]').toBeVisible();
    await page.keyboard.press('?');
    await page.expect('.shortcut-sheet-grid').toBeVisible();
    const count = await columns(page, '.shortcut-sheet-grid');
    if (narrow) expect(count).toBe(1);
    else expect(count).toBeGreaterThanOrEqual(2);
    await page.close();
  });

  test(`${BROWSER}: rule editors fit their width at ${width}`, async () => {
    const page = await open(ext, narrow ? 'popup.html?view=automation' : 'app.html', {
      width,
      height,
    });
    const manager = { role: 'dialog', name: 'Automation', exact: true };
    const within: PageTarget | undefined = narrow ? undefined : manager;
    const scope = within ? { within } : {};
    if (!narrow) {
      await page.click('[data-sidebar-destination="automation"]');
      await page.click({ role: 'tab', name: /^Mailbox rules/, ...scope });
    }
    const add = { role: 'button', name: 'Add rule', exact: true, nth: 'first', ...scope } as const;
    const gridShown = `[...document.querySelectorAll('.rule-field-grid')].some((e) => e.checkVisibility())`;
    await page.click(add);
    await until(page, gridShown);
    expect(await columns(page, '.rule-field-grid')).toBe(narrow ? 1 : 3);
    await page.keyboard.press('Escape');
    await page.click({ role: 'tab', name: /^Site rules/, ...scope });
    await page.click(add);
    await until(page, gridShown);
    expect(await columns(page, '.rule-field-grid')).toBe(narrow ? 1 : 3);
    await page.close();
  });
}

test(`${BROWSER}: the identity editor offers Reset changes after an edit`, async () => {
  const page = await open(ext, 'sidepanel.html?view=autofill', {
    width: 1600,
    height: 1000,
    settings: {
      identities: [
        {
          id: 'e2e-identity-1',
          name: 'Demo Profile',
          firstNames: 'Demo',
          lastNames: 'User',
          useRandomPassword: true,
          isDefault: true,
          createdAt: Date.now(),
        },
      ],
      selectedIdentityId: 'e2e-identity-1',
    },
  });
  await page.expect({ role: 'tab', name: 'Identities' }, { timeoutMs: 10_000 }).toBeVisible();
  await page.click({ role: 'button', name: 'Edit Identity', nth: 'first' });
  await page.expect('#edit-identity-name').toBeVisible();
  await page.fill('#edit-identity-name', 'Changed Profile');
  // By text: ExtKitJS names this button after its tooltip, not what it shows.
  await page.expect({ role: 'button', hasText: 'Reset changes' }).toBeVisible();
  await page.close();
});

for (const view of ['popup', 'sidepanel']) {
  test(`${BROWSER}: wide email table controls work in ${view}`, async () => {
    const page = await open(ext, `${view}.html?view=mailbox`, {
      height: 640,
      settings: {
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
      },
    });
    await page.click('#email-button-wide-table', { timeoutMs: 10_000 });
    const table = { role: 'region', name: en.emailRendering.scrollTable };
    const right = { role: 'button', name: en.emailRendering.scrollTableRight };
    const left = { role: 'button', name: en.emailRendering.scrollTableLeft };
    await page.expect(table, { timeoutMs: 10_000 }).toBeVisible();
    const cell = { css: 'td', within: table, nth: 'first' } as const;
    await page.expect(cell).toHaveText('First column');
    await page.expect(cell).not.toHaveAttribute('onclick');
    await page.expect(right).toHaveCount(1);
    await page.expect(left).toHaveCount(1);
    // The table sits in the message's shadow root, so the page script walks to it.
    const region = `(() => {
      const roots = [document];
      while (roots.length) {
        const root = roots.pop();
        const found = root.querySelector('[aria-label=${JSON.stringify(en.emailRendering.scrollTable)}]');
        if (found) return found;
        for (const e of root.querySelectorAll('*')) if (e.shadowRoot) roots.push(e.shadowRoot);
      }
    })()`;
    await page.click(right);
    await until(page, `${region}.scrollLeft > 0`);
    await page.click(left);
    await until(page, `${region}.scrollLeft === 0`);
    await page.evaluate(`${region}.focus()`);
    await page.keyboard.press('ArrowRight');
    await until(page, `${region}.scrollLeft > 0`);
    expect(await page.evaluate<number>('document.documentElement.scrollWidth')).toBeLessThanOrEqual(
      360
    );
    // Physical arrow directions also work for a right-to-left table.
    await page.evaluate(`(() => { const t = ${region}; t.dir = 'rtl'; t.scrollLeft = 0; })()`);
    await page.click(left);
    await until(page, `${region}.scrollLeft < 0`);
    await page.click(right);
    await until(page, `${region}.scrollLeft === 0`);
    await page.close();
  });
}

test(`${BROWSER}: Automation from the icon rail edits in one dialog and guards dirty rules`, async () => {
  const page = await open(ext, 'app.html?view=mailbox', { width: 1200, height: 840 });
  const collapse = '[data-sidebar-collapse]';
  await page.expect(collapse).toBeVisible();
  const expanded = () =>
    page.evaluate<string>(`document.querySelector('${collapse}').getAttribute('aria-expanded')`);
  if ((await expanded()) === 'false') {
    await page.click(collapse);
    await page.expect(collapse).toHaveAttribute('aria-expanded', 'true');
  }
  await page.click(collapse);
  const rail = 'aside.sidebar-nav';
  await page.expect({ role: 'button', name: 'Expand sidebar', within: rail }).toBeVisible();
  const opener = { role: 'button', name: 'Automation', exact: true, within: rail };
  await page.click(opener, { real: true });

  const dialog = { role: 'dialog', name: 'Automation', exact: true };
  const rules = { role: 'tab', name: /^Mailbox rules/, within: dialog };
  await page.click(rules);
  await page.click({ role: 'button', name: 'Add rule', exact: true, within: dialog, nth: 'first' });
  const match = { role: 'textbox', name: 'Match text', exact: true, within: dialog };
  await page.fill(match, 'alerts@example.test');
  await page.expect({ role: 'dialog' }).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.expect({ text: 'Discard unsaved changes?', within: dialog }).toBeVisible();
  await page.click({ role: 'button', name: 'Keep editing', exact: true, within: dialog });
  await page.expect(match).toHaveValue('alerts@example.test');

  await page.setViewportSize(720, 820);
  await page.expect(dialog).toBeVisible();
  await page.expect(match).toHaveValue('alerts@example.test');
  await page.setViewportSize(1200, 840);
  await page.click({ role: 'button', name: 'Back', exact: true, within: dialog });
  await page.click({ role: 'button', name: 'Discard changes', exact: true, within: dialog });
  await page.expect(rules).toBeVisible();
  await page.keyboard.press('Escape');
  await page.expect(dialog).toHaveCount(0);
  await page.expect(opener).toBeFocused();
  await page.close();
});

test(`${BROWSER}: Organize keeps the Labels tab and search after an inline edit`, async () => {
  const page = await open(ext, 'app.html', { width: 1200, height: 840 });
  await page.click('[data-sidebar-destination="organize"]', { timeoutMs: 10_000 });
  const dialog = { role: 'dialog', name: 'Organize', exact: true };
  const labels = { role: 'tab', name: /^Labels/, within: dialog };
  const button = (name: string) => ({ role: 'button', name, exact: true, within: dialog });
  await page.click(labels);
  await page.click(button('New label'));
  await page.fill({ css: '[placeholder="New label name"]', within: dialog }, 'Updates');
  await page.click(button('Save'));

  const search = { role: 'textbox', name: 'Search labels…', exact: true, within: dialog };
  await page.fill(search, 'Update');
  await page.click(button('Rename'));
  await page.expect({ role: 'dialog' }).toHaveCount(1);
  await page.fill(
    { role: 'textbox', name: 'Rename', exact: true, within: dialog },
    'Updates and news'
  );
  await page.click(button('Save'));
  await page.expect({ text: 'Updates and news', exact: true, within: dialog }).toBeVisible();
  await page.expect(labels).toHaveAttribute('aria-selected', 'true');
  await page.expect(search).toHaveValue('Update');
  await page.close();
});
