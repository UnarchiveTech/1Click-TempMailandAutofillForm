import type {
  MailboxActiveWindow,
  MailboxSchedule,
} from '@/features/intelligence/rule-validation.js';
import type { Email } from '@/utils/types.js';

const MAX_TARGETS = 100;

export function scheduledMailboxTargets(active: Email[], archived: Email[]): Email[] {
  const rows = new Map<string, Email>();
  for (const bag of [active, archived]) {
    for (const email of bag) {
      if (rows.size >= MAX_TARGETS) return [...rows.values()];
      if (!email.local_deleted && !rows.has(String(email.id))) rows.set(String(email.id), email);
    }
  }
  return [...rows.values()];
}

const DAY = 24 * 60 * 60_000;

/** UTC has no repeated or missing wall-clock times. Catch-up selects the latest slot. */
export function mailboxScheduleSlots<
  T extends Pick<MailboxSchedule, 'utcTime' | 'utcWeekday' | 'utcMonthDay'>,
>(schedule: T, now: number) {
  const [hour, minute] = schedule.utcTime.split(':').map(Number);
  const day = new Date(now);
  const monthDay = schedule.utcMonthDay;
  if (monthDay !== undefined) {
    const year = day.getUTCFullYear();
    const month = day.getUTCMonth();
    const at = (offset: number) => {
      const last = new Date(Date.UTC(year, month + offset + 1, 0)).getUTCDate();
      return Date.UTC(year, month + offset, Math.min(monthDay, last), hour, minute);
    };
    const current = at(0);
    return current > now ? { latest: at(-1), next: current } : { latest: current, next: at(1) };
  }
  const slot = day.setUTCHours(hour, minute, 0, 0);
  const interval = schedule.utcWeekday === undefined ? DAY : 7 * DAY;
  const daysBack =
    schedule.utcWeekday === undefined ? 0 : (day.getUTCDay() - schedule.utcWeekday + 7) % 7;
  let latest = slot - daysBack * DAY;
  if (latest > now) latest -= interval;
  return { latest, next: latest + interval };
}

function calendarDay(date: Date, local: boolean): string {
  if (!local) return date.toISOString().slice(0, 10);
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return [year, month, day].join('-');
}

/** An overnight window belongs to its starting calendar day. */
export function nextInMailboxWindow(window: MailboxActiveWindow, now: number): number {
  if (!Number.isFinite(now)) return Infinity;

  const local = window.tz === 'local';
  const anchor = new Date(now);
  if (window.startsOn && calendarDay(anchor, local) < window.startsOn) {
    const [year, month, day] = window.startsOn.split('-').map(Number);
    if (local) anchor.setFullYear(year, month - 1, day);
    else anchor.setUTCFullYear(year, month - 1, day);
  }
  const offsetDay = (date: Date, amount: number) => {
    if (local) date.setDate(date.getDate() + amount);
    else date.setUTCDate(date.getUTCDate() + amount);
  };
  const setTime = (date: Date, time: string) => {
    const [hour, minute] = time.split(':').map(Number);
    return local ? date.setHours(hour, minute, 0, 0) : date.setUTCHours(hour, minute, 0, 0);
  };
  offsetDay(anchor, -1);
  for (let day = 0; day <= 8; day++, offsetDay(anchor, 1)) {
    const date = calendarDay(anchor, local);
    if (window.endsOn && date > window.endsOn) return Infinity;
    if (
      (window.startsOn && date < window.startsOn) ||
      (window.days && !window.days.includes(local ? anchor.getDay() : anchor.getUTCDay()))
    )
      continue;
    const start = setTime(new Date(anchor), window.from);
    const endDay = new Date(anchor);
    if (window.from > window.until) offsetDay(endDay, 1);
    const end = setTime(endDay, window.until);
    if (end > start && end > now) return Math.max(now, start);
  }
  return Infinity;
}
