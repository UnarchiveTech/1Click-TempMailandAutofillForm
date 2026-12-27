import { describe, expect, test } from 'bun:test';
import {
  DELIVERY_TRACE_MAX_EVENTS,
  type DeliveryEvent,
  normalizeDeliveryTrace,
  summarizeDeliveryTrace,
} from '@/features/diagnostics/delivery-trace.js';

const fetchEvent = (
  at: number,
  ok: boolean,
  extra: Partial<Extract<DeliveryEvent, { kind: 'fetch' }>> = {}
): DeliveryEvent => ({ kind: 'fetch', startedAt: at, at, ok, ...extra });

describe('summarizeDeliveryTrace', () => {
  test('an empty or missing record reads as never checked', () => {
    for (const events of [undefined, []]) {
      expect(summarizeDeliveryTrace(events)).toEqual({
        lastCheckAt: null,
        lastSuccessAt: null,
        lastErrorAt: null,
        lastErrorReason: null,
        otpWaitActive: false,
        otpWaitStartedAt: null,
      });
    }
  });

  test('a newer success clears the older failure', () => {
    const summary = summarizeDeliveryTrace([
      fetchEvent(1_000, false, { reason: 'errors.providerTimeout' }),
      fetchEvent(2_000, true),
    ]);
    expect(summary.lastCheckAt).toBe(2_000);
    expect(summary.lastSuccessAt).toBe(2_000);
    expect(summary.lastErrorAt).toBeNull();
    expect(summary.lastErrorReason).toBeNull();
  });

  test('a failure after the last success is reported with its reason', () => {
    const summary = summarizeDeliveryTrace([
      fetchEvent(1_000, true),
      fetchEvent(2_000, false, { reason: 'errors.providerTimeout' }),
    ]);
    expect(summary.lastSuccessAt).toBe(1_000);
    expect(summary.lastErrorAt).toBe(2_000);
    expect(summary.lastErrorReason).toBe('errors.providerTimeout');
  });

  test('the newest start time wins for "last checked", even out of order', () => {
    const summary = summarizeDeliveryTrace([
      { kind: 'fetch', startedAt: 3_000, at: 3_100, ok: true },
      { kind: 'fetch', startedAt: 1_000, at: 1_100, ok: true },
    ]);
    expect(summary.lastCheckAt).toBe(3_000);
  });

  test('the newest otp-wait event decides whether a code is still awaited', () => {
    expect(
      summarizeDeliveryTrace([
        { kind: 'otp-wait', at: 1_000, active: true },
        { kind: 'otp-wait', at: 2_000, active: false },
      ]).otpWaitActive
    ).toBe(false);

    const active = summarizeDeliveryTrace([
      { kind: 'otp-wait', at: 1_000, active: true },
      { kind: 'otp-wait', at: 2_000, active: false },
      { kind: 'otp-wait', at: 3_000, active: true },
    ]);
    expect(active.otpWaitActive).toBe(true);
    expect(active.otpWaitStartedAt).toBe(3_000);
  });
});

describe('normalizeDeliveryTrace', () => {
  test('drops corrupt records instead of throwing', () => {
    expect(normalizeDeliveryTrace(null)).toEqual({});
    expect(normalizeDeliveryTrace('nope')).toEqual({});
    expect(normalizeDeliveryTrace({ 'a@b.c': 'nope' })).toEqual({});
    expect(normalizeDeliveryTrace({ '  ': [fetchEvent(1, true)] })).toEqual({});
  });

  test('key cases are normalized and only the newest events are kept', () => {
    const events = Array.from({ length: DELIVERY_TRACE_MAX_EVENTS + 5 }, (_, index) =>
      fetchEvent(index + 1, true)
    );
    const trace = normalizeDeliveryTrace({ '  A@B.C ': events });
    expect(Object.keys(trace)).toEqual(['a@b.c']);
    expect(trace['a@b.c']).toHaveLength(DELIVERY_TRACE_MAX_EVENTS);
    expect(trace['a@b.c']?.[0]?.at).toBe(6);
  });

  test('keeps the fetch reason but clamps it', () => {
    const trace = normalizeDeliveryTrace({
      'a@b.c': [fetchEvent(1, false, { reason: 'x'.repeat(500) })],
    });
    const event = trace['a@b.c']?.[0];
    expect(event?.kind).toBe('fetch');
    if (event?.kind === 'fetch') expect(event.reason?.length).toBe(200);
  });
});
