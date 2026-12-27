import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from './fixtures';
import { extensionUrl } from './preview-harness';

const ROOT = join(import.meta.dirname, '../..');
const LANGUAGES = ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh'] as const;

test('the language menu renders both spaces around the separator in every locale', async ({
  extensionPage: page,
  extensionId,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 360, height: 600 });
  for (const language of LANGUAGES) {
    await page.evaluate(async (code) => {
      await chrome.storage.local.set({ locale: code, preferredLanguage: code });
    }, language);
    await page.goto(extensionUrl(extensionId, 'popup.html?view=settings'));
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await page.locator('#setting-language button[aria-haspopup="listbox"]').click();
    const names = await page
      .getByRole('listbox')
      .getByRole('option')
      .evaluateAll((options) =>
        options.map((option) => option.querySelector('bdi')?.parentElement?.textContent ?? '')
      );
    const translated = names.filter((name) => name.includes('|'));
    expect(translated.length).toBeGreaterThan(0);
    for (const name of translated) expect(name).toMatch(/\S \| \S/u);
  }
});

test('packed locale dictionaries and the English fallback load across every UI shell', async ({
  extensionPage: page,
  extensionId,
  extensionBuildPath,
}) => {
  // The same browser context checks all 24 shell and locale combinations.
  test.setTimeout(180_000);
  const chunks = readdirSync(join(extensionBuildPath, 'chunks'));
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  for (const shell of ['popup', 'sidepanel', 'app']) {
    for (const language of LANGUAGES) {
      const source = JSON.parse(readFileSync(join(ROOT, `src/locales/${language}.json`), 'utf8'));
      // English is statically linked into the shared UI bundle for startup.
      await page.evaluate(async (code) => {
        await chrome.storage.local.set({ locale: code, preferredLanguage: code });
      }, language);
      // Finish in-flight chunk requests before replacing the document. The
      // page-error assertion below should cover startup, including lazy loads.
      await page.waitForLoadState('networkidle');
      await page.goto(extensionUrl(extensionId, `${shell}.html`));
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      await expect(page).toHaveTitle(source.actionTitle.tempMailAndAutofill);

      if (language !== 'en') {
        // Exercise packed dictionaries inside the extension's own CSP. The
        // synchronous English fallback is linked into the app, without a pack.
        // WXT names a pack `ar.json-*.js`, ExtKitJS `ar-*.js`. The UI and
        // background dictionaries can share that prefix, so match on content.
        const packs = chunks.filter((name) =>
          new RegExp(`^${language}(\\.json)?-[^.]+\\.js$`).test(name)
        );
        if (!packs.length) throw new Error(`Missing packed dictionary for ${language}`);
        const decoded = await page.evaluate(async (filenames) => {
          const modules = await Promise.all(
            filenames.map((filename) => import(chrome.runtime.getURL(`chunks/${filename}`)))
          );
          return modules.map((module) => module.default);
        }, packs);
        expect(decoded).toContainEqual(source);
      }

      const translated = await page.evaluate(async () => {
        return chrome.runtime.sendMessage({
          type: 'translate',
          key: 'contentAutofill.destinationWarningTitle',
        });
      });
      expect(translated).toEqual({
        success: true,
        translated: source.contentAutofill.destinationWarningTitle,
      });
    }
  }
  expect(pageErrors).toEqual([]);
});
