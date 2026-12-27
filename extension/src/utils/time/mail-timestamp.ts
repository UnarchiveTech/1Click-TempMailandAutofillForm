import { toMs } from './time.js';

export type MailTimeFormat = '12' | '24';
export const normalizeMailTimeFormat = (value: unknown): MailTimeFormat =>
  value === '12' ? '12' : '24';

export function validMailTimestamp(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const ms = toMs(value);
  return Number.isFinite(new Date(ms).getTime()) ? ms : null;
}

/** Invalidate formatting only when its displayed age or local calendar can change.
 * Unit prefixes distinguish a resumed tab's "2 minutes" from "2 hours". Future
 * deletions have a separate bucket so they become visible at their actual time.
 * Offsets for the records also cover time-zone switches across historical DST.
 */
export function mailTimestampUpdateKey(
  received: number | null,
  deleted: number | null,
  now: number
): string {
  const ageBucket = (timestamp: number | null): string => {
    if (timestamp === null) return 'none';
    const offset = new Date(timestamp).getTimezoneOffset();
    if (timestamp > now) return `${timestamp}:future:${offset}`;
    const seconds = Math.floor((now - timestamp) / 1000);
    const age =
      seconds < 60
        ? `s${seconds}`
        : seconds < 3600
          ? `m${Math.floor(seconds / 60)}`
          : seconds < 86400
            ? `h${Math.floor(seconds / 3600)}`
            : `d${Math.floor(seconds / 86400)}`;
    return `${timestamp}:${age}:${offset}`;
  };
  const date = new Date(now);
  return `${date.toDateString()}:${date.getTimezoneOffset()}:${ageBucket(received)}:${ageBucket(deleted)}`;
}

let absoluteFormatterLocale: string | undefined;
let absoluteFormatters: Partial<Record<MailTimeFormat, Intl.DateTimeFormat>> = {};

export function absoluteMailTime(
  timestamp: unknown,
  locale: string,
  format: MailTimeFormat
): string {
  const ms = validMailTimestamp(timestamp);
  if (ms === null) return '';
  if (absoluteFormatterLocale !== locale) {
    absoluteFormatterLocale = locale;
    absoluteFormatters = {};
  }
  absoluteFormatters[format] ??= new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    hourCycle: format === '12' ? 'h12' : 'h23',
    timeZone: 'UTC',
  });
  // Format the local wall time as UTC so the reusable formatter does not hold
  // on to the device's old time zone. The offset includes DST at this date.
  const offsetMs = new Date(ms).getTimezoneOffset() * 60_000;
  const localWallTime = ms - offsetMs;
  return absoluteFormatters[format].format(
    Number.isFinite(new Date(localWallTime).getTime()) ? localWallTime : ms
  );
}

let relativeFormatterLocale: string | undefined;
let relativeFormatters: Partial<Record<'long' | 'narrow', Intl.RelativeTimeFormat>> = {};

function mailRelativeFormatter(locale: string, style: 'long' | 'narrow') {
  if (relativeFormatterLocale !== locale) {
    relativeFormatterLocale = locale;
    relativeFormatters = {};
  }
  relativeFormatters[style] ??= new Intl.RelativeTimeFormat(locale, { numeric: 'always', style });
  return relativeFormatters[style];
}

export function relativeMailTime(timestamp: unknown, now: number, locale: string): string {
  const ms = validMailTimestamp(timestamp);
  if (ms === null) return '';
  const seconds = Math.max(0, Math.floor((now - ms) / 1000));
  const formatter = mailRelativeFormatter(locale, 'long');
  if (seconds < 60) return formatter.format(-seconds, 'second');
  if (seconds < 3600) return formatter.format(-Math.floor(seconds / 60), 'minute');
  if (seconds < 86400) return formatter.format(-Math.floor(seconds / 3600), 'hour');
  return formatter.format(-Math.floor(seconds / 86400), 'day');
}

const detailDate = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const detailClock: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
};
const detailTimes: Record<MailTimeFormat, Intl.DateTimeFormat> = {
  '12': new Intl.DateTimeFormat('en-US', { ...detailClock, hourCycle: 'h12' }),
  '24': new Intl.DateTimeFormat('en-US', { ...detailClock, hourCycle: 'h23' }),
};

export function detailedMailTime(timestamp: number, format: MailTimeFormat): string {
  return `${detailDate.format(timestamp)}, ${detailTimes[normalizeMailTimeFormat(format)].format(timestamp)}`;
}

export function mailboxTimestamp(
  timestamp: unknown,
  now: number,
  locale: string,
  format: MailTimeFormat,
  labels: { new: string; yesterday: string; unknown: string }
): string {
  const ms = validMailTimestamp(timestamp);
  if (ms === null || !Number.isFinite(now)) return labels.unknown;
  const age = now - ms;
  if (age < 60000) return labels.new;
  if (age < 3600000)
    return mailRelativeFormatter(locale, 'narrow').format(-Math.floor(age / 60000), 'minute');
  const date = new Date(ms);
  const today = new Date(now);
  // Calendar arithmetic, not 24-hour subtraction: DST days can be 23/25 hours.
  const calendar = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((calendar(today) - calendar(date)) / 86400000);
  const time = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: format === '12' ? 'h12' : 'h23',
  }).format(date);
  if (days === 0) return time;
  if (days === 1) return `${labels.yesterday}, ${time}`;
  // A weekday and day number only identify a date within the last week.
  if (days < 0 || days >= 7) {
    return new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
    }).format(date);
  }
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date);
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric' }).format(date);
  return `${weekday}${/[a-z]$/i.test(weekday) ? '.' : ''} ${day}`;
}
