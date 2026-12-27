import { describe, expect, test } from 'bun:test';
import {
  absoluteMailTime,
  mailboxTimestamp,
  relativeMailTime,
  validMailTimestamp,
} from '../../../src/utils/time/mail-timestamp.js';

const labels = { new: 'New', yesterday: 'Yesterday', unknown: 'Unknown' };
const time = (date: Date, now: Date, format: '12' | '24' = '24') =>
  mailboxTimestamp(date.getTime(), now.getTime(), 'en-US', format, labels);

describe('mailbox timestamps in the runtime local time zone', () => {
  test('New and minute boundaries use complete elapsed minutes', () => {
    const now = new Date(2026, 9, 24, 22, 13);
    expect(time(new Date(+now - 59999), now)).toBe('New');
    expect(time(new Date(+now - 60000), now)).toBe('1m ago');
    expect(time(new Date(+now - 3599999), now)).toBe('59m ago');
    expect(time(new Date(+now - 3600000), now)).toBe('21:13');
  });
  test('12/24 hour formats and full tooltips agree', () => {
    const received = new Date(2026, 9, 24, 22, 13);
    const now = new Date(2026, 9, 24, 23, 14);
    expect(time(received, now, '12')).toBe('10:13 PM');
    expect(time(received, now, '24')).toBe('22:13');
    expect(absoluteMailTime(+received, 'en-US', '12')).toContain('10:13 PM');
    expect(absoluteMailTime(+received, 'en-US', '24')).toContain('22:13');
  });
  test('midnight and month/year transitions use local calendar dates', () => {
    const now = new Date(2027, 0, 1, 0, 30);
    expect(time(new Date(2026, 11, 31, 22, 13), now)).toBe('Yesterday, 22:13');
    expect(time(new Date(2026, 11, 30, 22, 13), now)).toBe('Wed. 30');
    expect(time(new Date(2027, 0, 1, 0, 0), new Date(2027, 0, 1, 2))).toBe('00:00');
  });
  test('invalid and missing values do not fabricate current times', () => {
    for (const value of [0, undefined, null, NaN, Infinity, -1, 1e30]) {
      expect(validMailTimestamp(value)).toBeNull();
      expect(mailboxTimestamp(value, Date.now(), 'en', '24', labels)).toBe('Unknown');
    }
  });
  test('epoch seconds and supported locales format without throwing', () => {
    const now = new Date(2026, 9, 24, 22, 13);
    for (const locale of ['en', 'ar', 'de', 'es', 'fr', 'ja', 'th', 'zh']) {
      const value = mailboxTimestamp(Math.floor(+now / 1000), +now + 7200000, locale, '12', labels);
      expect(value.length).toBeGreaterThan(0);
    }
  });
});

test('cached full timestamps follow a changed device zone and dated DST offsets', () => {
  const originalZone = process.env.TZ;
  const timestamp = Date.UTC(2026, 6, 12, 6, 15);
  try {
    for (const zone of ['America/Los_Angeles', 'Asia/Kolkata']) {
      process.env.TZ = zone;
      for (const locale of ['en-US', 'ar', 'th', 'ja']) {
        const expected = new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
          hourCycle: 'h23',
        }).format(timestamp);
        expect(absoluteMailTime(timestamp, locale, '24')).toBe(expected);
      }
      const another = new Intl.DateTimeFormat('ja', {
        dateStyle: 'medium',
        timeStyle: 'short',
        hourCycle: 'h23',
      }).format(timestamp + 60000);
      expect(absoluteMailTime(timestamp + 60000, 'ja', '24')).toBe(another);
    }
  } finally {
    if (originalZone === undefined) delete process.env.TZ;
    else process.env.TZ = originalZone;
  }
});

test('mailbox timestamps reuse each relative style and refresh for a new locale', () => {
  const Original = Intl.RelativeTimeFormat;
  const now = new Date(2026, 6, 18, 12).getTime();
  const received = now - 120_000;
  let constructions = 0;
  try {
    Object.defineProperty(Intl, 'RelativeTimeFormat', {
      value: new Proxy(Original, {
        construct(target, args) {
          constructions++;
          return Reflect.construct(target, args);
        },
      }),
    });
    for (const locale of ['fr-FR', 'de-DE']) {
      for (let n = 0; n < 3; n++) {
        expect(relativeMailTime(received, now, locale)).toBe(
          new Original(locale, { numeric: 'always' }).format(-2, 'minute')
        );
        expect(mailboxTimestamp(received, now, locale, '24', labels)).toBe(
          new Original(locale, { numeric: 'always', style: 'narrow' }).format(-2, 'minute')
        );
      }
    }
    expect(constructions).toBe(4);
  } finally {
    Object.defineProperty(Intl, 'RelativeTimeFormat', { value: Original });
  }
});
