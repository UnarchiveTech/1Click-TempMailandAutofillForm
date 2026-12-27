import lexicon from '@/config/otp-detection-lexicon.json';

let monthNameGroup: string | undefined;

/** Build locale-specific exclusions when a date check actually needs them. */
export function calendarMonthNameGroup(): string {
  monthNameGroup ??= buildMonthNameGroup();
  return monthNameGroup;
}

function buildMonthNameGroup(): string {
  const names = new Set<string>();
  for (const locale of new Set(['en-US', ...Object.keys(lexicon.otpKeywords)])) {
    // The format depends on locale/options, never the month being formatted.
    // Reuse these three instances across the year instead of constructing 36
    // ICU formatters per locale while the UI/background module graph loads.
    const formatters = [
      { month: 'long' as const },
      { month: 'short' as const },
      { day: 'numeric' as const, month: 'long' as const, year: 'numeric' as const },
    ].flatMap((options) => {
      try {
        return [
          {
            formatter: new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }),
            contextual: !!options.day,
          },
        ];
      } catch {
        // Unsupported formats leave the remaining calendar vocabulary available.
        return [];
      }
    });
    for (let month = 0; month < 12; month++) {
      const date = new Date(Date.UTC(2026, month, 17));
      for (const { formatter, contextual } of formatters) {
        try {
          // Standalone month strings include meaningful suffixes such as 月/월.
          // Contextual forms additionally cover inflected month names in dates.
          const part = contextual
            ? formatter.formatToParts(date).find((item) => item.type === 'month')?.value
            : formatter.format(date);
          // Some contextual formatters return bare numeric months. Treating
          // "12 3456" as month/day would truncate a legitimate spaced OTP.
          if (part?.trim() && /\p{L}/u.test(part)) names.add(part.trim());
        } catch {
          // Unsupported locales leave the remaining calendar vocabulary available.
        }
      }
    }
  }
  return [...names]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|');
}

/** Fresh regex per call: no stateful global matcher can leak into another scan. */
export function calendarRangePatterns(): RegExp[] {
  const day = '(?:[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?';
  const month = `(?:${calendarMonthNameGroup()})\\.?(?![\\p{L}\\d])`;
  return [
    new RegExp(
      `(?<![\\p{L}\\d])${day}\\s*[-–—]\\s*${day}\\s+(?:de\\s+)?${month}(?:\\s+\\d{4})?`,
      'giu'
    ),
    new RegExp(
      `(?<![\\p{L}\\d])${month}\\s+${day}\\s*[-–—]\\s*${day}(?!\\d)(?:[,]?\\s+\\d{4})?`,
      'giu'
    ),
    // A year is optional in ordinary calendar copy ("Oct 18", "18 October").
    // Keep whole day boundaries so a following six-digit code is not consumed.
    new RegExp(
      `(?<![\\p{L}\\d])${month}\\s+${day}(?![\\p{L}\\d])(?:[,]?\\s+\\d{4}(?!\\d))?`,
      'giu'
    ),
    new RegExp(
      `(?<![\\p{L}\\d])${day}\\s+(?:de\\s+)?${month}(?:\\s+de)?(?:[,]?\\s+\\d{4}(?!\\d))?`,
      'giu'
    ),
  ];
}
