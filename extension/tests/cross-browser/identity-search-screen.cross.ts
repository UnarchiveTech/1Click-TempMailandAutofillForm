/** The Identities search screen, in both browsers. Ported from `identity-search-screen.e2e.ts`. */
import { afterAll, beforeAll, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle } from 'extkitjs';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(60_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

test(`${BROWSER}: clicking the Addresses search bar opens a search screen that closes cleanly`, async () => {
  const page = await open(ext, 'popup.html');
  await page.evaluate(
    "(globalThis.browser ?? chrome).runtime.sendMessage({ type: 'createAddress', provider: 'guerrilla' })"
  );
  await page.goto('popup.html?view=identities');
  const search = '[data-identity-search] input';
  const tabs = { role: 'tab', name: 'Identities' };
  const bottomBar = '.bottom-nav-container';
  const back = { role: 'button', name: 'Back', within: '[data-identity-search]' };

  await page.expect(tabs, { timeoutMs: 10_000 }).toBeVisible();
  await page.expect(back).toBeHidden();
  await page.expect(bottomBar).toBeVisible();

  // Focus alone, as from the Tab key, leaves the page as it is.
  await page.focus(search);
  await page.expect(search).toBeFocused();
  await Bun.sleep(500);
  await page.expect(back).toBeHidden();
  await page.expect(bottomBar).toBeVisible();
  await page.evaluate(`document.querySelector('${search}').blur()`);

  await page.click(search, { real: true });
  await page.expect(back).toBeVisible();
  await page.expect(tabs).toBeHidden();
  await page.expect(bottomBar).toBeHidden();
  await page.fill(search, 'nothing-matches-this');

  await page.keyboard.press('Escape');
  await page.expect(back).toBeHidden();
  await page.expect(tabs).toBeVisible();
  await page.expect(bottomBar).toBeVisible();
  await page.expect(search).toHaveValue('');

  // The back button does the same, and the screen can be opened again.
  await page.click(search, { real: true });
  await page.click(back, { real: true });
  await page.expect(back).toBeHidden();
  await page.expect(tabs).toBeVisible();
  await page.close();
});
