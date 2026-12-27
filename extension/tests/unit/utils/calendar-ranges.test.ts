import { expect, test } from 'bun:test';
import lexicon from '@/config/otp-detection-lexicon.json';

test('calendar initialization is lazy and reuses formatters without losing localized month forms', async () => {
  const original = Intl.DateTimeFormat;
  let constructions = 0;
  let group = '';
  try {
    Intl.DateTimeFormat = new Proxy(original, {
      construct(target, args) {
        constructions++;
        return Reflect.construct(target, args);
      },
    });
    await import('@/entrypoints/background/parsing/otp.js');
    const { calendarMonthNameGroup } = await import('@/utils/otp/calendar-ranges.js');
    expect(constructions).toBe(0);
    group = calendarMonthNameGroup();
    expect(calendarMonthNameGroup()).toBe(group);
  } finally {
    Intl.DateTimeFormat = original;
  }

  const locales = new Set(['en-US', ...Object.keys(lexicon.otpKeywords)]);
  expect(constructions).toBe(locales.size * 3);
  const matcher = new RegExp(`^(?:${group})$`, 'u');
  const expected = new Set<string>();
  for (const locale of locales) {
    for (let month = 0; month < 12; month++) {
      const date = new Date(Date.UTC(2026, month, 17));
      for (const options of [
        { month: 'long' as const },
        { month: 'short' as const },
        { day: 'numeric' as const, month: 'long' as const, year: 'numeric' as const },
      ]) {
        const formatter = new original(locale, { ...options, timeZone: 'UTC' });
        const value = (
          options.day
            ? formatter.formatToParts(date).find((part) => part.type === 'month')?.value
            : formatter.format(date)
        )?.trim();
        if (value && /\p{L}/u.test(value)) expected.add(value);
      }
    }
  }
  expect(matcher.test('October')).toBe(true);
  for (const name of expected) expect(matcher.test(name)).toBe(true);
  // Numeric contextual months must not turn spaced verification codes into dates.
  expect(matcher.test('12')).toBe(false);
});
