import { afterAll, expect, mock, test } from 'bun:test';

afterAll(() => mock.restore());
type Changes = Record<string, { newValue?: unknown }>;
const listeners: Array<(changes: Changes, area: string) => void> = [];
let stored: Record<string, unknown> = { locale: 'de', preferredLanguage: 'de' };
let reads = 0;
let pending: (() => Promise<Record<string, unknown>>) | undefined;
mock.module('wxt/browser', () => ({
  browser: {
    storage: {
      onChanged: {
        addListener: (listener: (changes: Changes, area: string) => void) =>
          listeners.push(listener),
      },
    },
  },
}));
mock.module('@/utils/logger.js', () => ({ logError: () => {} }));
mock.module('@/utils/storage/storage-read-batch.js', () => ({
  readLocalStorage: async () => {
    reads++;
    return pending ? pending() : { ...stored };
  },
}));
mock.module('@/utils/storage/storage-write.js', () => ({
  writeWithRetry: async (value: Record<string, unknown>) => {
    stored = { ...stored, ...value };
  },
}));
const { createI18nModule } = await import('@/utils/i18n/i18n-shared.js');
const create = () =>
  createI18nModule({
    codes: ['en', 'de'] as const,
    en: { example: 'English' },
    loaders: { de: async () => ({ default: { example: 'Deutsch' } }) },
  });

test('initial preference and concurrent translations share a read, warmed translations need none', async () => {
  reads = 0;
  stored = { preferredLanguage: 'de' };
  const engine = create();
  expect(await Promise.all(Array.from({ length: 20 }, () => engine.t('example')))).toEqual(
    Array(20).fill('Deutsch')
  );
  expect(reads).toBe(1);
  await engine.t('example');
  await engine.t('example');
  expect(reads).toBe(1);
  stored = { preferredLanguage: 'en' };
  expect(await engine.getStoredLocaleAsync()).toBe('en');
  expect(reads).toBe(2);
});

test('storage changes and switching back to English invalidate the preference without per-call reads', async () => {
  stored = { preferredLanguage: 'de' };
  const engine = create();
  expect(await engine.t('example')).toBe('Deutsch');
  const before = reads;
  for (const listener of listeners)
    listener({ preferredLanguage: { newValue: 'en' }, locale: { newValue: 'en' } }, 'local');
  expect(await engine.t('example')).toBe('English');
  expect(engine.tSync('example')).toBe('English');
  expect(reads).toBe(before);
  await engine.persistLocale('de');
  expect(await engine.t('example')).toBe('Deutsch');
  await engine.persistLocale('en');
  expect(await engine.t('example')).toBe('English');
});

test('a delayed startup read cannot overwrite a newer user selection', async () => {
  let complete: (value: Record<string, unknown>) => void = () => {};
  pending = () =>
    new Promise((resolve) => {
      complete = resolve;
    });
  const engine = create();
  await engine.preloadTranslations('en');
  complete({ preferredLanguage: 'de' });
  pending = undefined;
  await Promise.resolve();
  expect(await engine.t('example')).toBe('English');
  expect(engine.getCachedLocale()).toBe('en');
});

test('partial storage events preserve preferred-language priority and resolve preference removal', async () => {
  stored = { preferredLanguage: 'de', locale: 'de' };
  const engine = create();
  expect(await engine.t('example')).toBe('Deutsch');
  const listener = listeners[listeners.length - 1];
  stored = { preferredLanguage: 'de', locale: 'en' };
  listener?.({ locale: { newValue: 'en' } }, 'local');
  expect(await engine.t('example')).toBe('Deutsch');
  stored = { locale: 'en' };
  listener?.({ preferredLanguage: { newValue: undefined } }, 'local');
  expect(await engine.t('example')).toBe('English');
});

test('a failed preference read can recover instead of caching a false English preference forever', async () => {
  pending = async () => {
    throw new Error('storage unavailable');
  };
  const engine = create();
  expect(await engine.t('example')).toBe('English');
  pending = undefined;
  stored = { preferredLanguage: 'de' };
  expect(await engine.t('example')).toBe('Deutsch');
});
