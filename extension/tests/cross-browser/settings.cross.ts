/**
 * Ported from the Playwright specs settings-search, mail-provider-settings,
 * demo-toggle-concurrency and otp-auto-copy (the unlisted sender).
 */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(60_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const SEARCH = { role: 'textbox', name: 'Search settings' };
const RESULTS = { role: 'listbox', name: 'Search settings' };
const NO_SIDEWAYS_SCROLL = 'document.documentElement.scrollWidth <= innerWidth';

async function openSettings(query: string) {
  const page = await open(ext, 'popup.html?view=settings');
  await page.waitFor('.settings-scroll', { timeoutMs: 10_000 });
  await page.click(SEARCH, { real: true });
  await page.fill(SEARCH, query);
  return page;
}

test(`${BROWSER}: settings search shows results and Enter goes to the match`, async () => {
  const page = await openSettings('language');
  const row = { role: 'option', name: /Language/, within: RESULTS };
  await page.expect(RESULTS).toBeVisible();
  await page.expect(row).toBeVisible();
  await page.press('ArrowDown', SEARCH);
  await page.expect(row).toHaveAttribute('aria-selected', 'true');
  await page.press('Enter', SEARCH);
  await page.expect(SEARCH).toHaveValue('');
  await page.expect('#setting-language').toHaveAttribute('class', /animate-pulse-highlight/);
  await page.click(SEARCH, { real: true });
  await page.expect({ text: 'Recent searches' }).toBeVisible();
  await page.expect({ role: 'button', name: 'language', nth: 'first' }).toBeVisible();
  await page.close();
});

test(`${BROWSER}: settings search says when nothing matches`, async () => {
  const page = await openSettings('zzz-no-such-setting');
  await page.expect({ text: 'No matching settings found' }).toBeVisible();
  expect(await page.count({ role: 'option' })).toBe(0);
  await page.close();
});

test(`${BROWSER}: Escape in settings search leaves Settings`, async () => {
  const page = await openSettings('language');
  await page.expect(RESULTS).toBeVisible();
  await page.press('Escape', SEARCH);
  await page.expect('.settings-scroll').toBeHidden();
  await page.close();
});

test(`${BROWSER}: provider settings keep their selection and can be checked at 360px`, async () => {
  const page = await open(ext, 'popup.html?view=mailProvider');
  const check = { role: 'button', name: 'Check selected provider' };
  await page
    .expect({ role: 'combobox', name: 'Select mail provider' }, { timeoutMs: 10_000 })
    .toBeVisible();
  await page.expect(check).toBeVisible();
  await page.click({ text: 'Provider details', exact: true });
  await page.expect('.provider-overview').toContainText('https://');
  expect(await page.evaluate<boolean>(NO_SIDEWAYS_SCROLL)).toBe(true);
  await page.click(check);
  await page.expect('.provider-overview', { timeoutMs: 15_000 }).toContainText(/Checked/);
  await page.close();
});

// The selection is empty until it loads; drawing then used to crash the page.
test(`${BROWSER}: provider settings survive a slow load of the selected provider`, async () => {
  // Holds back storage reads of the selection, so the page draws without it.
  await ext.addInitScript(() => {
    type Local = { get: (keys: unknown) => Promise<unknown> };
    type Api = { storage?: { local?: Local } };
    const scope = globalThis as unknown as { browser?: Api; chrome?: Api };
    const local = (scope.browser ?? scope.chrome)?.storage?.local;
    if (!local) return;
    const get = local.get.bind(local);
    local.get = async (keys: unknown) => {
      if (JSON.stringify(keys ?? '').includes('selectedProvider'))
        await new Promise((resolve) => setTimeout(resolve, 1500));
      return get(keys);
    };
  });
  try {
    const page = await open(ext, 'popup.html?view=mailProvider');
    await page
      .expect({ role: 'combobox', name: 'Select mail provider' }, { timeoutMs: 15_000 })
      .toBeVisible();
    await page.expect({ text: 'Something went wrong' }).toHaveCount(0);
    await page.close();
  } finally {
    await ext.clearInitScripts();
  }
});

test(`${BROWSER}: provider comparison fits the mailbox split pane`, async () => {
  const page = await open(ext, 'app.html?view=mailbox', {
    width: 1200,
    height: 800,
    settings: { splitPaneCollapsed: false },
  });
  const create = '#button-mailbox-create-address';
  await page.waitFor(create);
  const box = await page.boundingBox(create);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
  await page.click({ role: 'button', name: 'Mail Provider Settings', exact: true });
  await page.expect({ role: 'combobox', name: 'Select mail provider' }).toBeVisible();
  await page.expect('[data-address-trigger]').toBeVisible();
  const compare = { text: 'Compare other providers', exact: true };
  await page.expect(compare).toBeVisible();
  // The first card beside the "Compare other providers" heading.
  const cardShown = `[...document.querySelectorAll('*')].find((e) =>
    !e.children.length && e.textContent.trim() === 'Compare other providers')
    .parentElement.querySelector('article').checkVisibility({ visibilityProperty: true })`;
  expect(await page.evaluate<boolean>(cardShown)).toBe(false);
  await page.click(compare);
  const deadline = Date.now() + 4000;
  while (!(await page.evaluate<boolean>(cardShown)) && Date.now() < deadline) await Bun.sleep(100);
  expect(await page.evaluate<boolean>(cardShown)).toBe(true);
  expect(await page.evaluate<boolean>(NO_SIDEWAYS_SCROLL)).toBe(true);
  await page.close();
});

test(`${BROWSER}: a custom instance can be edited and removed after confirming`, async () => {
  const page = await open(ext, 'popup.html?view=mailProvider', {
    height: 640,
    settings: {
      selectedProvider: 'burner',
      customInstances_burner: [
        {
          id: 'custom_burner_test',
          name: 'custom-test',
          displayName: 'Custom test',
          apiUrl: 'https://example.com/v2',
          isCustom: true,
        },
      ],
    },
  });
  const address = { text: 'https://example.com/v2', exact: true };
  await page.expect(address).toBeVisible();
  await page.click({ role: 'button', name: 'Edit', exact: true });
  await page
    .expect({ role: 'textbox', name: 'Instance Name', exact: true })
    .toHaveValue('Custom test');
  await page.click({ role: 'button', name: 'Cancel', exact: true });
  await page.click({ role: 'button', name: 'Remove', exact: true });
  const dialog = { role: 'dialog', name: 'Remove', exact: true };
  await page.expect(dialog).toContainText('Custom test');
  await page.click({ role: 'button', name: 'Remove', exact: true, within: dialog });
  await page.expect(address).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: demo mode cannot be toggled again while it is switching`, async () => {
  const page = await open(ext, 'app.html?view=settings');
  const toggle = { role: 'switch', name: 'Demo mode', exact: true };
  await page.expect(toggle).toBeVisible();
  // Holds the write that enters demo mode until the test releases it.
  await page.evaluate(`(() => {
    const local = (globalThis.browser ?? chrome).storage.local;
    const original = local.set.bind(local);
    const pending = new Promise((resolve) => { window.releaseDemoWrite = resolve; });
    local.set = async (items) => {
      if ('demoModeSession_v1' in items) await pending;
      return original(items);
    };
  })()`);
  await page.click(toggle);
  await page.expect(toggle).toBeDisabled();
  await page.evaluate('window.releaseDemoWrite()');
  // Entering demo mode starts the product tour over the mailbox.
  await page.click({ role: 'button', name: 'Skip tour', exact: true }, { timeoutMs: 20_000 });
  await page.expect('[data-demo-exit]', { timeoutMs: 20_000 }).toBeVisible();
  await page.goto('app.html?view=settings');
  await page.expect(toggle, { timeoutMs: 10_000 }).toHaveAttribute('aria-checked', 'true');
  await page.expect(toggle, { timeoutMs: 20_000 }).toBeEnabled();
  await page.close();
});

const simulate = async (page: TestExtensionPage) => {
  await page.click({ role: 'button', name: /Simulate new mail/i }, { timeoutMs: 10_000 });
};

test(`${BROWSER}: a code from an unlisted sender is not copied`, async () => {
  const page = await open(ext, 'app.html?view=settings', {
    width: 900,
    height: 700,
    legacyDemo: true,
    settings: { otpAutoCopyList: ['apple.com'], demoReceiveIndex: 0 },
  });
  await ext.clipboard.write('');
  await simulate(page);
  await page.expect({ text: 'Demo message received', nth: 'last' }).toBeVisible();
  // A copy would trail the toast; give it time to land before asserting absence.
  await Bun.sleep(1000);
  expect(await ext.clipboard.read()).not.toBe('482901');
  await page.expect({ text: 'OTP copied to clipboard' }).toHaveCount(0);
  await page.close();
});

test(`${BROWSER}: the toast for a copied code does not show the code`, async () => {
  const page = await open(ext, 'app.html?view=settings', {
    width: 900,
    height: 700,
    legacyDemo: true,
    settings: { otpAutoCopyList: ['github.com'], demoReceiveIndex: 0 },
  });
  await simulate(page);
  const toast = { text: 'OTP copied to clipboard', nth: 'last' } as const;
  await page.expect(toast, { timeoutMs: 10_000 }).toBeVisible();
  expect(await page.text(toast)).not.toContain('482901');
  await page.close();
});
