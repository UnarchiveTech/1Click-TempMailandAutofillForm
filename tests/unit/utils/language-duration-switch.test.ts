import { afterAll, expect, mock, test } from 'bun:test';
import { locale } from 'svelte-i18n';
import { formatDurationRemaining } from '@/utils/time/time-format.js';

afterAll(() => mock.restore());
const languageStorage: Record<string, unknown> = {};
mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      local: {
        get: async () => ({ ...languageStorage }),
        set: async (values: Record<string, unknown>) => {
          Object.assign(languageStorage, values);
        },
      },
      onChanged: { addListener: () => {} },
    },
  },
}));
const { setLanguage } = await import('@/utils/i18n/i18n.js');

test('the first UI render after DE → EN sees the matching duration units', async () => {
  const readings: { locale: string | null | undefined; duration: string }[] = [];
  const unsubscribe = locale.subscribe((value) =>
    readings.push({ locale: value, duration: formatDurationRemaining(1440) })
  );
  try {
    await setLanguage('de');
    expect(readings.filter((entry) => entry.locale === 'de').pop()?.duration).toBe('1 T');
    await setLanguage('en');
    expect(readings.filter((entry) => entry.locale === 'en').pop()?.duration).toBe('1d');
    expect(formatDurationRemaining(1440)).toBe('1d');
  } finally {
    unsubscribe();
  }
});
