/** Ported from the Playwright spec settings-organization (screenshots not ported). */
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import type { TestExtensionHandle, TestExtensionPage } from 'extkitjs';
import { run, until } from './appearance-kit';
import { BROWSER, launch, open } from './launch';

setDefaultTimeout(90_000);

let ext: TestExtensionHandle;

beforeAll(async () => {
  ext = await launch();
});

afterAll(async () => {
  await ext?.close();
});

const section = (name: string) => `section[data-settings-section="${name}"]`;
const AUTOFILL = { role: 'switch', name: 'Autofill feature', exact: true };

function scrollToStart(page: TestExtensionPage, selector: string) {
  return run(
    page,
    (css: string) => {
      document.querySelector(css)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    },
    selector
  );
}

const current = (page: TestExtensionPage, tab: string) =>
  page.expect(`[data-spy-id="${tab}"]`).toHaveAttribute('aria-current', 'true');

test(`${BROWSER}: settings groups keep their controls and the vault stays usable with autofill off`, async () => {
  const page = await open(ext, 'popup.html?view=settings');
  const inside = (name: string, css: string) => page.expect(`${section(name)} ${css}`);
  await inside('privacy', '#setting-autocopy').toHaveCount(1);
  await inside('privacy', '#setting-vault-lock').toHaveCount(1);
  await inside('privacy', '[data-virus-total-settings]').toHaveCount(1);
  await inside('verification', '#setting-verification-time-limit').toHaveCount(1);
  await inside('reading', '#setting-subpage-toolbar').toHaveCount(1);
  const label = (name: string, text: string) =>
    ({ text, exact: true, within: section(name), nth: 'first' }) as const;
  await page.expect(label('reading', 'Email Preview Style')).toBeVisible();
  await page.expect(label('mail', 'Auto-Refresh Interval')).toBeVisible();
  await inside('mail', '#setting-mail-retention').toHaveCount(1);
  await page.click(AUTOFILL);
  await page.expect(AUTOFILL).toHaveAttribute('aria-checked', 'false');
  const vault = `${section('privacy')} #setting-vault-lock`;
  expect(
    await run(page, (css: string) => !!document.querySelector(css)?.closest('[inert]'), vault)
  ).toBe(false);
  await page
    .expect({ role: 'button', name: 'Master Password', exact: true, within: vault })
    .toBeEnabled();
  await inside('autofill', '.autofill-options[inert]').toHaveCount(1);
  await page.close();
});

test(`${BROWSER}: search finds the vault itself and offers no unrelated group toggle`, async () => {
  const page = await open(ext, 'popup.html?view=settings');
  const input = { role: 'textbox', name: 'Search settings' };
  await page.click(input, { real: true });
  await page.fill(input, 'vault');
  const results = { role: 'listbox', name: 'Search settings' };
  const option = (name: RegExp) => ({ role: 'option', name, within: results });
  await page.expect(results).toBeVisible();
  await page.expect(option(/Vault Security/)).toBeVisible();
  await page.expect(option(/Filling Behavior/)).toHaveCount(0);
  await page.expect(option(/Smart notifications/)).toHaveCount(0);
  await page.expect({ role: 'switch', within: results }).toHaveCount(0);
  await page.fill(input, 'Renewal failure behavior');
  await page.expect(option(/Address Behaviour/)).toBeVisible();
  await page.expect({ role: 'switch', within: results }).toHaveCount(0);
  await page.click(input, { real: true });
  await page.fill(input, 'Voice search button');
  const quick = { role: 'switch', name: 'Voice search button', within: results };
  await page.expect(quick).toBeVisible();
  await page.click(quick);
  await page
    .expect({ role: 'switch', within: '#setting-search-voice' })
    .toHaveAttribute('aria-checked', 'false');
  await page.close();
});

for (const [width, height, shell] of [
  [360, 600, 'popup'],
  [1440, 900, 'app'],
] as const) {
  test(`${BROWSER}: section tracking and card layout at ${width}`, async () => {
    const page = await open(ext, `${shell}.html?view=settings`, { width, height });
    await page.expect('[data-spy-id]').toHaveCount(6);
    // Six tabs cover every section: [section, the tab that stays active for it].
    for (const [id, tab] of [
      ['appearance', 'appearance'],
      ['mail', 'mail'],
      ['verification', 'mail'],
      ['reading', 'mail'],
      ['autofill', 'autofill'],
      ['privacy', 'privacy'],
    ]) {
      await scrollToStart(page, section(id));
      await current(page, tab);
    }
    await page.expect(AUTOFILL).toHaveCount(1);
    if (width === 1440) {
      const cardHeight = await run<number>(page, () => {
        const card = document
          .querySelector('[aria-label="Autofill feature"]')
          ?.closest('[data-settings-card]');
        return card?.getBoundingClientRect().height ?? Infinity;
      });
      expect(cardHeight).toBeLessThan(220);
    }
    await page.click('[data-spy-id="mail"]');
    await until(
      () =>
        run<number>(page, () => {
          const element = document.querySelector('[data-settings-section="mail"]');
          const root = element?.closest('.settings-scroll');
          if (!element || !root) return 1e9;
          return Math.abs(element.getBoundingClientRect().top - root.getBoundingClientRect().top);
        }),
      (offset) => offset < 20
    );
    await page.close();
  });
}

test(`${BROWSER}: shared section navigation still tracks Activity`, async () => {
  const page = await open(ext, 'popup.html?view=analytics');
  const target = '#activity-section-performance';
  await page.expect(target).toBeVisible();
  await scrollToStart(page, target);
  await current(page, 'performance');
  await page.close();
});

for (const locale of ['de', 'ar']) {
  test(`${BROWSER}: reading controls fit the ${locale} popup`, async () => {
    const page = await open(ext, 'popup.html?view=settings', {
      settings: { locale, preferredLanguage: locale },
    });
    const reading = '[data-settings-section="reading"]';
    await page.expect(reading).toBeVisible();
    await scrollToStart(page, reading);
    await current(page, 'mail');
    expect(
      await run(
        page,
        (css: string) => {
          const element = document.querySelector(css);
          return !!element && element.scrollWidth <= element.clientWidth;
        },
        reading
      )
    ).toBe(true);
    const selected = await until(
      () =>
        run<{ text: string; fits: boolean } | null>(page, () => {
          const box = document.querySelectorAll(
            '[data-settings-section="reading"] [role="combobox"], [data-settings-section="reading"] select'
          )[1];
          const span = box?.querySelector('span');
          if (!span) return null;
          return {
            text: span.textContent?.trim() ?? '',
            fits: span.scrollWidth <= span.clientWidth + 1,
          };
        }),
      (value) => !!value?.text
    );
    expect(selected?.fits).toBe(true);
    await page.close();
  });
}
