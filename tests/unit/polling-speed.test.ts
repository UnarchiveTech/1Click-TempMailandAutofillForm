import { describe, expect, test } from 'bun:test';
import {
  effectivePollInterval,
  IDLE_POLL_MS,
  MAIL_EXPECTED_WINDOW_MS,
} from '@/utils/storage/mail-expected.js';

const now = 1_000_000_000;
const active = now + MAIL_EXPECTED_WINDOW_MS;

describe('polling speed', () => {
  test('keeps the configured interval while mail is expected', () => {
    expect(effectivePollInterval(30_000, active, now)).toBe(30_000);
  });

  test.each([
    ['there was never a signal', undefined],
    ['the window has ended', now],
    ['the stored value is not a number', 'soon'],
    ['the clock moved back', now + MAIL_EXPECTED_WINDOW_MS + 1],
  ])('checks once a minute when %s', (_label, until) => {
    expect(effectivePollInterval(30_000, until, now)).toBe(IDLE_POLL_MS);
  });

  test('leaves a disabled or slower choice alone', () => {
    expect(effectivePollInterval(0, active, now)).toBe(0);
    expect(effectivePollInterval(300_000, active, now)).toBe(300_000);
    expect(effectivePollInterval(300_000, undefined, now)).toBe(300_000);
  });
});
