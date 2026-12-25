import { expect, test } from 'bun:test';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import {
  AUTOMATION_RETENTION,
  deferredEligibleAt,
  onceExecutionIsCurrent,
  onceExecutionKey,
} from '@/features/automation/execution-policy.js';
import {
  mailboxScheduleSlots,
  nextInMailboxWindow,
} from '@/features/automation/mailbox-schedule.js';
import {
  validAutomationQuietHours,
  validMailboxSchedule,
} from '@/features/intelligence/rule-validation.js';

test('monthly schedules clamp to the last day and recover the latest slot', () => {
  const schedule = { addressId: 'inbox', utcTime: '11:30', utcMonthDay: 31 };
  expect(validMailboxSchedule(schedule)).toBe(true);
  expect(validMailboxSchedule({ ...schedule, utcWeekday: 1 })).toBe(false);
  expect(mailboxScheduleSlots(schedule, Date.UTC(2028, 1, 29, 12))).toEqual({
    latest: Date.UTC(2028, 1, 29, 11, 30),
    next: Date.UTC(2028, 2, 31, 11, 30),
  });
  expect(mailboxScheduleSlots(schedule, Date.UTC(2029, 1, 10))).toEqual({
    latest: Date.UTC(2029, 0, 31, 11, 30),
    next: Date.UTC(2029, 1, 28, 11, 30),
  });
});

test('an overnight active window belongs to the day on which it starts', () => {
  const night = { from: '22:00', until: '02:00', days: [5], endsOn: '2026-11-27' };
  expect(validAutomationQuietHours(night)).toBe(false);
  const saturday = Date.UTC(2026, 10, 28, 1);
  expect(nextInMailboxWindow(night, saturday)).toBe(saturday);
  expect(nextInMailboxWindow(night, Date.UTC(2026, 10, 28, 2))).toBe(Infinity);
  const saturdayLocal = new Date(2026, 10, 28, 1).getTime();
  expect(nextInMailboxWindow({ ...night, tz: 'local' }, saturdayLocal)).toBe(saturdayLocal);
});

test('quiet hours recheck overlapping active windows and date bounds', () => {
  const now = Date.UTC(2026, 10, 25, 9, 15);
  const active = { from: '09:00', until: '09:30' };
  const quiet = { from: '09:10', until: '10:00' };
  expect(deferredEligibleAt(now, active, quiet)).toBe(Date.UTC(2026, 10, 26, 9));
  expect(deferredEligibleAt(now, { ...active, endsOn: '2026-11-25' }, quiet)).toBe(Infinity);
});

test('once scopes isolate keys and retain lifetime records for the current rule revision', async () => {
  const now = Date.UTC(2026, 10, 25);
  const later = now + AUTOMATION_RETENTION + 1;
  const sender = { id: 'r1', updatedAt: 1, oncePer: 'sender' } as MailboxRule;
  const key = await onceExecutionKey(sender, 'a', 'm1', 'a@example.com', now);
  if (!key) throw new Error('Missing sender execution key');
  expect(await onceExecutionKey(sender, 'b', 'm2', 'a@example.com', later)).toBe(key);
  expect(await onceExecutionKey(sender, 'a', 'm1', 'b@example.com', now)).not.toBe(key);
  expect(onceExecutionIsCurrent(key, now, later, [sender])).toBe(true);
  expect(onceExecutionIsCurrent(key, now, later, [{ ...sender, updatedAt: 2 }])).toBe(false);
  const inbox = { ...sender, oncePer: 'inbox' } as const;
  const initial = await onceExecutionKey(inbox, 'a', 'm1', null, now);
  expect(await onceExecutionKey(inbox, 'a', 'm2', null, later)).toBe(initial);
  expect(await onceExecutionKey(inbox, 'b', 'm1', null, now)).not.toBe(initial);
  const daily = { ...sender, oncePer: 'day' } as const;
  const today = await onceExecutionKey(daily, 'a', 'm1', null, now);
  expect(await onceExecutionKey(daily, 'b', 'm2', null, now)).toBe(today);
  expect(await onceExecutionKey(daily, 'a', 'm1', null, later)).not.toBe(today);
});
