import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { addMessages, init } from 'svelte-i18n';
import { CONSTANTS } from '@/utils/constants.js';
import en from '../../../../src/locales/en.json';
import { cleanupDom, renderComponent, unmountComponent } from '../../helpers/svelte-harness.js';

mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: { get: async () => ({}) },
      onChanged: { addListener() {}, removeListener() {} },
    },
  },
}));
afterAll(() => mock.restore());
addMessages('en', en);
init({ initialLocale: 'en', fallbackLocale: 'en' });
const mounted: unknown[] = [];
afterEach(async () => {
  for (const instance of mounted.splice(0)) await unmountComponent(instance);
  cleanupDom();
});

const languages = [
  { code: 'en', name: 'English', country: 'gb' },
  { code: 'de', name: 'Deutsch', country: 'de' },
  { code: 'es', name: 'Español', country: 'es' },
  { code: 'fr', name: 'Français', country: 'fr' },
  { code: 'ja', name: '日本語', country: 'jp' },
  { code: 'zh', name: '中文', country: 'cn' },
  { code: 'ar', name: 'العربية', country: 'sa' },
  { code: 'th', name: 'ไทย', country: 'th' },
];

for (const language of languages) {
  test(`${language.code}: compact trigger uses local artwork and rail omits the code`, async () => {
    const { target, instance } = await renderComponent(
      'src/ui/components/composites/LanguageMenu.svelte',
      {
        languages,
        currentLanguage: language.code,
        compact: true,
        flagOnly: true,
        placement: 'right',
      }
    );
    mounted.push(instance);
    const trigger = target.querySelector<HTMLButtonElement>('button');
    expect(trigger?.textContent?.trim()).toBe(
      language.code === 'ar' ? 'لا إله إلا الله محمد رسول الله' : ''
    );
    expect(trigger?.querySelector(`[data-country-flag="${language.country}"]`)).not.toBeNull();
    expect(target.querySelector('img')).toBeNull();
    trigger?.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.body.querySelectorAll('[role="option"] [data-country-flag]')).toHaveLength(
      languages.length
    );
    expect(document.body.querySelector('[role="listbox"] img')).toBeNull();
  });
}

test('shortcut help initially focuses the dialog, not its close control', async () => {
  const { instance } = await renderComponent(
    'src/ui/blocks/overlays/KeyboardShortcutsCheatSheet.svelte',
    { open: true }
  );
  mounted.push(instance);
  await new Promise((resolve) => setTimeout(resolve, CONSTANTS.DIALOG_FOCUS_DELAY_MS + 20));
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog?.contains(document.activeElement)).toBe(true);
  expect(document.activeElement?.getAttribute('tabindex')).toBe('-1');
  expect(document.activeElement?.tagName).not.toBe('BUTTON');
});
