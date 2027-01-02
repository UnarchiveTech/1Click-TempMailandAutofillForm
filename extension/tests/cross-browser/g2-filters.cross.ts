/** Ported from organize-new-filter. */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { click, focus, goto, truthy } from './g2-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);
let ext: TestExtensionHandle;
beforeAll(async () => {
  ext = await launch();
});
afterAll(async () => {
  await ext?.close();
});

const DIALOG = { role: 'dialog', name: 'Organize', exact: true };
const inDialog = (role: string, name: string | RegExp) => ({
  role,
  name,
  exact: true,
  within: DIALOG,
});
const HEADING = inDialog('heading', 'Filter name');
const ALERT = `[role="dialog"] [role="alert"]`;

async function organize(uiDensity?: string) {
  const page = await open(ext, 'app.html', {
    width: 1440,
    height: 900,
    settings: uiDensity ? { uiDensity } : {},
  });
  await goto(page, 'app.html?view=mailbox');
  await click(page, '[data-sidebar-destination="organize"]');
  await page.expect(DIALOG, { timeoutMs: 10_000 }).toBeVisible();
  return page;
}

test(`${BROWSER}: the sidebar creates a saved filter and does not reopen it`, async () => {
  const page = await organize('expanded');
  const tab = { role: 'tab', name: /^Filters/, within: DIALOG };
  await click(page, tab);
  await page.expect(tab).toHaveAttribute('aria-selected', 'true');
  await click(page, inDialog('button', 'New filter'));
  await page.expect(HEADING).toBeVisible();
  await page.expect({ role: 'dialog' }).toHaveCount(1);
  await page.fill('#edit-filter-name', 'Github notices');
  await page.fill('#edit-filter-q', 'Github');
  await click(page, inDialog('button', 'Save'));
  await page.expect({ text: 'Github notices', exact: true, within: DIALOG }).toBeVisible();
  await click(page, inDialog('button', 'Close'));
  await page.expect({ ...DIALOG, hidden: true }).toHaveCount(0);
  await click(page, '[data-sidebar-destination="mailbox"]');
  await click(page, '[data-sidebar-destination="organize"]');
  await page.expect(DIALOG).toBeVisible();
  await page.expect({ ...HEADING, hidden: true }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: a saved filter opens from its own keyboard shortcut`, async () => {
  const page = await organize();
  await click(page, { role: 'tab', name: /^Filters/, within: DIALOG });
  await click(page, inDialog('button', 'New filter'));
  await page.fill('#edit-filter-name', 'Github notices');
  await page.fill('#edit-filter-q', 'Github');
  const recorder = '#edit-filter-shortcut';
  await focus(page, recorder);
  const taken = 'Those keys are already in use.';
  // An app shortcut and a plain letter are both refused.
  await page.keyboard.press('Alt+Shift+D');
  await page.expect(ALERT).toHaveText(taken);
  // So is a key the browser holds for one of AltBox's own commands.
  await page.keyboard.press('Alt+Shift+G');
  // Where the browser could not assign it (Chrome on Linux), it is refused as a system key instead.
  const held = await page.evaluate<boolean>(
    `(globalThis.browser ?? chrome).commands.getAll().then((all) => all.some((c) => c.shortcut === 'Alt+Shift+N' || c.shortcut === '⌥⇧N'))`
  );
  await page.keyboard.press('Alt+Shift+N');
  if (held) await page.expect(ALERT).toHaveText(taken);
  else await page.expect(ALERT).toContainText('Use Alt');
  await page.keyboard.press('g');
  await page.expect(ALERT).toContainText('Use Alt');
  await page.keyboard.press('Alt+Shift+G');
  await page.expect(recorder).toContainText('G');
  await truthy(
    page,
    `document.querySelector('${ALERT}').textContent.trim() === ''`,
    'the alert to clear'
  );
  await click(page, inDialog('button', 'Save'));
  await page.expect('[role="dialog"] kbd').toContainText('G');
  await click(page, inDialog('button', 'Close'));
  await click(page, '[data-sidebar-destination="mailbox"]');
  await click(page, '[data-sidebar-destination="addresses"]');
  await page.expect({ css: 'header input', nth: 0 }).toBeVisible();
  await page.keyboard.press('Alt+Shift+G');
  await page.expect({ css: 'header input', nth: 0 }).toHaveValue('Github');
  expect(await page.find(DIALOG)).toBe(false);
  await page.close();
});
